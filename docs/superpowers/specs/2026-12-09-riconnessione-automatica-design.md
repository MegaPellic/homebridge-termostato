# Riconnessione automatica dei dispositivi — design breve

## Perché
Dopo un riavvio di Homebridge, del NAS, della rete o dell'HomePod il termostato deve ritrovare da solo sensori e relè, senza interventi in SSH. Non è ancora successo: è prevenzione.

## Obiettivi
- La strada IPv6 verso la rete Thread si aggiorna da sola, anche se l'HomePod cambia indirizzo o il ruolo di border router passa a un altro dispositivo Apple.
- Il plugin ritenta i dispositivi che non rispondono, all'avvio e dopo.
- Il comando del relè resta valido dopo una riconnessione.

## Non obiettivi
- Nessuna modifica alla logica del termostato (fasce, isteresi, sicurezze).
- Nessun comando di rimozione o reset dei dispositivi.

## Anti-obiettivi
- Non deve mai togliere una strada funzionante solo perché in un giro non ha sentito annunci.
- Non deve inondare di tentativi i dispositivi o riempire il log.

## Approcci considerati
- **A. Script che scopre la strada dagli annunci dei router (scelto).** Il NAS ascolta gli annunci IPv6 (Router Advertisement) di HomePod/Apple TV, legge la strada verso la rete Thread (opzione "Route Information") e la imposta. Regge cambi e sostituzioni dell'HomePod.
- B. Far imparare la strada al kernel (`accept_ra_rt_info_max_plen`): scartato, il kernel Synology non la impara da solo.
- C. Valori fissi ripetuti periodicamente: scartato, non copre il caso più probabile (HomePod che cambia valori).

## Design
1. **`scripts/rotta-thread.py`** (Python 3, eseguito come root): invia una Router Solicitation su `eth0`, ascolta gli annunci per circa 10 secondi, estrae le strade `fd…/64` e il mittente (indirizzo `fe80::` del router), poi esegue `ip -6 route replace <prefisso> via <router> dev eth0`. Se non sente nulla, non tocca la strada esistente. Scrive una riga di log solo quando la strada cambia.
2. **`scripts/rotta-thread.sh`**: diventa un lanciatore dello script Python, con i valori fissi attuali come ripiego se Python manca.
3. **Attività DSM**: oltre a quella all'avvio, una ripetuta ogni 5 minuti (utente root) con lo stesso comando. `installa.sh` stampa le istruzioni.
4. **`lib/matter.js`**:
   - il collegamento iniziale fallito viene ritentato con attese crescenti (1, 2, 5, poi ogni 10 minuti);
   - sull'evento `structureChanged` del nodo vengono riletti gli endpoint e riagganciato il client del relè;
   - se un nodo resta non collegato per più di 10 minuti, si forza `triggerReconnect()`;
   - i gestori di eventi si registrano una sola volta per nodo.
5. **Test**: test unitari per l'analisi degli annunci (script Python con pacchetti di esempio) e per la logica dei tentativi.

## Lasciato a chi costruisce
- Intervalli esatti dei tentativi e del controllo, entro i limiti sopra.

## Verificato sul NAS (2026-12-09)
- DSM 7.2.1, kernel 4.4.302+, Python 3.8.15 in `/usr/bin/python3`: lo script deve restare compatibile con Python 3.8, solo libreria standard.
- `accept_ra_rt_info_max_plen` non esiste nel kernel: l'approccio B è escluso.
- Strada Thread attuale: `fd9f:2814:e209::/64 via fe80::1c66:4f0e:36c:9fda dev eth0`.
