// Ponte tra la pagina del plugin (browser) e l'API locale del plugin (127.0.0.1).
import { HomebridgePluginUiServer, RequestError } from "@homebridge/plugin-ui-utils";

class Server extends HomebridgePluginUiServer {
    constructor() {
        super();
        const inoltra = (percorso, metodo) => async (dati = {}) => {
            const porta = Number(dati.porta) || 18787;
            let r;
            try {
                r = await fetch(`http://127.0.0.1:${porta}${percorso}`, {
                    method: metodo,
                    headers: { "Content-Type": "application/json" },
                    body: metodo === "POST" ? JSON.stringify(dati) : undefined,
                    signal: AbortSignal.timeout(percorso === "/abbina" ? 180_000 : 15_000),
                });
            } catch {
                throw new RequestError("Il plugin non risponde: è avviato? (riavvia Homebridge dopo l'installazione)", {});
            }
            const json = await r.json().catch(() => ({}));
            if (!r.ok) throw new RequestError(json.errore ?? `Errore ${r.status}`, json);
            return json;
        };
        this.onRequest("/stato", inoltra("/stato", "GET"));
        this.onRequest("/ricarica", inoltra("/ricarica", "POST"));
        this.onRequest("/abbina", inoltra("/abbina", "POST"));
        this.onRequest("/prova-rele", inoltra("/prova-rele", "POST"));
        this.ready();
    }
}

(() => new Server())();
