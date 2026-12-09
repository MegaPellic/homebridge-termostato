// Comandi di zona (usati da HomeKit e dal pannello) e stato di una zona per il pannello.
import { MODO } from "./zone.js";
import { prossimoCambio } from "./schedule.js";

function nonValido(msg) {
    return Object.assign(new Error(msg), { codice: 400 });
}

const CHIAVI = new Set(["modo", "temp", "boost"]);

/** Applica { modo?, temp?, boost? } nell'ordine modo → temp → boost. Valida tutto prima di cambiare. */
export function applicaComando(zona, cmd, ora = Date.now()) {
    if (!cmd || typeof cmd !== "object" || Array.isArray(cmd)) throw nonValido("comando non valido");
    const chiavi = Object.keys(cmd);
    if (!chiavi.length) throw nonValido("comando vuoto");
    for (const k of chiavi) if (!CHIAVI.has(k)) throw nonValido(`comando sconosciuto: ${k}`);
    if ("modo" in cmd && !Object.values(MODO).includes(cmd.modo)) throw nonValido("modalità non valida");
    if ("temp" in cmd && (typeof cmd.temp !== "number" || !Number.isFinite(cmd.temp))) throw nonValido("temperatura non valida");
    if ("boost" in cmd && typeof cmd.boost !== "boolean") throw nonValido("boost non valido");

    const frasi = [];
    if ("modo" in cmd) {
        zona.impostaModo(cmd.modo);
        frasi.push(`modalità ${zona.modo}`);
    }
    if ("temp" in cmd) {
        zona.impostaTarget(cmd.temp, ora);
        const fino = zona.modo === MODO.AUTO && zona.override
            ? ` fino alle ${new Date(zona.override.fino).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}` : "";
        frasi.push(`obiettivo ${zona.limita(cmd.temp)} °C${fino}`);
    }
    if ("boost" in cmd) {
        zona.impostaBoost(cmd.boost, ora);
        frasi.push(`boost ${cmd.boost ? `per ${zona.p.boostMinuti} minuti` : "disattivato"}`);
    }
    return frasi;
}

const iso = ms => new Date(ms).toISOString();

/** Stato di una zona { zona, conf, releAcceso } in forma JSON per il pannello e la pagina di Homebridge. */
export function statoZona(z, ora = Date.now(), vacanza = false) {
    const { zona, conf } = z;
    const t = zona.target(ora, vacanza);
    const c = prossimoCambio(zona.programma, new Date(ora));
    const boost = zona.boostAttivo(ora);
    return {
        id: conf.id, nome: conf.nome, modo: zona.modo,
        temperatura: zona.temperatura, obiettivo: t.temp, fonte: t.fonte,
        umidita: Number.isFinite(zona.umidita) ? Math.round(zona.umidita) : null,
        rele: z.releAcceso, richiesta: zona.richiesta, motivo: zona.motivo,
        prossimo: c ? { temp: c.temp, alle: c.alle.toISOString() } : null,
        manuale: zona.manuale,
        override: zona.override && zona.override.fino > ora ? { temp: zona.override.temp, fino: iso(zona.override.fino) } : null,
        boost: { attivo: boost, fino: boost ? iso(zona.boostFino) : null, temp: zona.p.boostTemp, minuti: zona.p.boostMinuti },
        limiti: { min: zona.p.tempMin, max: zona.p.tempMax },
        antigelo: zona.p.antigelo,
        programma: zona.programma,
        sensore: conf.sensore ?? "", releId: conf.rele ?? "",
    };
}
