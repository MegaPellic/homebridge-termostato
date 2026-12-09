# homebridge-termostato

Termostato multizona per HomeKit con fasce orarie settimanali.
Legge i sensori e comanda i relè via Matter, aggiungendosi come secondo gestore: i dispositivi restano in Casa.

Impianto attuale: Salotto e Studio, sensori IKEA TIMMERFLOTTE (Thread) e relè Sonoff MINI-D sui termoconvettori.

## In Casa, per ogni zona

- Termostato: Spento (antigelo) / Caldo (temperatura fissa) / Auto (segue il programma)
- In Auto, cambiare temperatura vale fino alla fascia successiva
- Interruttore Boost (temperatura alta per un'ora)
- Interruttore generale Vacanza

## Sicurezza

- Nessun comando per rimuovere o resettare i dispositivi
- Senza letture dal sensore per 60 minuti, la zona non scalda
- Tempi minimi di accensione e spegnimento per i convettori
- Allo stop di Homebridge i convettori vengono spenti

## Installazione sul Synology

1. Copia la cartella `homebridge-termostato` in `/volume1/Download/`
2. In SSH: `cd /volume1/Download/homebridge-termostato && sudo sh scripts/installa.sh`
3. Nell'interfaccia di Homebridge compare il bridge "Termostato": aggiungilo in Casa col suo codice QR
4. Strada Thread: DSM → Pannello di controllo → Utilità di pianificazione, utente "root", due attività con i comandi stampati alla fine dell'installazione:
   - Attività attivata, evento "Avvio"
   - Attività programmata, ogni 5 minuti (ritrova la strada se l'HomePod si riavvia o cambia)
5. Le cartelle in `Download` (installazione e programma di prova) si possono cancellare

Programma, abbinamenti e parametri: Homebridge → Plugin → Termostato Matter → Impostazioni.

## Pannello iPad

Una pagina per l'iPad a muro: stato di tutte le zone, ghiera per la temperatura, AUTO / Manuale / Spento, Boost, Vacanza e modifica delle fasce orarie.

1. Sull'iPad apri Safari all'indirizzo `http://<indirizzo del NAS>:18788` (porta modificabile in Impostazioni → "Porta del pannello iPad")
2. Condividi → "Aggiungi alla schermata Home": si apre a tutto schermo, come un'app
3. Impostazioni → Schermo e luminosità → Aspetto "Automatico": il pannello è chiaro di giorno e scuro di sera
4. Facoltativo: Impostazioni → Accessibilità → Accesso guidato, per tenere il pannello sempre aperto

Uso:
- tocca una zona per aprire la ghiera; in AUTO la modifica vale fino alla fascia successiva ("Torna al programma" la annulla)
- nel dettaglio, **tieni premuta la barra di oggi** per modificare le fasce della settimana; nulla cambia fino a "Salva"

Il pannello risponde solo ai dispositivi della rete di casa, senza password: chiunque sia sul Wi‑Fi di casa può usarlo.
Se il firewall di DSM è attivo, consenti la porta 18788 (TCP) per la rete locale: Pannello di controllo → Sicurezza → Firewall.

## Sviluppo

`npm test` esegue i test della logica (fasce orarie, isteresi, tempi minimi, sicurezza sensore, ritentativi, comandi e pannello) e dello script della strada Thread.

`node scripts/pannello-prova.js [zone]` avvia il pannello con zone simulate su `http://localhost:18788`, senza Homebridge né dispositivi.
`python3 strumenti/crea-icona.py` rigenera l'icona del pannello.
