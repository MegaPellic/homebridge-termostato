import { test } from "node:test";
import assert from "node:assert/strict";
import { indirizzoLocale } from "../lib/rete.js";

test("consente solo la rete di casa", () => {
    for (const ip of ["192.168.1.5", "10.0.0.2", "172.16.4.1", "172.31.255.255", "127.0.0.1", "::1",
        "::ffff:192.168.1.5", "fd09:a3db:f757::10", "fe80::1c66:4f0e:36c:9fda"]) assert.equal(indirizzoLocale(ip), true, ip);
    for (const ip of ["8.8.8.8", "172.32.0.1", "::ffff:8.8.8.8", "2a01:4f8::1", "", undefined, "boh"]) assert.equal(indirizzoLocale(ip), false, String(ip));
});
