// API locale (solo 127.0.0.1) usata dalla pagina del plugin in Homebridge.
import { createServer } from "node:http";

function leggiCorpo(req) {
    return new Promise((ok, ko) => {
        let s = "";
        req.on("data", c => { s += c; if (s.length > 1e6) req.destroy(); });
        req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { ko(e); } });
        req.on("error", ko);
    });
}

export function avviaApi(piattaforma, porta) {
    const server = createServer(async (req, res) => {
        const rispondi = (codice, dati) => {
            res.writeHead(codice, { "Content-Type": "application/json" });
            res.end(JSON.stringify(dati));
        };
        try {
            if (req.method === "GET" && req.url === "/stato") return rispondi(200, piattaforma.stato());
            if (req.method === "POST" && req.url === "/ricarica") return rispondi(200, piattaforma.ricarica());
            if (req.method === "POST" && req.url === "/abbina") {
                const { codice } = await leggiCorpo(req);
                if (!piattaforma.matter?.avviato) throw new Error("Matter non è avviato: controlla il log di Homebridge");
                piattaforma.log.info("Abbinamento in corso...");
                const info = await piattaforma.matter.abbina(codice);
                piattaforma.log.info(`Abbinato nodo ${info.id} (${info.nome || "senza nome"})`);
                return rispondi(200, info);
            }
            if (req.method === "POST" && req.url === "/prova-rele") {
                const { id, acceso } = await leggiCorpo(req);
                if (!piattaforma.matter?.avviato) throw new Error("Matter non è avviato");
                await piattaforma.matter.rele(id, !!acceso);
                return rispondi(200, { ok: true });
            }
            rispondi(404, { errore: "non trovato" });
        } catch (e) {
            rispondi(500, { errore: e.message });
        }
    });
    server.on("error", e => piattaforma.log.error(`API locale non avviata sulla porta ${porta}: ${e.message}`));
    server.listen(porta, "127.0.0.1");
    return server;
}
