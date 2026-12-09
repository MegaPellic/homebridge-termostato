// Salvataggio delle fasce orarie nella configurazione di Homebridge (config.json).
import { writeFileSync, renameSync } from "node:fs";
import { normalizza, minutiDa, GIORNI_ORDINE } from "./schedule.js";

export function slug(s) {
    return String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "zona";
}

const errore = (msg, codice) => Object.assign(new Error(msg), { codice });

/** Ritorna una copia di cfg con il programma della zona sostituito (normalizzato). */
/** Il programma deve avere i 7 giorni, ognuno con almeno una fascia, e solo fasce valide. */
export function controllaProgramma(programma) {
    if (!programma || typeof programma !== "object" || Array.isArray(programma)) throw errore("programma non valido", 400);
    for (const k of Object.keys(programma)) if (!GIORNI_ORDINE.includes(k)) throw errore(`giorno sconosciuto: ${k}`, 400);
    for (const g of GIORNI_ORDINE) {
        const fasce = programma[g];
        if (!Array.isArray(fasce) || !fasce.length) throw errore(`${g}: serve almeno una fascia`, 400);
        for (const f of fasce) {
            if (!f || minutiDa(f.ora) === null || typeof f.temp !== "number" || !Number.isFinite(f.temp)) {
                throw errore(`${g}: fascia non valida`, 400);
            }
        }
    }
}

export function sostituisciProgramma(cfg, piattaforma, idZona, programma, limiti = { min: 5, max: 30 }) {
    controllaProgramma(programma);
    const copia = structuredClone(cfg);
    const mia = (copia.platforms ?? []).find(p => p.platform === piattaforma);
    if (!mia) throw errore("configurazione del plugin non trovata", 404);
    const zona = (mia.zone ?? []).find(z => (z.id || slug(z.nome)) === idZona);
    if (!zona) throw errore("zona non trovata", 404);
    zona.programma = normalizza(programma, limiti);
    return copia;
}

/** Scrive il file in modo sicuro: prima un file temporaneo, poi lo rinomina. */
export function scriviConfig(percorso, cfg) {
    const tmp = percorso + ".tmp";
    writeFileSync(tmp, JSON.stringify(cfg, null, 4));
    renameSync(tmp, percorso);
}
