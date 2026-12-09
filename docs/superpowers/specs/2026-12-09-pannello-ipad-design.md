# Pannello iPad per i termostati — design

Data: 2026-12-09 · Plugin: homebridge-termostato (v0.2.0 → 0.3.0)

## Perché

In casa c'è un iPad 10" fisso al muro, sempre acceso, usato come pannello di HomeKit tramite l'app Casa. Casa gestisce solo la temperatura e la modalità, ma **non permette di vedere né di modificare le fasce orarie**. Oggi si modificano solo dalla pagina del plugin dentro Homebridge, che dal pannello a muro è scomoda.

L'obiettivo è una pagina web dedicata ai termostati, bella da vedere, in stile Apple, con:
- il comando manuale tramite ghiera circolare;
- il tasto AUTO per tornare al programma salvato;
- la modifica delle fasce orarie direttamente dall'iPad.

Luci e altri accessori restano nell'app Casa: la pagina copre solo i termostati.

## Obiettivi

- Vedere con un'occhiata lo stato di tutte le zone, da 1 a 6 al massimo: temperatura, obiettivo, modalità, convettore acceso o spento.
- Regolare una zona con la ghiera, cambiare modalità (AUTO / Manuale / Spento) e attivare il Boost.
- Annullare una modifica temporanea e tornare al programma (AUTO).
- Modificare le fasce orarie di ogni zona, per giorno, con la funzione "copia su altri giorni".
- Attivare e disattivare la Vacanza.
- Vedere subito ogni cambiamento, compresi quelli fatti da Casa o dal programma, senza ricaricare la pagina.

## Non obiettivi

- Controllare luci o altri accessori HomeKit.
- Raggiungere la pagina da fuori casa (internet).
- Abbinare dispositivi o fare la configurazione tecnica: resta nella pagina del plugin in Homebridge.
- Gestire utenti e password.

## Anti-obiettivi (sarebbe un fallimento anche se "funziona")

- **Disordine visivo:** gli elementi devono essere allineati con precisione. L'utente è un grafico e se ne accorge.
- **Zone nascoste:** sul pannello nessuna zona deve richiedere uno scorrimento per essere vista.
- **Programma della settimana modificato per sbaglio** da chi passa davanti al pannello.
- **Effetti pesanti** che rallentano l'iPad o fanno ritardare il tocco.
- **Pagina disallineata da HomeKit:** quello che mostra la pagina deve sempre coincidere con quello che mostra Casa.

## Vincoli

- Il dispositivo è un iPad 10" in orizzontale (1180×820 pt), con Safari aperto come app a tutto schermo ("Aggiungi alla schermata Home").
- Il plugin gira su Node ≥ 20 su NAS Synology. Il repository è **pubblico**: niente IP, porte personali o credenziali nei file.
- Nessuna dipendenza npm nuova, a meno che non serva davvero. La pagina è un unico file HTML, con CSS e JS inclusi, senza framework.
- L'API esistente su 127.0.0.1:18787 (abbina, prova relè, ricarica) **resta solo locale** e non cambia.

## Approcci considerati

| | Approccio | Pro | Contro |
|---|---|---|---|
| **A ✔** | La pagina la serve il plugin stesso, su una porta raggiungibile dalla rete di casa | Una sola cosa da installare e aggiornare. Aggiornamenti immediati. Usa la stessa logica di HomeKit | La pagina è aperta a chi è sul Wi‑Fi di casa, senza password |
| B | Pagina separata su Web Station del NAS, che chiede i dati al plugin | Indipendente dal plugin | Due cose da mantenere. Permessi tra le due da configurare |
| C | Dentro l'interfaccia di Homebridge | Esiste già | Richiede login a Homebridge e la sessione scade: inadatto a un pannello a muro |

**Scelta dell'utente: A.**

## Cosa ha deciso l'utente

### Stile

- **Di giorno lo stile C, "Colore di stato":** fondo `#f2f2f7`, tessere bianche. La tessera della zona che sta scaldando è arancione pieno (sfumatura `#ff9f0a → #ff6a00`) con testi bianchi.
- **Di notte lo stile A, "Notte":** fondo nero, tessere `#1c1c1e`. La tessera della zona che sta scaldando è una "brace" arancione scuro (sfumatura `#3a2000 → #1a0d00`, bordo interno arancione al 30%).
- Il cambio tra i due segue l'aspetto dell'iPad (`prefers-color-scheme`). L'utente imposta l'aspetto "Automatico" su iPadOS.
- Tipografia di sistema Apple (`-apple-system`). Comandi a segmenti e interruttori in stile iOS.
- Riferimenti: `pannello-bozze/stile-v2.html`.

### Effetto fiamma

- Compare **solo** sulla tessera di una zona il cui relè è effettivamente acceso.
- Lo stile è "Lingue": 5 forme ovali sfocate (`blur 14px`) che salgono dal basso e svaniscono. Posizione, larghezza (28–55%), altezza (45–75%), intensità (0,55–1), durata (2,8–5,5 s), salita e deriva laterale sono **casuali e cambiano a ogni ciclo**. I colori sono diversi di giorno e di notte.
- Riferimenti: `pannello-bozze/fiamma-v2.html`.

### Schermata principale

- **Griglia adattiva senza scorrimento:** con 1–2 zone le tessere sono grandi e affiancate, con 3 stanno in fila, con 4–6 formano una griglia 3×2.
- Ogni tessera mostra: nome, stato ("● Riscalda · 20,4°" / "Fermo · 19,1°" / "Spento · 17,6°"), un anello circolare con la temperatura obiettivo, l'etichetta della fonte (AUTO / MANUALE / MODIFICATA / ANTIGELO / BOOST / VACANZA) e i tasti rapidi della modalità.
- **Intestazione:** a sinistra l'ora grande, poi le informazioni sul prossimo cambio; **a destra l'interruttore Vacanza** (scelta mia, approvata).
- Toccando una tessera si apre il dettaglio della zona.

