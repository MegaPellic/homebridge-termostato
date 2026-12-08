// Controller Matter: si aggiunge come secondo gestore (multi-admin) ai dispositivi già in Casa.
// Non contiene comandi per rimuovere o resettare i dispositivi.
import { EventEmitter } from "node:events";
import { Environment, StorageService, Logger, LogLevel } from "@matter/main";
import {
    TemperatureMeasurement, RelativeHumidityMeasurement, OnOff, BasicInformation, GeneralCommissioning,
} from "@matter/main/clusters";
import { ManualPairingCodeCodec, NodeId } from "@matter/main/types";
import { CommissioningController } from "@project-chip/matter.js";
import { NodeStates } from "@project-chip/matter.js/device";

const ID_TEMP = TemperatureMeasurement.Cluster.id;
const ID_UMID = RelativeHumidityMeasurement.Cluster.id;
const ID_ONOFF = OnOff.Cluster.id;

const STATI = {
    [NodeStates.Connected]: "collegato",
    [NodeStates.Disconnected]: "scollegato",
    [NodeStates.Reconnecting]: "riconnessione",
    [NodeStates.WaitingForDeviceDiscovery]: "in attesa",
};

function tuttiEndpoint(node) {
    const out = [];
    const visita = ep => { out.push(ep); for (const c of ep.getChildEndpoints()) visita(c); };
    for (const d of node.getDevices()) visita(d);
    return out;
}

export class Matter extends EventEmitter {
    constructor({ cartella, schedaRete, log }) {
        super();
        this.cartella = cartella;
        this.schedaRete = schedaRete;
        this.log = log;
        this.nodi = new Map(); // id stringa -> { node, temp, umid, rele, stato, nome }
    }

    async avvia() {
        Logger.level = LogLevel.ERROR;
        const env = Environment.default;
        env.vars.set("storage.path", this.cartella);
        if (this.schedaRete && this.schedaRete !== "tutte") env.vars.set("mdns.networkInterface", this.schedaRete);
        env.get(StorageService);
        this.controller = new CommissioningController({
            environment: { environment: env, id: "termostato" },
            autoConnect: false,
            adminFabricLabel: "Termostato Homebridge",
        });
        await this.controller.start();
        this.avviato = true;
        for (const id of this.controller.getCommissionedNodes()) {
            this.collega(id.toString()).catch(e => this.log.warn(`Matter: nodo ${id} non collegato: ${e.message}`));
        }
    }

    info(id) {
        return this.nodi.get(String(id)) ?? null;
    }

    elenco() {
        if (!this.avviato) return [];
        return this.controller.getCommissionedNodes().map(id => {
            const n = this.nodi.get(id.toString()) ?? {};
            return {
                id: id.toString(), nome: n.nome ?? "", stato: n.stato ?? "in avvio",
                temperatura: n.temp ?? null, umidita: n.umid ?? null, rele: n.rele ?? null,
                haSensore: !!n.haSensore, haRele: !!n.haRele,
            };
        });
    }

    async collega(id) {
        const voce = this.nodi.get(id) ?? { stato: "in avvio" };
        this.nodi.set(id, voce);
        const node = await this.controller.getNode(NodeId(BigInt(id)));
        voce.node = node;

        node.events.stateChanged.on(s => {
            voce.stato = STATI[s] ?? String(s);
            this.emit("stato", id, voce.stato);
        });
        node.events.attributeChanged.on(({ path: { clusterId, attributeName }, value }) => {
            if (clusterId === ID_TEMP && attributeName === "measuredValue" && value !== null) {
                voce.temp = value / 100;
                this.emit("temperatura", id, voce.temp);
            } else if (clusterId === ID_UMID && attributeName === "measuredValue" && value !== null) {
                voce.umid = value / 100;
                this.emit("umidita", id, voce.umid);
            } else if (clusterId === ID_ONOFF && attributeName === "onOff") {
                voce.rele = !!value;
                this.emit("rele", id, voce.rele);
            }
        });

        if (!node.isConnected) node.connect();
        if (!node.initialized) await node.events.initialized;

        // Lettura iniziale dai valori ricevuti con la sottoscrizione
        const info = node.getRootClusterClient(BasicInformation.Cluster);
        voce.nome = (await info?.getNodeLabelAttribute().catch(() => "")) || (await info?.getProductNameAttribute().catch(() => "")) || "";
        for (const ep of tuttiEndpoint(node)) {
            const t = ep.getClusterClient(TemperatureMeasurement.Cluster);
            const u = ep.getClusterClient(RelativeHumidityMeasurement.Cluster);
            const r = ep.getClusterClient(OnOff.Cluster);
            if (t && !voce.haSensore) {
                voce.haSensore = true;
                const v = await t.getMeasuredValueAttribute().catch(() => null);
                if (v !== null && v !== undefined) { voce.temp = v / 100; this.emit("temperatura", id, voce.temp); }
            }
            if (u && voce.umid === undefined) {
                const v = await u.getMeasuredValueAttribute().catch(() => null);
                if (v !== null && v !== undefined) { voce.umid = v / 100; this.emit("umidita", id, voce.umid); }
            }
            if (r && !voce.haRele) {
                voce.haRele = true;
                voce.clientRele = r;
                const v = await r.getOnOffAttribute().catch(() => null);
                if (v !== null && v !== undefined) { voce.rele = !!v; this.emit("rele", id, voce.rele); }
            }
        }
        voce.stato = node.isConnected ? "collegato" : voce.stato;
        this.log.info(`Matter: nodo ${id} pronto (${voce.nome || "senza nome"}${voce.haSensore ? ", sensore" : ""}${voce.haRele ? ", relè" : ""})`);
        this.emit("pronto", id);
        return voce;
    }

    async abbina(codice) {
        const pulito = String(codice ?? "").replace(/\D/g, "");
        if (pulito.length !== 11 && pulito.length !== 21) throw new Error("Il codice deve avere 11 cifre");
        const dati = ManualPairingCodeCodec.decode(pulito);
        const nodeId = await this.controller.commissionNode({
            commissioning: {
                regulatoryLocation: GeneralCommissioning.RegulatoryLocationType.Indoor,
                regulatoryCountryCode: "IT",
            },
            discovery: {
                identifierData: { shortDiscriminator: dati.shortDiscriminator },
                discoveryCapabilities: { onIpNetwork: true },
            },
            passcode: dati.passcode,
        });
        const id = nodeId.toString();
        const voce = await this.collega(id);
        return { id, nome: voce.nome, haSensore: !!voce.haSensore, haRele: !!voce.haRele };
    }

    async rele(id, acceso) {
        const voce = this.nodi.get(String(id));
        if (!voce?.clientRele) throw new Error(`relè ${id} non pronto`);
        await (acceso ? voce.clientRele.on() : voce.clientRele.off());
        voce.rele = acceso;
        this.emit("rele", String(id), acceso);
    }

    async chiudi() {
        await this.controller?.close();
    }
}
