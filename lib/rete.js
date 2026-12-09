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
