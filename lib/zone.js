// Logica di una zona: decide se il convettore deve scaldare.
// Nessuna dipendenza da Homebridge o Matter: è testabile da sola.
import { fasciaAttiva, prossimoCambio, normalizza } from "./schedule.js";

export const MODO = { SPENTO: "spento", MANUALE: "manuale", AUTO: "auto" };

export const PREDEFINITI = {
    isteresi: 0.5,        // °C, banda totale: acceso sotto target-0,25, spento sopra target+0,25
    minAcceso: 3,         // minuti minimi di accensione
    minSpento: 3,         // minuti minimi di spegnimento
    antigelo: 7,          // °C in modalità spento
    vacanza: 12,          // °C con l'interruttore Vacanza
    boostTemp: 23,        // °C durante il Boost
    boostMinuti: 60,
    sensoreScadutoMinuti: 60, // senza letture da tanto: per sicurezza non scalda
    tempMin: 5,
    tempMax: 30,
};

const MIN = 60_000;

export class Zona {
    constructor(conf, stato = {}) {
        this.id = conf.id;
        this.nome = conf.nome;
        this.aggiornaConfig(conf);
        this.modo = Object.values(MODO).includes(stato.modo) ? stato.modo : MODO.AUTO;
        this.manuale = Number.isFinite(stato.manuale) ? stato.manuale : 20;
        this.override = stato.override ?? null;     // { temp, fino: ms } solo in AUTO
        this.boostFino = stato.boostFino ?? 0;
        this.temperatura = null;
        this.umidita = null;
        this.letturaAl = 0;
        this.richiesta = false;                     // decisione: deve scaldare
        this.cambioAl = 0;                          // ultimo cambio di richiesta
        this.motivo = "avvio";
    }

    aggiornaConfig(conf) {
        this.p = { ...PREDEFINITI, ...(conf.parametri ?? {}) };
        this.programma = normalizza(conf.programma, { min: this.p.tempMin, max: this.p.tempMax });
    }

    statoDaSalvare() {
        return { modo: this.modo, manuale: this.manuale, override: this.override, boostFino: this.boostFino };
    }

    nuovaLettura(temp, ora = Date.now()) {
        if (!Number.isFinite(temp)) return;
        this.temperatura = temp;
        this.letturaAl = ora;
    }

    limita(t) {
        return Math.min(this.p.tempMax, Math.max(this.p.tempMin, Math.round(t * 2) / 2));
    }

    /** Imposta la temperatura come farebbe l'utente da Casa. */
    impostaTarget(temp, ora = Date.now()) {
        const t = this.limita(temp);
        if (this.modo === MODO.AUTO) {
            const cambio = prossimoCambio(this.programma, new Date(ora));
            this.override = { temp: t, fino: cambio ? cambio.alle.getTime() : ora + 4 * 60 * MIN };
        } else {
            this.manuale = t;
        }
    }

    impostaModo(modo) {
        if (!Object.values(MODO).includes(modo)) return;
        this.modo = modo;
        this.override = null;
    }

    impostaBoost(attivo, ora = Date.now()) {
        this.boostFino = attivo ? ora + this.p.boostMinuti * MIN : 0;
    }

    boostAttivo(ora = Date.now()) {
        return this.boostFino > ora;
    }

    /** Temperatura obiettivo e da dove viene. */
    target(ora = Date.now(), vacanza = false) {
        if (vacanza) return { temp: this.p.vacanza, fonte: "vacanza" };
        if (this.boostAttivo(ora)) return { temp: this.p.boostTemp, fonte: "boost" };
        if (this.modo === MODO.SPENTO) return { temp: this.p.antigelo, fonte: "antigelo" };
        if (this.modo === MODO.MANUALE) return { temp: this.manuale, fonte: "manuale" };
        if (this.override && this.override.fino > ora) return { temp: this.override.temp, fonte: "modifica" };
        this.override = null;
        const f = fasciaAttiva(this.programma, new Date(ora));
        return { temp: f ? f.temp : this.p.antigelo, fonte: "programma" };
    }

    /** Aggiorna e ritorna la decisione (true = scaldare). */
    decidi(ora = Date.now(), vacanza = false) {
        const { temp: obiettivo } = this.target(ora, vacanza);
        const scaduto = !this.letturaAl || ora - this.letturaAl > this.p.sensoreScadutoMinuti * MIN;
        let voglio;
        if (scaduto) {
            this.motivo = "nessuna lettura recente dal sensore";
            if (this.richiesta) { this.richiesta = false; this.cambioAl = ora; }
            return false;
        }
        const meta = this.p.isteresi / 2;
        if (this.richiesta) voglio = this.temperatura < obiettivo + meta;
        else voglio = this.temperatura <= obiettivo - meta;

        if (voglio !== this.richiesta) {
            const minimo = (this.richiesta ? this.p.minAcceso : this.p.minSpento) * MIN;
            if (this.cambioAl && ora - this.cambioAl < minimo) {
                this.motivo = this.richiesta ? "tempo minimo di accensione" : "tempo minimo di spegnimento";
                return this.richiesta;
            }
            this.richiesta = voglio;
            this.cambioAl = ora;
        }
        this.motivo = this.richiesta
            ? `${this.temperatura.toFixed(1)} °C sotto ${obiettivo} °C`
            : `${this.temperatura.toFixed(1)} °C, obiettivo ${obiettivo} °C`;
        return this.richiesta;
    }
}
