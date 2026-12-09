// Calcoli della pagina del pannello (usati anche dai test con Node).
export const GIORNI = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];

/** Colonne della griglia in base al numero di zone (massimo 3 per riga). */
export function colonne(n) {
    return Math.max(1, Math.min(3, n));
}

/** Colore di una temperatura: grigio fino a 17°, poi da giallo ad arancione intenso. */
export function coloreTemp(t) {
    if (t <= 17) return "#c7c7cc";
    const k = Math.max(0, Math.min(1, (t - 16) / 6));
    return `hsl(${Math.round(48 - 24 * k)} 100% ${Math.round(55 - 5 * k)}%)`;
}

const minuti = ora => { const [h, m] = String(ora).split(":").map(Number); return h * 60 + m; };

/** Pezzi della giornata {da, a, temp} in minuti, da 0 a 1440, senza buchi. */
export function pezziGiorno(programma, giorno) {
    const ordina = g => [...(programma[g] ?? [])].map(f => ({ m: minuti(f.ora), temp: f.temp })).sort((a, b) => a.m - b.m);
    let temp = null;
    const i = GIORNI.indexOf(giorno);
    for (let indietro = 1; indietro <= 7 && temp === null; indietro++) {
        const prima = ordina(GIORNI[(i - indietro + 7) % 7]);
        if (prima.length) temp = prima.at(-1).temp;
    }
    const pezzi = [];
    let da = 0;
    for (const f of ordina(giorno)) {
        if (f.m > da) pezzi.push({ da, a: f.m, temp });
        da = Math.max(da, f.m);
        temp = f.temp;
    }
    pezzi.push({ da, a: 1440, temp });
    return pezzi;
}

const FONTI = { programma: "AUTO", modifica: "MODIFICATA", manuale: "MANUALE", antigelo: "ANTIGELO", boost: "BOOST", vacanza: "VACANZA" };
export const etichettaFonte = f => FONTI[f] ?? String(f ?? "").toUpperCase();

/** 20.5 → "20,5°", 21 → "21°". */
export function gradi(t) {
    if (t === null || t === undefined || !Number.isFinite(Number(t))) return "—";
    const r = Math.round(Number(t) * 10) / 10;
    return String(r).replace(".", ",") + "°";
}

export const oraBreve = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

export const giornoDi = data => GIORNI[(data.getDay() + 6) % 7];

/** Ghiera: arco di 270°. Angolo (0..270) di una temperatura. */
export function angolo(t, min, max) {
    return (Math.max(min, Math.min(max, t)) - min) / (max - min) * 270;
}

/** Temperatura (passi di 0,5) da un angolo sull'arco; fuori dall'arco va all'estremo più vicino. */
export function daAngolo(rel, min, max) {
    let r = ((rel % 360) + 360) % 360;
    if (r > 270) r = r > 315 ? 0 : 270;
    return Math.round((min + r / 270 * (max - min)) * 2) / 2;
}
