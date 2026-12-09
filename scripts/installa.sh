#!/bin/sh
# Installa il plugin homebridge-termostato sul Synology.
# Uso (in SSH, dalla cartella del plugin):  sudo sh scripts/installa.sh
set -e
QUI="$(cd "$(dirname "$0")/.." && pwd)"

# 1. Homebridge: processo, Node.js, utente
PID=$(ps aux | awk '$11=="homebridge"{print $2; exit}')
[ -n "$PID" ] || { echo "Homebridge non è in esecuzione."; exit 1; }
NODE=$(readlink /proc/$PID/exe)
NODEDIR=$(dirname "$NODE")
HBUSER=$(stat -c %U /proc/$PID)
echo "Node.js: $NODE ($("$NODE" -v)) - utente: $HBUSER"

# 2. Cartella dati di Homebridge (quella con config.json)
STORAGE=""
for d in /var/packages/homebridge/shares/homebridge /volume1/homebridge /var/packages/homebridge/var /var/packages/homebridge/home; do
  [ -f "$d/config.json" ] && { STORAGE="$d"; break; }
done
[ -n "$STORAGE" ] || STORAGE=$(dirname "$(find /volume1 -maxdepth 3 -name config.json -path '*omebridge*' 2>/dev/null | head -1)")
[ -f "$STORAGE/config.json" ] || { echo "Non trovo config.json di Homebridge."; exit 1; }
STORAGE=$(cd "$STORAGE" && pwd -P)
echo "Dati Homebridge: $STORAGE"

# 3. Installa il pacchetto (le librerie Matter si scaricano da npm)
TGZ=$(ls "$QUI"/homebridge-termostato-*.tgz | tail -1)
cp "$TGZ" /tmp/homebridge-termostato.tgz && chmod 644 /tmp/homebridge-termostato.tgz
cd "$STORAGE"
NPMCLI=""
for f in "$NODEDIR/../lib/node_modules/npm/bin/npm-cli.js" /var/packages/homebridge/target/app/lib/node_modules/npm/bin/npm-cli.js; do
  [ -f "$f" ] && { NPMCLI="$f"; break; }
done
[ -n "$NPMCLI" ] || NPMCLI=$(find /volume1/@appstore /var/packages/homebridge/target /volume1/homebridge -name npm-cli.js -path '*npm/bin/*' 2>/dev/null | head -1)
[ -n "$NPMCLI" ] || { echo "Non trovo npm."; exit 1; }
echo "npm: $NPMCLI"
sudo -u "$HBUSER" env HOME="$STORAGE" npm_config_cache=/tmp/hb-npm-cache PATH="$NODEDIR:$PATH" "$NODE" "$NPMCLI" install --omit=dev --no-audit --no-fund /tmp/homebridge-termostato.tgz
rm -f /tmp/homebridge-termostato.tgz

# 4. Abbinamenti fatti col programma di prova (solo la prima volta)
PROVA="/volume1/Download/prova/dati"
if [ -d "$PROVA" ] && [ ! -d "$STORAGE/termostato-matter" ]; then
  cp -R "$PROVA" "$STORAGE/termostato-matter"
  chown -R "$HBUSER" "$STORAGE/termostato-matter"
  echo "Abbinamenti copiati dal programma di prova."
fi

# 5. Configurazione
sudo -u "$HBUSER" "$NODE" "$STORAGE/node_modules/homebridge-termostato/scripts/configura.mjs" "$STORAGE/config.json"

# 6. Strada verso la rete Thread (subito; poi con l'Utilità di pianificazione)
sh "$QUI/scripts/rotta-thread.sh" && echo "Strada Thread attiva."

# 7. Riavvio
echo "Riavvio Homebridge..."
synopkg restart homebridge >/dev/null 2>&1 && echo "Fatto." || echo "Riavvia Homebridge dall'interfaccia web."

echo ""
echo "Attività da creare in DSM (Utilità di pianificazione, utente root):"
echo "  Attivata, evento Avvio:          ATTESA=30 sh $STORAGE/node_modules/homebridge-termostato/scripts/rotta-thread.sh"
echo "  Programmata, ogni 5 minuti:      sh $STORAGE/node_modules/homebridge-termostato/scripts/rotta-thread.sh"
echo ""
echo "Ora puoi cancellare /volume1/Download/prova e la cartella di installazione."
