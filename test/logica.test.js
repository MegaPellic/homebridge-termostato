import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizza, fasciaAttiva, prossimoCambio, programmaPredefinito } from "../lib/schedule.js";
import { Zona, MODO } from "../lib/zone.js";

// Lunedì 7 dicembre 2026
const d = (g, h, m = 0) => new Date(2026, 11, 7 + g, h, m);

test("fascia attiva e prossimo cambio", () => {
    const p = normalizza(programmaPredefinito());
    assert.equal(fasciaAttiva(p, d(0, 7)).temp, 20.5);
    assert.equal(fasciaAttiva(p, d(0, 9)).temp, 18);
    // lunedì 05:00 -> ultima fascia di domenica (23:00, 17)
    assert.equal(fasciaAttiva(p, d(0, 5)).temp, 17);
    assert.equal(prossimoCambio(p, d(0, 7)).alle.getHours(), 8);
    // sabato 23:30 -> prossimo cambio domenica 08:00
    const c = prossimoCambio(p, d(5, 23, 30));
    assert.equal(c.alle.getDay(), 0);
    assert.equal(c.alle.getHours(), 8);
});

test("normalizza scarta fasce non valide e ordina", () => {
    const p = normalizza({ lun: [{ ora: "18:00", temp: 21 }, { ora: "25:00", temp: 20 }, { ora: "07:00", temp: 40 }] });
    assert.deepEqual(p.lun, [{ ora: "07:00", temp: 30 }, { ora: "18:00", temp: 21 }]);
    assert.ok(p.mar.length > 0);
});

function zona() {
    const z = new Zona({ id: "s", nome: "Salotto", parametri: { minAcceso: 3, minSpento: 3 } });
    return z;
}

test("isteresi e tempi minimi", () => {
    const z = zona();
    z.impostaModo(MODO.MANUALE);
    z.impostaTarget(20);
    let t = d(0, 10).getTime();
    z.nuovaLettura(19.9, t);
    assert.equal(z.decidi(t), false);            // dentro la banda: resta spento
    z.nuovaLettura(19.7, t);
    assert.equal(z.decidi(t), true);             // sotto 19,75: accende
    t += 60_000;
    z.nuovaLettura(20.5, t);
    assert.equal(z.decidi(t), true);             // tempo minimo di accensione
    t += 3 * 60_000;
    assert.equal(z.decidi(t), false);            // ora spegne
    t += 60_000;
    z.nuovaLettura(19, t);
    assert.equal(z.decidi(t), false);            // tempo minimo di spegnimento
    t += 3 * 60_000;
    z.nuovaLettura(19, t);
    assert.equal(z.decidi(t), true);
});

test("sensore senza letture: non scalda", () => {
    const z = zona();
    const t = d(0, 10).getTime();
    z.nuovaLettura(15, t);
    assert.equal(z.decidi(t), true);
    assert.equal(z.decidi(t + 61 * 60_000), false);
});

test("modifica in AUTO vale fino alla fascia successiva", () => {
    const z = zona();
    const t = d(0, 9).getTime();                 // fascia 08:30 -> 18
    z.impostaTarget(22, t);
    assert.deepEqual(z.target(t), { temp: 22, fonte: "modifica" });
    assert.deepEqual(z.target(d(0, 17, 31).getTime()), { temp: 20.5, fonte: "programma" });
});

test("spento = antigelo, vacanza e boost hanno priorità", () => {
    const z = zona();
    const t = d(0, 9).getTime();
    z.impostaModo(MODO.SPENTO);
    assert.equal(z.target(t).temp, 7);
    assert.equal(z.target(t, true).fonte, "vacanza");
    z.impostaBoost(true, t);
    assert.equal(z.target(t).fonte, "boost");
    assert.equal(z.target(t + 61 * 60_000).fonte, "antigelo");
});
