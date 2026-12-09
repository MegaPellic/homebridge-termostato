// Quando ritentare i dispositivi Matter che non rispondono.
export const ATTESE_MS = [60_000, 120_000, 300_000, 600_000];
export const BLOCCATO_MS = 10 * 60_000;

/** Attesa prima del prossimo tentativo, dopo n tentativi falliti. */
export function attesaTentativo(n) {
    return ATTESE_MS[Math.min(n, ATTESE_MS.length - 1)];
}

/** Vero se il nodo è scollegato da abbastanza tempo da forzare la riconnessione. */
export function daForzare(scollegatoDa, ora) {
    return scollegatoDa != null && ora - scollegatoDa >= BLOCCATO_MS;
}

/** Nodi da riconnettere ora; segna l'intervento e avvisa solo la prima volta per ogni scollegamento. */
export function daRiconnettere(nodi, ora) {
    const out = [];
    for (const [id, voce] of nodi) {
        if (!voce.node || !daForzare(voce.scollegatoDa, ora)) continue;
        out.push({ id, avvisa: !voce.avvisato });
        voce.avvisato = true;
        voce.scollegatoDa = ora;
    }
    return out;
}
