// Simulatore per provare il pannello sul computer, senza Homebridge né dispositivi.
// Uso: node scripts/pannello-prova.js [numero di zone, 1-6]   →   http://localhost:18788
import { Zona } from "../lib/zone.js";
import { applicaComando, statoZona } from "../lib/comandi.js";
import { normalizza } from "../lib/schedule.js";
import { avviaPannello } from "../lib/pannello.js";
import { controllaProgramma } from "../lib/programmi.js";

const NOMI = ["Soggiorno", "Camera", "Studio", "Cucina", "Bagno", "Cameretta"];
const n = Math.max(1, Math.min(6, Number(process.argv[2]) || 3));
const zone = new Map();
NOMI.slice(0, n).forEach((nome, i) => {
    const id = nome.toLowerCase();
    const zona = new Zona({ id, nome }, i === 2 ? { modo: "spento" } : {});
    zona.nuovaLettura(17.5 + i * 0.8);
    zona.umidita = [48, 62, 35, 71, 55, 40][i];
    zone.set(id, { zona, conf: { id, nome }, releAcceso: false });
});

const iscritti = new Set();
const finta = {
    vacanza: false,
    log: { info: m => console.log(m), warn: m => console.warn(m), error: m => console.error(m) },
    stato() { return { vacanza: this.vacanza, zone: [...zone.values()].map(z => statoZona(z, Date.now(), this.vacanza)), matter: true, dispositivi: [] }; },
    comandaZona(id, cmd) {
        const z = zone.get(id);
        if (!z) throw Object.assign(new Error("zona non trovata"), { codice: 404 });
        applicaComando(z.zona, cmd).forEach(f => console.log(`${z.conf.nome}: ${f}`));
        this.ciclo();
    },
    impostaVacanza(v) { this.vacanza = v; console.log(`Vacanza ${v}`); this.ciclo(); },
    salvaProgramma(id, programma) {
        const z = zone.get(id);
        if (!z) throw Object.assign(new Error("zona non trovata"), { codice: 404 });
        controllaProgramma(programma);
        z.zona.programma = normalizza(programma);
        console.log(`${z.conf.nome}: fasce salvate`, JSON.stringify(z.zona.programma));
        this.ciclo();
    },
    suCambio(fn) { iscritti.add(fn); return () => iscritti.delete(fn); },
    ciclo() {
        const ora = Date.now();
        for (const z of zone.values()) {
            z.zona.nuovaLettura(z.zona.temperatura + (z.releAcceso ? 0.1 : -0.05), ora);
            z.releAcceso = z.zona.decidi(ora, this.vacanza);
        }
        const s = this.stato();
        for (const fn of iscritti) fn(s);
    },
};
finta.ciclo();
setInterval(() => finta.ciclo(), 10_000);
avviaPannello(finta, 18788, { host: "127.0.0.1" }).once("listening", () => console.log(`Simulatore con ${n} zone: http://localhost:18788`));
