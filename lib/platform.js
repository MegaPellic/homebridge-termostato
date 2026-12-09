import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Zona, MODO } from "./zone.js";
import { Matter } from "./matter.js";
import { avviaApi } from "./api.js";
import { avviaPannello } from "./pannello.js";
import { applicaComando, statoZona } from "./comandi.js";
import { slug, sostituisciProgramma, scriviConfig } from "./programmi.js";

export const PLUGIN_NAME = "homebridge-termostato";
export const PLATFORM_NAME = "TermostatoMatter";

const CICLO_MS = 30_000;
const RIBADISCI_MS = 5 * 60_000; // ripete il comando al relè se lo stato non coincide

function nomina(servizio, C, nome) {
    if (!servizio.testCharacteristic(C.ConfiguredName)) servizio.addOptionalCharacteristic(C.ConfiguredName);
    servizio.setCharacteristic(C.ConfiguredName, nome);
}

export class TermostatoPlatform {
    constructor(log, config, api) {
        this.log = log;
        this.config = config ?? {};
        this.api = api;
        this.cache = new Map();   // UUID -> accessorio dalla cache
        this.zone = new Map();    // id -> { zona, acc, conf, servizi, ultimoComando }
        this.vacanza = false;
        this.iscritti = new Set(); // funzioni avvisate a ogni cambiamento (pannello)
        // Le fasce orarie seguono l'ora italiana anche se il NAS ha un fuso diverso
        process.env.TZ = this.config.fusoOrario || "Europe/Rome";
        if (!this.config.zone?.length) {
            this.log.warn("Nessuna zona configurata: apri le impostazioni del plugin.");
        }
        api.on("didFinishLaunching", () => this.avvia().catch(e => this.log.error(`Avvio fallito: ${e.stack ?? e}`)));
        api.on("shutdown", () => this.chiudi());
    }

    configureAccessory(acc) {
        this.cache.set(acc.UUID, acc);
    }

    get hap() { return this.api.hap; }

    async avvia() {
        const { Service, Characteristic } = this.hap;
        const cartella = join(this.api.user.storagePath(), "termostato-matter");
        mkdirSync(cartella, { recursive: true });

        this.matter = new Matter({ cartella, schedaRete: this.config.schedaRete ?? "eth0", log: this.log });
        this.matter.on("temperatura", (id, t) => this.perNodo(id, "sensore", z => {
            z.zona.nuovaLettura(t);
            z.servizi.termostato.updateCharacteristic(Characteristic.CurrentTemperature, t);
            this.notifica();
        }));
        this.matter.on("umidita", (id, u) => this.perNodo(id, "sensore", z => {
            z.zona.umidita = u;
            z.servizi.termostato.updateCharacteristic(Characteristic.CurrentRelativeHumidity, Math.max(0, Math.min(100, u)));
            this.notifica();
        }));
        this.matter.on("rele", (id, on) => this.perNodo(id, "rele", z => {
            z.releAcceso = on;
            z.servizi.termostato.updateCharacteristic(Characteristic.CurrentHeatingCoolingState,
                on ? Characteristic.CurrentHeatingCoolingState.HEAT : Characteristic.CurrentHeatingCoolingState.OFF);
            this.notifica();
        }));

        // Accessorio generale con l'interruttore Vacanza
        const uuidGen = this.hap.uuid.generate("termostato-generale");
        const gen = this.ottieniAccessorio(uuidGen, "Termostato");
        this.vacanza = !!gen.context.vacanza;
        const swVac = gen.getServiceById(Service.Switch, "vacanza") ?? gen.addService(Service.Switch, "Vacanza", "vacanza");
        nomina(swVac, Characteristic, "Vacanza");
        swVac.getCharacteristic(Characteristic.On)
            .onGet(() => this.vacanza)
            .onSet(v => this.impostaVacanza(!!v));
        this.generale = gen;
        this.swVacanza = swVac;

        const validi = new Set([uuidGen]);
        for (const conf of this.config.zone ?? []) {
            const id = conf.id || slug(conf.nome);
            const uuid = this.hap.uuid.generate(`termostato-zona-${id}`);
            validi.add(uuid);
            this.creaZona({ ...conf, id }, uuid);
        }
        // Rimuove dalla cache gli accessori di zone non più configurate
        const vecchi = [...this.cache.values()].filter(a => !validi.has(a.UUID));
        if (vecchi.length) this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, vecchi);

        this.api_ = avviaApi(this, this.config.portaApi ?? 18787);
        const portaPannello = this.config.portaPannello ?? 18788;
        this.pannello = avviaPannello(this, portaPannello);
        this.pannello.once("listening", () => this.log.info(`Pannello iPad sulla porta ${portaPannello}`));

