import { test } from "node:test";
import assert from "node:assert/strict";
import { attesaTentativo, daForzare, daRiconnettere } from "../lib/riconnessione.js";

test("attese crescenti, poi ogni 10 minuti", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 9].map(attesaTentativo), [60_000, 120_000, 300_000, 600_000, 600_000, 600_000]);
});

test("forza dopo 10 minuti scollegato", () => {
    assert.equal(daForzare(null, 1e9), false);
    assert.equal(daForzare(1e9, 1e9 + 599_999), false);
    assert.equal(daForzare(1e9, 1e9 + 600_000), true);
});

test("nodo bloccato: forza ogni 10 minuti ma avvisa una volta sola", () => {
    const nodi = new Map([["1", { node: {}, scollegatoDa: 0 }], ["2", { node: {}, scollegatoDa: null }]]);
    assert.deepEqual(daRiconnettere(nodi, 600_000), [{ id: "1", avvisa: true }]);
    assert.deepEqual(daRiconnettere(nodi, 900_000), []);
    assert.deepEqual(daRiconnettere(nodi, 1_200_000), [{ id: "1", avvisa: false }]);
    // Dopo una riconnessione riuscita (scollegatoDa e avvisato azzerati) torna ad avvisare
    Object.assign(nodi.get("1"), { scollegatoDa: 2_000_000, avvisato: false });
    assert.deepEqual(daRiconnettere(nodi, 2_600_000), [{ id: "1", avvisa: true }]);
});
