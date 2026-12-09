import { test } from "node:test";
import assert from "node:assert/strict";
import { indirizzoLocale, nomeLocale } from "../lib/rete.js";

test("consente solo la rete di casa", () => {
    for (const ip of ["192.168.1.5", "10.0.0.2", "172.16.4.1", "172.31.255.255", "127.0.0.1", "::1",
        "::ffff:192.168.1.5", "fd09:a3db:f757::10", "fe80::1c66:4f0e:36c:9fda"]) assert.equal(indirizzoLocale(ip), true, ip);
    for (const ip of ["8.8.8.8", "172.32.0.1", "::ffff:8.8.8.8", "2a01:4f8::1", "", undefined, "boh"]) assert.equal(indirizzoLocale(ip), false, String(ip));
});

test("nomi con cui si raggiunge il pannello", () => {
    for (const h of ["192.168.1.200:18788", "[fd09::10]:18788", "[::1]:18788", "localhost:18788", "pellicnas:18788",
        "pellicnas.local:18788", "nas.lan", "nas.home.arpa:18788", "127.0.0.1"]) assert.equal(nomeLocale(h), true, h);
    for (const h of ["cattivo.example:18788", "nas.example.com", "", undefined]) assert.equal(nomeLocale(h), false, String(h));
});
