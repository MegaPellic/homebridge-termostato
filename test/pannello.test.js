import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { avviaPannello } from "../lib/pannello.js";

const chiamate = [];
const iscritti = new Set();
let lancia = null;
const finta = {
    log: { info() {}, warn() {}, error() {} },
    stato: () => ({ vacanza: false, zone: [{ id: "soggiorno" }] }),
    comandaZona: (id, cmd) => { if (lancia) throw lancia; chiamate.push(["zona", id, cmd]); },
    impostaVacanza: v => chiamate.push(["vacanza", v]),
    salvaProgramma: (id, p) => chiamate.push(["programma", id, p]),
    suCambio: fn => { iscritti.add(fn); return () => iscritti.delete(fn); },
    emetti() { for (const fn of iscritti) fn({ vacanza: true, zone: [] }); },
};

let server, url;
before(async () => {
    server = avviaPannello(finta, 0, { host: "127.0.0.1" });
    await new Promise(r => server.once("listening", r));
    url = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const post = (p, corpo) => fetch(url + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo });

test("serve la pagina", async () => {
    const r = await fetch(url + "/");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/html/);
    assert.match(await r.text(), /<!DOCTYPE html>/);
});

test("file non in elenco", async () => {
    for (const p of ["/../package.json", "/lib/api.js", "/%2e%2e/package.json", "/pannello.js"]) {
        assert.equal((await fetch(url + p)).status, 404, p);
    }
});

test("stato", async () => {
    const r = await fetch(url + "/api/stato");
    assert.deepEqual(await r.json(), { vacanza: false, zone: [{ id: "soggiorno" }] });
});

test("comando zona", async () => {
    chiamate.length = 0;
    const r = await post("/api/zona/soggiorno", '{"temp":21}');
    assert.equal(r.status, 200);
    assert.deepEqual(chiamate, [["zona", "soggiorno", { temp: 21 }]]);
    assert.ok((await r.json()).zone);
});

test("errori", async () => {
    assert.equal((await post("/api/zona/soggiorno", "{rotto")).status, 400);
    for (const c of ["null", "5", "[1]"]) {
        assert.equal((await post("/api/zona/camera/programma", c)).status, 400, c);
        assert.equal((await post("/api/vacanza", c)).status, 400, c);
    }
    lancia = Object.assign(new Error("zona non trovata"), { codice: 404 });
    const r = await post("/api/zona/cantina", '{"temp":21}');
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { errore: "zona non trovata" });
    lancia = new Error("boh");
    assert.equal((await post("/api/zona/soggiorno", '{"temp":21}')).status, 500);
    lancia = null;
    assert.equal((await post("/api/vacanza", '{"attiva":"si"}')).status, 400);
    assert.equal((await post("/api/vacanza", "x".repeat(200_000))).status, 400);
    assert.equal((await fetch(url + "/api/nulla")).status, 404);
});

test("comandi solo come JSON e dalla pagina stessa", async () => {
    chiamate.length = 0;
    const testo = await fetch(url + "/api/vacanza", { method: "POST", headers: { "Content-Type": "text/plain" }, body: '{"attiva":true}' });
    assert.equal(testo.status, 415);
    const senza = await fetch(url + "/api/vacanza", { method: "POST", body: '{"attiva":true}' });
    assert.equal(senza.status, 415);
    const altra = await fetch(url + "/api/vacanza", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://cattivo.example" }, body: '{"attiva":true}' });
    assert.equal(altra.status, 403);
    assert.deepEqual(chiamate, []);
    const stessa = await fetch(url + "/api/vacanza", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", Origin: url }, body: '{"attiva":true}' });
    assert.equal(stessa.status, 200);
    const lettura = await fetch(url + "/api/stato", { headers: { Origin: "http://cattivo.example" } });
    assert.equal(lettura.status, 403);
    // Un sito che si fa risolvere nell'indirizzo del NAS (DNS rebinding) ha un nome non di casa
    const http = await import("node:http");
    const stato = await new Promise(ok => http.get(url + "/api/stato", { headers: { Host: "cattivo.example:18788" } }, r => { r.resume(); ok(r.statusCode); }));
    assert.equal(stato, 403);
});

test("vacanza", async () => {
    chiamate.length = 0;
    assert.equal((await post("/api/vacanza", '{"attiva":true}')).status, 200);
    assert.deepEqual(chiamate, [["vacanza", true]]);
});

test("programma", async () => {
    chiamate.length = 0;
    const r = await post("/api/zona/camera/programma", '{"programma":{"lun":[{"ora":"07:00","temp":20}]}}');
    assert.equal(r.status, 200);
    assert.deepEqual(chiamate, [["programma", "camera", { lun: [{ ora: "07:00", temp: 20 }] }]]);
});

test("eventi", async () => {
    const ctl = new AbortController();
    const r = await fetch(url + "/api/eventi", { signal: ctl.signal });
    assert.match(r.headers.get("content-type"), /text\/event-stream/);
    const lettore = r.body.getReader();
    const dec = new TextDecoder();
    const blocco = async () => {
        let s = "";
        while (!s.includes("\n\n")) s += dec.decode((await lettore.read()).value);
        return s;
    };
    assert.match(await blocco(), /^data: \{"vacanza":false/);
    finta.emetti();
    assert.match(await blocco(), /data: \{"vacanza":true/);
    ctl.abort();
    await new Promise(r => setTimeout(r, 100));
    assert.equal(iscritti.size, 0);
});