        try {
            await this.matter.avvia();
        } catch (e) {
            this.log.error(`Matter non avviato: ${e.message}${e.cause ? " - " + e.cause.message : ""}`);
        }
        this.timer = setInterval(() => this.ciclo(), CICLO_MS);
        setTimeout(() => this.ciclo(), 5_000);
    }

    ottieniAccessorio(uuid, nome) {
        let acc = this.cache.get(uuid);
        if (!acc) {
            acc = new this.api.platformAccessory(nome, uuid);
            this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [acc]);
            this.cache.set(uuid, acc);
        }
        acc.getService(this.hap.Service.AccessoryInformation)
            .setCharacteristic(this.hap.Characteristic.Manufacturer, "Studio P")
            .setCharacteristic(this.hap.Characteristic.Model, "Termostato Matter")
            .setCharacteristic(this.hap.Characteristic.SerialNumber, uuid.slice(0, 8));
        return acc;
    }

    parametri(conf) {
        return { ...(this.config.parametri ?? {}), ...(conf.parametri ?? {}) };
    }

    creaZona(conf, uuid) {
        const { Service, Characteristic } = this.hap;
        const acc = this.ottieniAccessorio(uuid, conf.nome);
        const zona = new Zona({ ...conf, parametri: this.parametri(conf) }, acc.context.stato ?? {});
        const z = { zona, acc, conf, servizi: {}, releAcceso: null, ultimoComando: 0 };
        this.zone.set(conf.id, z);

        const t = acc.getService(Service.Thermostat) ?? acc.addService(Service.Thermostat, conf.nome);
        z.servizi.termostato = t;
        const C = Characteristic;
        const MODI_HK = {
            [MODO.SPENTO]: C.TargetHeatingCoolingState.OFF,
            [MODO.MANUALE]: C.TargetHeatingCoolingState.HEAT,
            [MODO.AUTO]: C.TargetHeatingCoolingState.AUTO,
        };
        const DA_HK = Object.fromEntries(Object.entries(MODI_HK).map(([k, v]) => [v, k]));

        t.getCharacteristic(C.TargetHeatingCoolingState)
            .setProps({ validValues: Object.values(MODI_HK) })
            .onGet(() => MODI_HK[zona.modo])
            .onSet(v => this.comandaZona(conf.id, { modo: DA_HK[v] }));
        t.getCharacteristic(C.CurrentHeatingCoolingState)
            .onGet(() => (z.releAcceso ? C.CurrentHeatingCoolingState.HEAT : C.CurrentHeatingCoolingState.OFF));
        t.getCharacteristic(C.TargetTemperature)
            .setProps({ minValue: zona.p.tempMin, maxValue: zona.p.tempMax, minStep: 0.5 })
            .onGet(() => zona.target(Date.now(), this.vacanza).temp)
            .onSet(v => this.comandaZona(conf.id, { temp: Number(v) }));
        t.getCharacteristic(C.CurrentTemperature)
            .setProps({ minValue: -20, maxValue: 60, minStep: 0.1 })
            .onGet(() => zona.temperatura ?? 0);
        t.getCharacteristic(C.TemperatureDisplayUnits)
            .setProps({ validValues: [C.TemperatureDisplayUnits.CELSIUS] })
            .onGet(() => C.TemperatureDisplayUnits.CELSIUS);
        t.getCharacteristic(C.CurrentRelativeHumidity).onGet(() => this.matter?.info(conf.sensore)?.umid ?? 0);

        const nomeBoost = `Boost ${conf.nome}`;
        const b = acc.getServiceById(Service.Switch, "boost") ?? acc.addService(Service.Switch, nomeBoost, "boost");
        nomina(b, C, nomeBoost);
        z.servizi.boost = b;
        b.getCharacteristic(C.On)
            .onGet(() => zona.boostAttivo())
            .onSet(v => this.comandaZona(conf.id, { boost: !!v }));
        z.modiHK = MODI_HK;
    }

    /** Comando a una zona da HomeKit o dal pannello: { modo?, temp?, boost? }. */
    comandaZona(id, cmd) {
        const z = this.zone.get(id);
        if (!z) throw Object.assign(new Error("zona non trovata"), { codice: 404 });
        const frasi = applicaComando(z.zona, cmd);
        this.salva(z);
        for (const f of frasi) this.log.info(`${z.conf.nome}: ${f}`);
        const C = this.hap.Characteristic;
        z.servizi.termostato.updateCharacteristic(C.TargetHeatingCoolingState, z.modiHK[z.zona.modo]);
        this.ciclo();
    }

    impostaVacanza(attiva) {
        this.vacanza = !!attiva;
        this.generale.context.vacanza = this.vacanza;
        this.api.updatePlatformAccessories([this.generale]);
        this.swVacanza.updateCharacteristic(this.hap.Characteristic.On, this.vacanza);
        this.log.info(`Vacanza ${this.vacanza ? "attiva" : "disattivata"}`);
        this.ciclo();
    }

    /** Iscrive una funzione che riceve lo stato a ogni cambiamento; ritorna la funzione per disiscriverla. */
    suCambio(fn) {
        this.iscritti.add(fn);
        return () => this.iscritti.delete(fn);
    }

    notifica() {
        if (!this.iscritti.size) return;
        const s = this.stato();
        for (const fn of this.iscritti) {
            try { fn(s); } catch { /* un pannello in errore non deve fermare il plugin */ }
        }
    }

    salva(z) {
        z.acc.context.stato = z.zona.statoDaSalvare();
        this.api.updatePlatformAccessories([z.acc]);
    }

    perNodo(id, ruolo, fn) {
        for (const z of this.zone.values()) if (String(z.conf[ruolo] ?? "") === String(id)) fn(z);
    }

    /** Ciclo di controllo: decide per ogni zona e comanda i relè. */
    ciclo() {
        const { Characteristic: C } = this.hap;
        const ora = Date.now();
        for (const z of this.zone.values()) {
            // Il sensore invia dati solo quando la temperatura cambia: se il collegamento Matter
            // è attivo, l'ultimo valore è ancora valido.
            const s = this.matter?.info(z.conf.sensore);
            if (s?.stato === "collegato" && Number.isFinite(s.temp)) z.zona.nuovaLettura(s.temp, ora);
            if (Number.isFinite(s?.umid)) z.zona.umidita = s.umid;
            const scaldare = z.zona.decidi(ora, this.vacanza);
            const t = z.zona.target(ora, this.vacanza);
            z.servizi.termostato.updateCharacteristic(C.TargetTemperature, t.temp);
            z.servizi.boost.updateCharacteristic(C.On, z.zona.boostAttivo(ora));
            if (z.zona.boostFino && !z.zona.boostAttivo(ora)) { z.zona.boostFino = 0; this.salva(z); }

            if (!z.conf.rele || !this.matter?.info(z.conf.rele)?.clientRele) continue;
            const diverso = z.releAcceso !== scaldare;
            if (diverso && (z.comandoInviato !== scaldare || ora - z.ultimoComando > RIBADISCI_MS)) {
                z.comandoInviato = scaldare;
                z.ultimoComando = ora;
                this.matter.rele(z.conf.rele, scaldare)
                    .then(() => this.log.info(`${z.conf.nome}: convettore ${scaldare ? "ACCESO" : "spento"} (${z.zona.motivo})`))
                    .catch(e => { z.ultimoComando = 0; z.comandoInviato = null; this.log.warn(`${z.conf.nome}: comando relè fallito: ${e.message}`); });
            }
        }
        this.notifica();
    }

    /** Salva le fasce di una zona in config.json e le applica subito. */
    salvaProgramma(id, programma) {
        const z = this.zone.get(id);
        if (!z) throw Object.assign(new Error("zona non trovata"), { codice: 404 });
        const percorso = this.api.user.configPath();
        const cfg = JSON.parse(readFileSync(percorso, "utf8"));
        const limiti = { min: z.zona.p.tempMin, max: z.zona.p.tempMax };
        scriviConfig(percorso, sostituisciProgramma(cfg, PLATFORM_NAME, id, programma, limiti));
        this.log.info(`${z.conf.nome}: fasce orarie salvate dal pannello`);
        this.ricarica();
        this.notifica();
    }

    /** Rilegge la configurazione da config.json (dopo il salvataggio dalla pagina del plugin). */
    ricarica() {
        const cfg = JSON.parse(readFileSync(this.api.user.configPath(), "utf8"));
        const mia = (cfg.platforms ?? []).find(p => p.platform === PLATFORM_NAME);
        if (!mia) throw new Error("configurazione del plugin non trovata");
        this.config = mia;
        let nuove = 0;
        for (const conf of mia.zone ?? []) {
            const id = conf.id || slug(conf.nome);
            const z = this.zone.get(id);
            if (!z) { nuove++; continue; }
            z.conf = { ...conf, id };
            z.zona.aggiornaConfig({ ...conf, parametri: this.parametri(conf) });
            const s = this.matter?.info(conf.sensore);
            if (s?.temp !== undefined) z.zona.nuovaLettura(s.temp);
            const r = this.matter?.info(conf.rele);
            z.releAcceso = r?.rele ?? null;
        }
        this.log.info(`Configurazione ricaricata${nuove ? ` (${nuove} zone nuove: serve un riavvio)` : ""}`);
        this.ciclo();
        return { nuove };
    }

    stato() {
        const ora = Date.now();
        return {
            vacanza: this.vacanza,
            zone: [...this.zone.values()].map(z => statoZona(z, ora, this.vacanza)),
            matter: !!this.matter?.avviato,
            dispositivi: this.matter?.elenco() ?? [],
        };
    }

    async chiudi() {
        clearInterval(this.timer);
        this.api_?.close();
        this.pannello?.closeAllConnections();
        this.pannello?.close();
        // Per sicurezza spegne i convettori quando Homebridge si ferma
        const spegni = [...this.zone.values()].filter(z => z.conf.rele && z.releAcceso)
            .map(z => this.matter.rele(z.conf.rele, false).catch(() => {}));
        await Promise.race([Promise.all(spegni), new Promise(r => setTimeout(r, 3000))]);
        await this.matter?.chiudi().catch(() => {});
    }
}
