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
