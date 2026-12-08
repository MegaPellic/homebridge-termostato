// Aggiunge il blocco del plugin a config.json se manca (con bridge separato).
// Uso: node configura.mjs <percorso config.json>
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const percorso = process.argv[2];
const cfg = JSON.parse(readFileSync(percorso, "utf8"));
cfg.platforms ??= [];
if (cfg.platforms.some(p => p.platform === "TermostatoMatter")) {
    console.log("Configurazione del plugin già presente: non la tocco.");
    process.exit(0);
}
copyFileSync(percorso, percorso + ".prima-del-termostato");
const mac = [0x0e, ...randomBytes(5)].map(b => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
cfg.platforms.push({
    platform: "TermostatoMatter",
    name: "Termostato",
    schedaRete: "eth0",
    zone: [
        { id: "salotto", nome: "Salotto", sensore: "1", rele: "2" },
        { id: "studio", nome: "Studio", sensore: "", rele: "" },
    ],
    _bridge: { username: mac, port: 51000 + Math.floor(Math.random() * 900), name: "Termostato" },
});
writeFileSync(percorso, JSON.stringify(cfg, null, 4));
console.log("Configurazione aggiunta (copia di sicurezza: config.json.prima-del-termostato).");
