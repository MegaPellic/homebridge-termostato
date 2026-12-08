#!/bin/sh
# Strada IPv6 verso la rete Thread (HomePod mini come border router).
# Il kernel del Synology non la impara da solo: va aggiunta a ogni avvio.
# Se cambi o resetti l'HomePod, aggiorna i due valori con:  netstat -rn -f inet6 | grep fd   (dal Mac)
PREFISSO="fd9f:2814:e209::/64"
HOMEPOD="fe80::1c66:4f0e:36c:9fda"
sleep 30
ip -6 route replace "$PREFISSO" via "$HOMEPOD" dev eth0
