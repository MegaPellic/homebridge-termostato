// Fasce orarie settimanali.
// Formato: { lun: [{ ora: "06:30", temp: 20.5 }, ...], mar: [...], ..., dom: [...] }
// Ogni fascia vale dalla sua ora fino alla fascia successiva (anche del giorno dopo).

export const GIORNI = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"]; // indice = Date.getDay()
export const GIORNI_ORDINE = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];

const FERIALE = [
    { ora: "06:30", temp: 20.5 },
    { ora: "08:30", temp: 18 },
    { ora: "17:30", temp: 20.5 },
    { ora: "22:30", temp: 17 },
];
const FESTIVO = [
    { ora: "08:00", temp: 20.5 },
    { ora: "23:00", temp: 17 },
];

export function programmaPredefinito() {
    const p = {};
    for (const g of GIORNI_ORDINE) p[g] = (g === "sab" || g === "dom" ? FESTIVO : FERIALE).map(f => ({ ...f }));
    return p;
}

export function minutiDa(ora) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(ora ?? "").trim());
    if (!m) return null;
    const h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
}

export function oraDa(minuti) {
    return `${String(Math.floor(minuti / 60)).padStart(2, "0")}:${String(minuti % 60).padStart(2, "0")}`;
}

/** Pulisce il programma: scarta fasce non valide, ordina, riempie i giorni vuoti col predefinito. */
export function normalizza(programma, limiti = { min: 5, max: 30 }) {
    const base = programmaPredefinito();
    const out = {};
    for (const g of GIORNI_ORDINE) {
        const fasce = Array.isArray(programma?.[g]) ? programma[g] : [];
        const valide = [];
        const viste = new Set();
        for (const f of fasce) {
            const m = minutiDa(f?.ora);
            const t = Number(f?.temp);
            if (m === null || !Number.isFinite(t) || viste.has(m)) continue;
            viste.add(m);
            valide.push({ ora: oraDa(m), temp: Math.min(limiti.max, Math.max(limiti.min, Math.round(t * 2) / 2)) });
        }
        valide.sort((a, b) => minutiDa(a.ora) - minutiDa(b.ora));
        out[g] = valide.length ? valide : base[g];
    }
    return out;
}

function dataFascia(giornoRif, minuti) {
    const d = new Date(giornoRif);
    d.setHours(Math.floor(minuti / 60), minuti % 60, 0, 0);
    return d;
}

/** Temperatura in vigore a una certa data. Ritorna { temp, dal: Date }. */
export function fasciaAttiva(programma, data = new Date()) {
    for (let indietro = 0; indietro <= 7; indietro++) {
        const giorno = new Date(data);
        giorno.setDate(giorno.getDate() - indietro);
        const fasce = programma[GIORNI[giorno.getDay()]] ?? [];
        for (let i = fasce.length - 1; i >= 0; i--) {
            const inizio = dataFascia(giorno, minutiDa(fasce[i].ora));
            if (inizio <= data) return { temp: fasce[i].temp, dal: inizio };
        }
    }
    return null;
}

/** Prossimo cambio di fascia dopo la data. Ritorna { temp, alle: Date } o null. */
export function prossimoCambio(programma, data = new Date()) {
    for (let avanti = 0; avanti <= 7; avanti++) {
        const giorno = new Date(data);
        giorno.setDate(giorno.getDate() + avanti);
        for (const f of programma[GIORNI[giorno.getDay()]] ?? []) {
            const inizio = dataFascia(giorno, minutiDa(f.ora));
            if (inizio > data) return { temp: f.temp, alle: inizio };
        }
    }
    return null;
}
