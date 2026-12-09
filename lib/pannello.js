// Pannello per l'iPad: pagina e API raggiungibili solo dalla rete di casa.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { indirizzoLocale, nomeLocale } from "./rete.js";

const CARTELLA = join(dirname(fileURLToPath(import.meta.url)), "..", "pannello");
const FILE = {
    "index.html": "text/html; charset=utf-8",
    "logica.js": "text/javascript; charset=utf-8",
    "icona.png": "image/png",
};
const MAX_CORPO = 100_000;
const PING_MS = 25_000;

const errore = (msg, codice) => Object.assign(new Error(msg), { codice });

function leggiCorpo(req) {
    return new Promise((ok, ko) => {
        let s = "", troppo = false;
        req.on("data", c => { if (troppo) return; s += c; if (s.length > MAX_CORPO) { troppo = true; s = ""; } });
        req.on("end", () => {
            if (troppo) return ko(errore("richiesta troppo grande", 400));
            let v;
            try { v = s ? JSON.parse(s) : {}; } catch { return ko(errore("richiesta non valida", 400)); }
            if (!v || typeof v !== "object" || Array.isArray(v)) return ko(errore("richiesta non valida", 400));
            ok(v);
        });
        req.on("error", ko);
    });
}

export function avviaPannello(piattaforma, porta, { host = "::", cartella = CARTELLA } = {}) {
    const server = createServer(async (req, res) => {
        const rispondi = (codice, dati) => {
            res.writeHead(codice, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(JSON.stringify(dati));
        };
        try {
            if (!indirizzoLocale(req.socket.remoteAddress) || !nomeLocale(req.headers.host)) {
                return rispondi(403, { errore: "solo dalla rete di casa" });
            }
            // Solo la pagina del pannello: niente richieste da altri siti aperti nel browser
            const origine = req.headers.origin;
            if (origine && origine !== `http://${req.headers.host}`) return rispondi(403, { errore: "origine non consentita" });
            const percorso = new URL(req.url, "http://x").pathname;
            const m = req.method;
            if (m === "POST" && !/^application\/json\b/i.test(req.headers["content-type"] ?? "")) {
                return rispondi(415, { errore: "serve una richiesta JSON" });
            }

            if (m === "GET" && !percorso.startsWith("/api/")) {
                const nome = percorso === "/" ? "index.html" : percorso.slice(1);
                if (!Object.hasOwn(FILE, nome)) return rispondi(404, { errore: "non trovato" });
                const dati = await readFile(join(cartella, nome)).catch(() => null);
                if (!dati) return rispondi(404, { errore: "non trovato" });
                res.writeHead(200, { "Content-Type": FILE[nome], "Cache-Control": "no-cache" });
                return res.end(dati);
            }
            if (m === "GET" && percorso === "/api/stato") return rispondi(200, piattaforma.stato());
            if (m === "GET" && percorso === "/api/eventi") {
                res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
                const invia = s => res.write(`data: ${JSON.stringify(s)}\n\n`);
                invia(piattaforma.stato());
                const disiscrivi = piattaforma.suCambio(invia);
                const ping = setInterval(() => res.write(": ping\n\n"), PING_MS);
                req.on("close", () => { clearInterval(ping); disiscrivi(); });
                return;
            }
            if (m === "POST" && percorso === "/api/vacanza") {
                const { attiva } = await leggiCorpo(req);
                if (typeof attiva !== "boolean") throw errore("valore non valido", 400);
                piattaforma.impostaVacanza(attiva);
                return rispondi(200, piattaforma.stato());
            }
            const zona = /^\/api\/zona\/([^/]+)(\/programma)?$/.exec(percorso);
            if (m === "POST" && zona) {
                const id = decodeURIComponent(zona[1]);
                const corpo = await leggiCorpo(req);
                if (zona[2]) piattaforma.salvaProgramma(id, corpo.programma);
                else piattaforma.comandaZona(id, corpo);
                return rispondi(200, piattaforma.stato());
            }
            rispondi(404, { errore: "non trovato" });
        } catch (e) {
            if (!e.codice) piattaforma.log.warn(`Pannello: ${e.message}`);
            if (!res.headersSent) rispondi(e.codice ?? 500, { errore: e.message });
        }
    });
    server.on("error", e => piattaforma.log.error(`Pannello iPad non avviato sulla porta ${porta}: ${e.message}`));
    server.listen(porta, host);
    return server;
}
