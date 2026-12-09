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

## Sviluppo

`npm test` esegue i test della logica (fasce orarie, isteresi, tempi minimi, sicurezza sensore, ritentativi) e dello script della strada Thread.