### Dettaglio zona

Riferimento: `pannello-bozze/dettaglio-v7.html`.

- È una scheda grande sopra il pannello sfocato. In alto ci sono nome e stato, a destra la ✕.
- **A sinistra c'è la ghiera grande:** arco di 270°, scala da 5 a 30 °C, passi di 0,5 °C, pomello trascinabile. Un puntino nero sull'arco indica la temperatura attuale della stanza.
- **A destra ci sono, in ordine:**
  - il comando a segmenti AUTO / Manuale / Spento;
  - lo spazio riservato all'avviso di modifica;
  - un riquadro grigio unico che contiene l'interruttore Boost e la barra della giornata, con la linea dell'ora attuale e il "prossimo cambio".
- **Allineamento richiesto esplicitamente:**
  - il bordo superiore del comando a segmenti è allineato alla **cima dell'anello** della ghiera;
  - il bordo inferiore del riquadro grigio è allineato alla **linea di base delle scritte "5°" e "30°"**.
  - Va regolato sulla misura reale dell'iPad e verificato.
- **Comportamento della ghiera:**
  - in AUTO, girarla crea una **modifica temporanea fino alla prossima fascia**, come fa già il plugin (`impostaTarget`). Compare l'avviso "Modifica: 22° fino alle 17:30" con il tasto "Torna al programma";
  - in Manuale imposta la temperatura manuale;
  - in Spento la ghiera è disattivata e mostra "Spento / ANTIGELO 7°".
- **AUTO** (dal comando a segmenti o da "Torna al programma") riporta la zona al programma e annulla la modifica (`impostaModo("auto")`, che azzera `override`).
- **Boost:** interruttore, con i valori reali dalla configurazione della zona (oggi 23° per 60 minuti).
- **Pressione prolungata** (circa 0,7 s) sulla barra della giornata: apre l'editor delle fasce. Con un tocco normale non succede niente.

### Editor delle fasce

Riferimento: `pannello-bozze/fasce.html`.

- È una scheda a tutto schermo con "Annulla" a sinistra, il titolo "Fasce orarie · <zona>" al centro e "Salva" a destra.
- **A sinistra la settimana:** 7 barre (lun → dom) colorate per temperatura, dal grigio (≤ 17°) all'arancione intenso (≥ 22°), con la scala oraria 0–24. Si tocca un giorno per selezionarlo.
- **A destra le fasce del giorno scelto:** per ognuna un pallino colorato, l'orario con −/+ a passi di 15 minuti, la temperatura con −/+ a passi di 0,5°, e il tasto rosso per eliminarla.
- "+ Aggiungi fascia" e "Copia su…": si toccano i giorni di destinazione, che si contornano di verde, poi si conferma.
- Fino al "Salva" non cambia niente. Il salvataggio scrive nella **stessa configurazione di Homebridge** usata dalla pagina del plugin, poi la ricarica, così le due restano allineate (scelta mia, approvata).

## Cosa resta al costruttore

- **Server del pannello:** è un secondo server HTTP nel plugin, separato dall'API locale, su una porta nuova configurabile (`portaPannello`, predefinita 18788) in ascolto su tutte le interfacce.
  - Accetta solo richieste da indirizzi di rete privata o locale (10/8, 172.16/12, 192.168/16, 127/8, fc00::/7, fe80::/10, ::1). A tutto il resto risponde 403.
  - Espone solo ciò che serve al pannello: la pagina, lo stato, i comandi di zona e vacanza, la lettura e il salvataggio delle fasce. Abbinamento e prova relè **non** vanno esposti.
- **Aggiornamenti in tempo reale:** server-sent events (`EventSource`) che inviano lo stato a ogni cambiamento e a ogni ciclo, con un ripiego a interrogazioni periodiche se la connessione cade. La pagina si riconnette da sola dopo un riavvio di Homebridge.
- **Stessa logica di HomeKit:** i comandi del pannello devono passare dagli stessi metodi usati da HomeKit (`impostaTarget`, `impostaModo`, `impostaBoost`, vacanza, `salva`) e aggiornare subito le caratteristiche HomeKit, così Casa resta allineata.
- **Scrittura delle fasce:** leggi `config.json`, sostituisci solo il `programma` della zona, scrivi in modo sicuro (file temporaneo e poi rinomina), poi chiama `ricarica()`. Valida orari e temperature con `normalizza` prima di scrivere.
- **Effetti e consumi:** le animazioni usano solo `transform` e `opacity`. Non devono girare quando la pagina non è visibile.
- **Adattamento all'iPad:** comportamento come app a tutto schermo (meta `apple-mobile-web-app-capable`, viewport senza zoom, nessuna selezione del testo, nessun rimbalzo dello scorrimento). Icona per la schermata Home.
- **Stato di connessione:** se il plugin non risponde, mostra un'indicazione discreta, per esempio "Connessione persa, riprovo…" con un leggero velo sulle tessere, invece di valori vecchi spacciati per attuali.
- **README:** come aprire il pannello sull'iPad e aggiungerlo alla schermata Home, come impostare l'aspetto Automatico e come usare l'Accesso guidato.
- Versione del plugin: 0.3.0.
- Se sul NAS è attivo il firewall di DSM, la porta del pannello va aperta per la rete di casa: il README deve indicarlo (operazione dell'utente).
- Nelle bozze compare "Esterno 6°": il plugin non ha un dato esterno, quindi **non va mostrato** (scelta mia).
