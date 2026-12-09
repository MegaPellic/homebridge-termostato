import { test } from "node:test";
import assert from "node:assert/strict";
import { colonne, coloreTemp, pezziGiorno, etichettaFonte, gradi, oraBreve, angolo, daAngolo, giornoDi } from "../pannello/logica.js";
import { programmaPredefinito } from "../lib/schedule.js";

test("colonne della griglia", () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(colonne), [1, 2, 3, 3, 3, 3]);
});

test("colore per temperatura", () => {
    assert.equal(coloreTemp(15), "#c7c7cc");
    assert.equal(coloreTemp(17), "#c7c7cc");
    assert.equal(coloreTemp(19), "hsl(36 100% 53%)");
    assert.equal(coloreTemp(22), "hsl(24 100% 50%)");
    assert.equal(coloreTemp(28), "hsl(24 100% 50%)");
});

test("pezzi della giornata", () => {
    const p = programmaPredefinito();
    const lun = pezziGiorno(p, "lun");
    assert.deepEqual(lun[0], { da: 0, a: 390, temp: 17 });
    assert.deepEqual(lun.at(-1), { da: 1350, a: 1440, temp: 17 });
    assert.equal(lun.reduce((s, x) => s + x.a - x.da, 0), 1440);
    for (let i = 1; i < lun.length; i++) assert.equal(lun[i].da, lun[i - 1].a);
    // fascia a mezzanotte: nessun pezzo vuoto
    const mezzanotte = pezziGiorno({ ...p, mar: [{ ora: "00:00", temp: 19 }] }, "mar");
    assert.deepEqual(mezzanotte, [{ da: 0, a: 1440, temp: 19 }]);
    // giorno vuoto: vale l'ultima fascia del giorno prima
    assert.deepEqual(pezziGiorno({ ...p, mar: [] }, "mar"), [{ da: 0, a: 1440, temp: 17 }]);
});

test("etichette e formati", () => {
    assert.deepEqual(["programma", "modifica", "manuale", "antigelo", "boost", "vacanza"].map(etichettaFonte),
        ["AUTO", "MODIFICATA", "MANUALE", "ANTIGELO", "BOOST", "VACANZA"]);
    assert.equal(gradi(20.5), "20,5°");
    assert.equal(gradi(21), "21°");
    assert.equal(gradi(19.63), "19,6°");
    assert.equal(gradi(null), "—");
    assert.equal(oraBreve(new Date(2026, 11, 7, 17, 30).toISOString()), "17:30");
    assert.equal(giornoDi(new Date(2026, 11, 7)), "lun");
    assert.equal(giornoDi(new Date(2026, 11, 13)), "dom");
});

test("ghiera: angolo e ritorno", () => {
    assert.equal(angolo(5, 5, 30), 0);
    assert.equal(angolo(30, 5, 30), 270);
    assert.equal(angolo(17.5, 5, 30), 135);
    assert.equal(daAngolo(135, 5, 30), 17.5);
    assert.equal(daAngolo(136, 5, 30), 17.5);
    assert.equal(daAngolo(290, 5, 30), 30);
    assert.equal(daAngolo(330, 5, 30), 5);
    assert.equal(daAngolo(-10, 5, 30), 5);
});
