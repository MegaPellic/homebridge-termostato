// Riconosce gli indirizzi della rete di casa (privati, locali o del NAS stesso).
import { isIPv4, isIPv6 } from "node:net";

function ipv4Locale(ip) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function indirizzoLocale(ip) {
    if (typeof ip !== "string") return false;
    const ind = ip.toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");
    if (isIPv4(ind)) return ipv4Locale(ind);
    if (!isIPv6(ind)) return false;
    if (ind === "::1") return true;
    const primo = parseInt(ind.split(":")[0] || "0", 16);
    return (primo & 0xfe00) === 0xfc00 || (primo & 0xffc0) === 0xfe80;
}

/** Il nome usato per raggiungere il pannello (intestazione Host) è della rete di casa?
 *  Indirizzi IP, nomi senza punti e domini locali. Blocca i siti esterni che si fanno risolvere nell'IP del NAS. */
export function nomeLocale(host) {
    if (typeof host !== "string" || !host) return false;
    const nome = host.toLowerCase().replace(/^\[(.*)\](:\d+)?$/, "$1").replace(/:\d+$/, "");
    if (isIPv4(nome) || isIPv6(nome)) return true;
    return !nome.includes(".") || /\.(local|lan|home|home\.arpa|localhost)$/.test(nome);
}
