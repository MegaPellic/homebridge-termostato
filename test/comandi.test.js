import { test } from "node:test";
import assert from "node:assert/strict";
import { Zona } from "../lib/zone.js";
import { applicaComando, statoZona } from "../lib/comandi.js";

// Lunedì 7 dicembre 2026, 10:00 (fascia 18° fino alle 17:30)
const ORA = new Date(2026, 11, 7, 10, 0).getTime();
const nuova = () => new Zona({ id: "s", nome: "S" }, {});

test("temp in AUTO crea una modifica fino al prossimo cambio", () => {
    const z = nuova();
    applicaComando(z, { temp: 22 }, ORA);
    assert.equal(z.override.temp, 22);
    assert.equal(z.override.fino, new Date(2026, 11, 7, 17, 30).getTime());
    assert.equal(z.target(ORA).fonte, "modifica");
});

test("modo auto annulla la modifica", () => {
    const z = nuova();
    applicaComando(z, { temp: 22 }, ORA);
    applicaComando(z, { modo: "auto" }, ORA);
    assert.equal(z.override, null);
    assert.equal(z.target(ORA).fonte, "programma");
});

test("modo manuale con temp imposta la manuale", () => {
    const z = nuova();
    applicaComando(z, { modo: "manuale", temp: 19.3 }, ORA);
    assert.equal(z.modo, "manuale");
    assert.equal(z.manuale, 19.5);
});

test("boost", () => {
    const z = nuova();
    applicaComando(z, { boost: true }, ORA);
    assert.equal(z.boostAttivo(ORA), true);
    applicaComando(z, { boost: false }, ORA);
    assert.equal(z.boostAttivo(ORA), false);
});

test("comandi non validi non toccano la zona", () => {
    for (const cmd of [{}, { modo: "turbo" }, { temp: "x" }, { temp: Infinity }, { boost: "si" }, { colore: 1 },
        { modo: "manuale", temp: "x" }, null, "auto"]) {
        const z = nuova();
        const prima = JSON.stringify(z.statoDaSalvare());
        assert.throws(() => applicaComando(z, cmd, ORA), e => e.codice === 400, JSON.stringify(cmd));
        assert.equal(JSON.stringify(z.statoDaSalvare()), prima);
    }
});

test("statoZona espone boost, limiti, programma e modifica", () => {
    const zona = nuova();
    applicaComando(zona, { temp: 22 }, ORA);
    zona.nuovaLettura(19.6, ORA);
    const s = statoZona({ zona, conf: { id: "s", nome: "S", sensore: "1", rele: "2" }, releAcceso: true }, ORA, false);
    assert.equal(s.id, "s");
    assert.equal(s.nome, "S");
    assert.equal(s.modo, "auto");
    assert.equal(s.temperatura, 19.6);
    assert.equal(s.obiettivo, 22);
    assert.equal(s.fonte, "modifica");
    assert.equal(s.rele, true);
    assert.equal(s.override.temp, 22);
    assert.equal(typeof s.override.fino, "string");
    assert.deepEqual(s.limiti, { min: 5, max: 30 });
    assert.deepEqual(s.boost, { attivo: false, fino: null, temp: 23, minuti: 60 });
    assert.ok(s.programma.lun.length > 0);
    assert.equal(s.antigelo, 7);
    assert.equal(s.manuale, 20);
    assert.equal(s.prossimo.temp, 20.5);
    assert.equal(typeof s.prossimo.alle, "string");
    assert.equal(s.sensore, "1");
    assert.equal(s.releId, "2");
    assert.equal(s.umidita, null);
});

test("statoZona espone l'umidità del sensore", () => {
    const zona = nuova();
    zona.umidita = 48.4;
    const s = statoZona({ zona, conf: { id: "s", nome: "S" }, releAcceso: false }, ORA, false);
    assert.equal(s.umidita, 48);
});
