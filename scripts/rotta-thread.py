#!/usr/bin/env python3
# Strada IPv6 verso la rete Thread, scoperta dagli annunci dei router (HomePod, Apple TV).
# Il kernel del Synology ignora l'opzione "Route Information" degli annunci: la applichiamo noi.
# Uso (root):  python3 rotta-thread.py [scheda] [--prova]
import ipaddress
import re
import select
import socket
import struct
import subprocess
import sys
import time

ASCOLTO_S = 10
RA, RS, RIO = 134, 133, 24
ULA = ipaddress.IPv6Network("fc00::/7")


def leggi_annuncio(dati):
    """Prefissi /64 privati (ULA) annunciati con lifetime > 0 in una Router Advertisement."""
    if len(dati) < 16 or dati[0] != RA:
        return []
    out = []
    i = 16
    while i + 2 <= len(dati):
        tipo, lung = dati[i], dati[i + 1] * 8
        if lung == 0 or i + lung > len(dati):
            return []
        if tipo == RIO and lung >= 16 and dati[i + 2] == 64:
            plen = dati[i + 2]
            vita = struct.unpack("!I", dati[i + 4:i + 8])[0]
            byte = dati[i + 8:i + lung] + bytes(16)
            rete = ipaddress.IPv6Network((byte[:16], plen), strict=False)
            if vita > 0 and rete.subnet_of(ULA):
                out.append((rete.with_prefixlen, plen))
        i += lung
    return out


def scegli(routers, attuale):
    """Tiene il router attuale se annuncia ancora il prefisso, per non saltare tra più router."""
    return attuale if attuale in routers else sorted(routers)[0]


def ascolta(scheda):
    """Chiede gli annunci e li raccoglie: {prefisso: [router]}."""
    s = socket.socket(socket.AF_INET6, socket.SOCK_RAW, socket.IPPROTO_ICMPV6)
    s.setsockopt(socket.SOL_SOCKET, getattr(socket, "SO_BINDTODEVICE", 25), scheda.encode())
    s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_MULTICAST_HOPS, 255)
    s.sendto(bytes([RS, 0, 0, 0, 0, 0, 0, 0]), ("ff02::2", 0, 0, socket.if_nametoindex(scheda)))
    trovati = {}
    fine = time.monotonic() + ASCOLTO_S
    while True:
        resta = fine - time.monotonic()
        if resta <= 0 or not select.select([s], [], [], resta)[0]:
            break
        dati, mitt = s.recvfrom(2048)
        router = mitt[0].split("%")[0]
        if not router.startswith("fe80:"):
            continue
        try:
            annunciati = leggi_annuncio(dati)
        except ValueError:
            continue
        for prefisso, _ in annunciati:
            trovati.setdefault(prefisso, [])
            if router not in trovati[prefisso]:
                trovati[prefisso].append(router)
    s.close()
    return trovati


def da_impostare(routers, strade):
    """Router da impostare per un prefisso, o None se non va toccato.
    strade: uscita di `ip -6 route show <prefisso>`. Una strada senza "via" è una rete
    a cui il NAS è collegato direttamente (es. la rete locale del router): non si tocca."""
    if strade.strip() and "via" not in strade:
        return None
    trovato = re.search(r"via (\S+)", strade)
    attuale = trovato.group(1) if trovato else None
    router = scegli(routers, attuale)
    return None if router == attuale else router


def strade_di(prefisso):
    return subprocess.run(["ip", "-6", "route", "show", prefisso], stdout=subprocess.PIPE, universal_newlines=True).stdout


def main(argomenti):
    prova = "--prova" in argomenti
    schede = [a for a in argomenti if not a.startswith("--")]
    scheda = schede[0] if schede else "eth0"
    for prefisso, routers in ascolta(scheda).items():
        strade = strade_di(prefisso)
        router = da_impostare(routers, strade)
        if prova:
            azione = "imposterei via {}".format(router) if router else "nessuna modifica"
            print("{}: {} (attuale: {}; annunciato da: {})".format(prefisso, azione, strade.strip() or "nessuna", ", ".join(routers)))
        elif router:
            subprocess.run(["ip", "-6", "route", "replace", prefisso, "via", router, "dev", scheda], check=True)
            print("Strada Thread: {} via {}".format(prefisso, router))


if __name__ == "__main__":
    main(sys.argv[1:])
