import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sostituisciProgramma, scriviConfig, slug } from "../lib/programmi.js";

const P = "TermostatoMatter";
const base = () => ({
    bridge: { name: "Homebridge", port: 51000 },
    platforms: [
        { platform: "Altro", x: 1 },
        { platform: P, zone: [
            { id: "soggiorno", nome: "Soggiorno", programma: { lun: [{ ora: "06:00", temp: 20 }] } },
            { id: "camera", nome: "Camera", sensore: "3" },
        ] },
    ],
});

test("cambia solo il programma della zona", () => {
    const cfg = base();
    const nuovo = sostituisciProgramma(cfg, P, "soggiorno", settimana());
    assert.deepEqual(nuovo.platforms[1].zone[0].programma.lun, [{ ora: "07:00", temp: 21 }]);
    assert.deepEqual(nuovo.platforms[1].zone[0].programma.sab, [{ ora: "08:00", temp: 20 }]);
    const atteso = base();
    atteso.platforms[1].zone[0].programma = nuovo.platforms[1].zone[0].programma;
    assert.deepEqual(nuovo, atteso);
    assert.deepEqual(cfg, base(), "l'originale non cambia");
});

test("trova la zona per nome se manca l'id", () => {
    const cfg = { platforms: [{ platform: P, zone: [{ nome: "Sala Grande" }] }] };
    const nuovo = sostituisciProgramma(cfg, P, "sala-grande", settimana([{ ora: "08:00", temp: 19 }]));
    assert.deepEqual(nuovo.platforms[0].zone[0].programma.lun, [{ ora: "08:00", temp: 19 }]);
    assert.equal(slug("Sala Grande"), "sala-grande");
});

const settimana = (lun = [{ ora: "07:00", temp: 21 }]) =>
    ({ lun, mar: [{ ora: "07:00", temp: 20 }], mer: [{ ora: "07:00", temp: 20 }], gio: [{ ora: "07:00", temp: 20 }],
        ven: [{ ora: "07:00", temp: 20 }], sab: [{ ora: "08:00", temp: 20 }], dom: [{ ora: "08:00", temp: 20 }] });

test("normalizza il programma", () => {
    const nuovo = sostituisciProgramma(base(), P, "camera", settimana([{ ora: "7:00", temp: 20.3 }]));
    assert.deepEqual(nuovo.platforms[1].zone[1].programma.lun, [{ ora: "07:00", temp: 20.5 }]);
});

test("rifiuta programmi incompleti o con fasce non valide", () => {
    const { mar, ...senzaMartedi } = settimana();
    for (const p of [{}, senzaMartedi, settimana([]), settimana("x"), settimana([{ ora: "99:00", temp: 20 }]),
        settimana([{ ora: "07:00", temp: "x" }]), settimana([{ ora: "07:00" }]), settimana([null]),
        { ...settimana(), festa: [] }]) {
        assert.throws(() => sostituisciProgramma(base(), P, "soggiorno", p), e => e.codice === 400, JSON.stringify(p));
    }
});

test("errori", () => {
    assert.throws(() => sostituisciProgramma(base(), P, "cantina", settimana()), e => e.codice === 404);
    assert.throws(() => sostituisciProgramma({ platforms: [] }, P, "soggiorno", settimana()), e => e.codice === 404);
    for (const p of [null, "x", [1]]) assert.throws(() => sostituisciProgramma(base(), P, "soggiorno", p), e => e.codice === 400);
});

test("scrittura sicura", () => {
    const dir = mkdtempSync(join(tmpdir(), "termostato-"));
    const f = join(dir, "config.json");
    scriviConfig(f, base());
    assert.deepEqual(JSON.parse(readFileSync(f, "utf8")), base());
    assert.deepEqual(readdirSync(dir), ["config.json"]);
});
