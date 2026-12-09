#!/bin/sh
# Strada IPv6 verso la rete Thread (HomePod/Apple TV come border router).
# Il kernel del Synology non la impara da solo: rotta-thread.py la scopre dagli annunci dei router.
# Da lanciare come root all'avvio (ATTESA=30) e ogni 5 minuti.
# Valori di ripiego, usati solo se dopo lo script la strada manca ancora:
PREFISSO="fd9f:2814:e209::/64"
HOMEPOD="fe80::1c66:4f0e:36c:9fda"
QUI="$(dirname "$0")"
sleep "${ATTESA:-0}"
command -v python3 >/dev/null 2>&1 && python3 "$QUI/rotta-thread.py" eth0
# Se dopo lo script la strada manca ancora (nessun annuncio o Python assente), valori fissi
ip -6 route show "$PREFISSO" | grep -q via || ip -6 route replace "$PREFISSO" via "$HOMEPOD" dev eth0
