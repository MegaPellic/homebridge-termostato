import { test } from "node:test";
import assert from "node:assert/strict";
import { attesaTentativo, daForzare } from "../lib/riconnessione.js";

test("attese crescenti, poi ogni 10 minuti", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 9].map(attesaTentativo), [60_000, 120_000, 300_000, 600_000, 600_000, 600_000]);
});

test("forza dopo 10 minuti scollegato", () => {
    assert.equal(daForzare(null, 1e9), false);
    assert.equal(daForzare(1e9, 1e9 + 599_999), false);
    assert.equal(daForzare(1e9, 1e9 + 600_000), true);
});
