# Pannello iPad Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una pagina web servita dal plugin, per l'iPad a muro, che mostra e comanda le zone (ghiera, AUTO/Manuale/Spento, Boost, Vacanza) e modifica le fasce orarie.

**Architecture:** Un secondo server HTTP nel plugin (`lib/pannello.js`), aperto solo alla rete di casa, serve i file statici di `pannello/` e un'API JSON con aggiornamenti in tempo reale (server-sent events). I comandi passano da metodi della piattaforma condivisi con HomeKit, con la logica pura in moduli testabili (`lib/comandi.js`, `lib/programmi.js`, `lib/rete.js`). La pagina è HTML/CSS/JS senza framework; la sua logica pura sta in `pannello/logica.js`, testata con node:test.

**Tech Stack:** Node ≥ 20 (`node:http`, `node:test`), ES modules, HTML/CSS/SVG, `EventSource`.

**Spec:** `docs/superpowers/specs/2026-12-09-pannello-ipad-design.md` (bozze approvate in `docs/superpowers/specs/pannello-bozze/`).

## Global Constraints

- Nessuna nuova dipendenza npm.
- Repository pubblico: nessun IP, porta personale, utente o credenziale nei file.
- L'API esistente `lib/api.js` su 127.0.0.1 resta invariata (abbina, prova relè, ricarica non vanno esposti al pannello).
- Porta del pannello: config `portaPannello`, predefinita **18788**, in ascolto su tutte le interfacce.
- Accesso consentito solo da: 10/8, 172.16/12, 192.168/16, 127/8, ::1, fc00::/7, fe80::/10 (anche come `::ffff:a.b.c.d`). Altri → 403.
- Stile giorno = "Colore di stato" (fondo `#f2f2f7`, tessera calda `#ff9f0a → #ff6a00`); notte = "Notte" (fondo `#000`, tessere `#1c1c1e`, tessera calda `#3a2000 → #1a0d00` + bordo interno `rgba(255,159,10,.3)`); scelta con `prefers-color-scheme`.
- Fiamme solo sulla tessera con relè acceso: 5 forme, blur 14px, larghezza 28–55%, altezza 45–75%, intensità 0,55–1, durata 2,8–5,5 s, deriva ±15%, casuali a ogni ciclo; ferme quando la pagina non è visibile.
- Ghiera: arco 270°, 5–30 °C (o limiti della zona), passi 0,5. Bordo alto dei segmenti = cima dell'anello; bordo basso del riquadro grigio = linea di base di "5°"/"30°", su 1180×820.
- Pressione prolungata 700 ms sulla barra di oggi apre l'editor delle fasce.
- Editor: orari a passi di 15 min, temperature a passi di 0,5; nulla cambia fino a "Salva".
- Niente "Esterno 6°": nessun dato esterno.
- Versione plugin 0.3.0. Testi della pagina in italiano.

## Review Focus

1. Richiesta da un indirizzo pubblico o IPv4 mappato in IPv6 (`::ffff:8.8.8.8`) → 403; `::ffff:192.168.1.5` → consentito.
2. Comando con valori non validi (temp non numerica, modo sconosciuto, zona inesistente, JSON rotto) → 400/404 senza modificare nulla né far cadere Homebridge.
3. Salvataggio fasce mentre `config.json` contiene altre piattaforme e plugin → solo il `programma` di quella zona cambia, il resto del file resta identico nei contenuti.
4. Homebridge riavviato con la pagina aperta → la pagina mostra "Connessione persa, riprovo…" e si riaggancia da sola.
5. Comando arrivato da Casa (HomeKit) → la pagina si aggiorna entro un secondo, senza ricaricare.

---

### Task 1: Filtro rete di casa

**Files:**
- Create: `lib/rete.js`
- Test: `test/rete.test.js`

**Interfaces:**
- Produces: `indirizzoLocale(ip: string): boolean`

- [ ] **Step 1: Write the failing test** `test/rete.test.js`

```js
test("consente solo la rete di casa", () => {
    for (const ip of ["192.168.1.5", "10.0.0.2", "172.16.4.1", "172.31.255.255", "127.0.0.1", "::1",
        "::ffff:192.168.1.5", "fd09:a3db:f757::10", "fe80::1c66:4f0e:36c:9fda"]) assert.equal(indirizzoLocale(ip), true, ip);
    for (const ip of ["8.8.8.8", "172.32.0.1", "::ffff:8.8.8.8", "2a01:4f8::1", "", undefined, "boh"]) assert.equal(indirizzoLocale(ip), false, String(ip));
});
```

- [ ] **Step 2:** `node --test test/rete.test.js` → FAIL (modulo mancante)
- [ ] **Step 3:** Implementa `indirizzoLocale` (togli prefisso `::ffff:`, usa `net.isIPv4/isIPv6`, confronto per prefissi).
- [ ] **Step 4:** `node --test test/rete.test.js` → PASS
- [ ] **Step 5:** Commit `Pannello: filtro rete di casa`

### Task 2: Comandi e stato zona condivisi con HomeKit

**Files:**
- Create: `lib/comandi.js`
- Modify: `lib/platform.js` (handler `onSet` di modo/temperatura/boost/vacanza, `stato()`, eventi Matter)
- Test: `test/comandi.test.js`

**Interfaces:**
- Produces:
  - `applicaComando(zona: Zona, cmd: {modo?, temp?, boost?}, ora: number): string[]` — applica nell'ordine modo → temp → boost; ritorna frasi per il log; lancia `Error` con `codice = 400` se `cmd` è vuoto, ha chiavi sconosciute, `modo` non in MODO, `temp` non finita, `boost` non booleano. Se lancia, la zona non è modificata (valida tutto prima di applicare).
  - `statoZona(z: {zona, conf, releAcceso}, ora: number, vacanza: boolean)` → `{ id, nome, modo, temperatura, obiettivo, fonte, rele, richiesta, motivo, prossimo: {temp, alle ISO}|null, manuale, override: {temp, fino ISO}|null, boost: {attivo, fino ISO|null, temp, minuti}, limiti: {min, max}, antigelo, programma, sensore, releId }`
  - Piattaforma: `comandaZona(id, cmd)` (zona inesistente → Error `codice = 404`), `impostaVacanza(attiva: boolean)`, `suCambio(fn): () => void` (iscrizione; la funzione restituita disiscrive), `notifica()` (chiama gli iscritti con `this.stato()`, errori degli iscritti ignorati). `stato()` diventa `{ vacanza, zone: statoZona[], matter, dispositivi }` (compatibile con la pagina Homebridge: aggiunge campi, non ne toglie).

- [ ] **Step 1: Write the failing tests** `test/comandi.test.js` (usa `new Zona({ id:"s", nome:"S" }, {})`)
  - `"temp in AUTO crea una modifica fino al prossimo cambio"`: dopo `applicaComando(z,{temp:22},ora)` → `z.override.temp === 22`, `z.target(ora).fonte === "modifica"`.
  - `"modo auto annulla la modifica"`: dopo temp 22 poi `{modo:"auto"}` → `z.override === null`, fonte `"programma"`.
  - `"modo manuale con temp imposta la manuale"`: `{modo:"manuale", temp:19.3}` → `z.modo==="manuale"`, `z.manuale===19.5`.
  - `"boost"`: `{boost:true}` → `z.boostAttivo(ora)`; `{boost:false}` → falso.
  - `"comandi non validi non toccano la zona"`: per `{}`, `{modo:"turbo"}`, `{temp:"x"}`, `{boost:"si"}`, `{colore:1}`, `{modo:"manuale", temp:"x"}` → `assert.throws(..., e => e.codice === 400)` e `z.statoDaSalvare()` identico a prima.
  - `"statoZona espone boost, limiti, programma e modifica"`: con override attivo → `s.override.temp===22`, `typeof s.override.fino === "string"`, `s.limiti` `{min:5,max:30}`, `s.boost.minuti===60`, `s.boost.temp===23`, `s.programma.lun.length>0`, `s.antigelo===7`.
- [ ] **Step 2:** `node --test test/comandi.test.js` → FAIL
- [ ] **Step 3:** Implementa `lib/comandi.js`. In `platform.js`: aggiungi `comandaZona`, `impostaVacanza`, `suCambio`, `notifica`; gli `onSet` HomeKit chiamano `comandaZona`/`impostaVacanza` (stesso log di oggi); `comandaZona` dopo il comando: `salva(z)`, aggiorna `TargetHeatingCoolingState` e `On` del boost, `ciclo()`; `impostaVacanza` aggiorna anche lo switch HomeKit. `ciclo()` e gli eventi Matter `temperatura`/`rele` chiamano `notifica()` alla fine. `stato()` usa `statoZona`.
- [ ] **Step 4:** `npm test` → tutto PASS
- [ ] **Step 5:** Commit `Pannello: comandi di zona condivisi con HomeKit`

### Task 3: Salvataggio delle fasce in config.json

**Files:**
- Create: `lib/programmi.js`
- Modify: `lib/platform.js` (`salvaProgramma`)
- Test: `test/programmi.test.js`

**Interfaces:**
- Produces:
  - `sostituisciProgramma(cfg: object, piattaforma: string, idZona: string, programma: object, limiti?: {min,max}): object` — nuovo oggetto (non muta `cfg`); la zona si trova per `id` o, se manca, per `slug(nome)` (sposta `slug` da platform.js a `lib/programmi.js` ed esportalo); programma passato da `normalizza`; zona o piattaforma assenti → Error `codice = 404`; programma non oggetto → Error `codice = 400`.
  - `scriviConfig(percorso: string, cfg: object): void` — scrive `JSON.stringify(cfg, null, 4)` in `percorso + ".tmp"` poi `renameSync`.
  - Piattaforma: `salvaProgramma(id, programma)` → legge `configPath()`, `sostituisciProgramma(..., PLATFORM_NAME, ...)`, `scriviConfig`, `ricarica()`, `notifica()`.
- [ ] **Step 1: Write the failing tests**
  - `"cambia solo il programma della zona"`: cfg con `bridge`, altra piattaforma `{platform:"Altro", x:1}` e `TermostatoMatter` con zone `soggiorno` e `camera` → solo `soggiorno.programma` cambia (`assert.deepEqual` sul resto), `cfg` originale invariato.
  - `"trova la zona per nome se manca l'id"`: zona `{nome:"Sala Grande"}` trovata con id `"sala-grande"`.
  - `"normalizza il programma"`: `{lun:[{ora:"7:00",temp:20.3},{ora:"99:00",temp:20}]}` → `lun` = `[{ora:"07:00",temp:20.5}]`.
  - `"errori"`: zona sconosciuta → `codice 404`; `programma: null` → `codice 400`.
  - `"scrittura sicura"`: in una cartella `mkdtempSync(join(tmpdir(), ...))`, `scriviConfig` → file rileggibile uguale, nessun `.tmp` rimasto.
- [ ] **Step 2:** `node --test test/programmi.test.js` → FAIL
- [ ] **Step 3:** Implementa; aggiungi `salvaProgramma` alla piattaforma.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit `Pannello: salvataggio fasce in config.json`

### Task 4: Server del pannello

**Files:**
- Create: `lib/pannello.js`, `pannello/index.html` (segnaposto `<!DOCTYPE html><title>Termostati</title>`)
- Modify: `lib/platform.js` (avvio/chiusura), `config.schema.json` (`portaPannello`, intero, default 18788, titolo "Porta del pannello iPad"), `package.json` (`files` + `"pannello"`)
- Test: `test/pannello.test.js`

**Interfaces:**
- Consumes: `indirizzoLocale` (Task 1); piattaforma `stato`, `comandaZona`, `impostaVacanza`, `salvaProgramma`, `suCambio`, `log`.
- Produces: `avviaPannello(piattaforma, porta: number, { host = "::", cartella = <repo>/pannello } = {}): http.Server`. Rotte:
  - `GET /` → `index.html`; `GET /<file>` solo per nomi in elenco fisso: `index.html`, `logica.js`, `icona.png` (tipi `text/html; charset=utf-8`, `text/javascript; charset=utf-8`, `image/png`), `Cache-Control: no-cache`.
  - `GET /api/stato` → `stato()`.
  - `GET /api/eventi` → SSE (`text/event-stream`), invia subito `data: <stato>\n\n`, poi a ogni `suCambio`; commento `: ping\n\n` ogni 25 s; disiscrive alla chiusura.
  - `POST /api/zona/:id` body cmd → `comandaZona`, risponde `stato()`.
  - `POST /api/vacanza` `{attiva}` (booleano, altrimenti 400) → risponde `stato()`.
  - `POST /api/zona/:id/programma` `{programma}` → `salvaProgramma`, risponde `stato()`.
  - Corpo > 100 kB o JSON rotto → 400. Errori con `codice` → quel codice, altri → 500. Ogni risposta JSON di errore: `{ errore: messaggio }`. Indirizzo non locale → 403 prima di tutto. Altro → 404.
  - Errore di ascolto (porta occupata) → `log.error` e nessun crash.
- [ ] **Step 1: Write the failing tests** con una piattaforma finta (oggetto con i metodi sopra che registrano le chiamate) e `avviaPannello(finta, 0, { host: "127.0.0.1" })`, porta da `server.address().port`:
  - `"serve la pagina"`: `GET /` → 200, `content-type` html.
  - `"file non in elenco"`: `GET /../package.json` e `GET /lib/api.js` → 404.
  - `"stato"`: `GET /api/stato` → JSON della finta.
  - `"comando zona"`: `POST /api/zona/soggiorno {"temp":21}` → finta riceve `("soggiorno",{temp:21})`, 200.
  - `"errori"`: JSON rotto → 400; finta che lancia `codice 404` → 404; `vacanza {"attiva":"si"}` → 400.
  - `"programma"`: `POST /api/zona/camera/programma` → finta riceve id e programma.
  - `"eventi"`: apri `/api/eventi` con `fetch`, leggi il primo blocco `data:`; chiama `finta.emetti()` → arriva un secondo blocco; chiudi → la finta non ha più iscritti.
- [ ] **Step 2:** `node --test test/pannello.test.js` → FAIL
- [ ] **Step 3:** Implementa; in `platform.avvia()` dopo `avviaApi`: `this.pannello = avviaPannello(this, this.config.portaPannello ?? 18788)` e log `Pannello iPad sulla porta N`; in `chiudi()` `this.pannello?.close()` e `closeAllConnections()`.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit `Pannello: server per la rete di casa`

### Task 5: Logica della pagina

**Files:**
- Create: `pannello/logica.js` (ES module usato dalla pagina e dai test)
- Test: `test/logica-pannello.test.js`

**Interfaces:**
- Produces:
  - `colonne(n: number): number` → 1→1, 2→2, 3→3, 4–6→3 (righe = `Math.ceil(n/colonne)`).
  - `coloreTemp(t: number): string` → `"#c7c7cc"` se t ≤ 17, altrimenti `hsl(h 100% l%)` con k = (t−16)/6 limitato 0..1, h = 48−24k, l = 55−5k (arrotonda h e l all'intero).
  - `pezziGiorno(programma, giorno: "lun".."dom"): {da: minuti, a: minuti, temp}[]` — copre 0–1440 senza buchi; il primo pezzo usa l'ultima fascia del giorno precedente (lun ← dom).
  - `etichettaFonte(fonte: string): string` → programma "AUTO", modifica "MODIFICATA", manuale "MANUALE", antigelo "ANTIGELO", boost "BOOST", vacanza "VACANZA".
  - `gradi(t): string` → `20.5` → `"20,5°"`, `21` → `"21°"`, `null` → `"—"`.
  - `oraBreve(iso): string` → `"17:30"` (ora locale).
  - `angolo(t, min, max): number` e `daAngolo(rel: gradi 0..270, min, max): number` (arrotonda a 0,5; fuori arco: oltre 270+45 → min, tra 270 e 315 → max).
  - `giornoDi(data: Date): "lun".."dom"`.
- [ ] **Step 1: Write the failing tests** con gli esempi esatti sopra, più `pezziGiorno` sul programma predefinito: `lun` → primo pezzo `{da:0, a:390, temp:17}` (da dom 23:00 → 17), ultimo `{da:1350, a:1440, temp:17}`, somma delle durate = 1440.
- [ ] **Step 2:** `node --test test/logica-pannello.test.js` → FAIL
- [ ] **Step 3:** Implementa.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit `Pannello: logica della pagina`

### Task 6: Pagina — schermata principale e strumento di prova

**Files:**
- Modify: `pannello/index.html`
- Create: `scripts/pannello-prova.js` (avvia `avviaPannello` su 127.0.0.1:18788 con una piattaforma simulata: 3 zone, una che scalda, stati che cambiano ogni 10 s, comandi e programmi applicati in memoria; `node scripts/pannello-prova.js [numeroZone]`)

**Interfaces:**
- Consumes: API del Task 4, `pannello/logica.js` (Task 5) via `<script type="module">`.

- [ ] **Step 1:** Scrivi lo strumento di prova; `node scripts/pannello-prova.js` e `curl -s localhost:18788/api/stato` → JSON con 3 zone.
- [ ] **Step 2:** Pagina: meta iPad (`viewport` con `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style` `black-translucent`, `theme-color` chiaro/scuro, `apple-touch-icon` → `icona.png`), `-webkit-user-select:none`, `overscroll-behavior:none`; temi giorno/notte con variabili CSS come da Global Constraints e `pannello-bozze/stile-v2.html`; intestazione (ora grande aggiornata ogni 15 s, "Prossimo cambio HH:MM" della prima zona con cambio, interruttore Vacanza a destra); griglia con `colonne(n)`, tessere come la bozza (nome, stato "● Riscalda · 20,4°" / "Fermo · 19,1°" / "Spento · 17,6°", anello obiettivo, etichetta fonte, tasti rapidi AUTO/Manuale/Boost); fiamme come `pannello-bozze/fiamma-v2.html` solo se `rele === true`, sospese con `document.hidden`; `EventSource("/api/eventi")` + velo "Connessione persa, riprovo…" su `error` e ripresa su `open`; tocco sulla tessera → apre il dettaglio (Task 7).
- [ ] **Step 3:** Verifica nel browser a 1180×820 con lo strumento di prova, con 1, 2, 3 e 6 zone (`node scripts/pannello-prova.js 6`): nessuno scorrimento, fiamme solo sulla zona accesa, tema scuro con l'emulazione `prefers-color-scheme: dark`; ferma lo strumento → compare il velo; riavvialo → si riaggancia da solo.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit `Pannello: schermata principale`

### Task 7: Pagina — dettaglio zona

**Files:**
- Modify: `pannello/index.html`

- [ ] **Step 1:** Dettaglio come `pannello-bozze/dettaglio-v7.html`: scheda sopra il pannello sfocato, ✕ e tocco sul velo chiudono; ghiera SVG (`viewBox` dalla cima dell'anello alla linea di base di 5°/30°, `overflow: visible`, puntatore convertito con `getScreenCTM().inverse()`), limiti da `zona.limiti`, puntino temperatura attuale; al rilascio del dito (non durante il trascinamento) invia `POST /api/zona/:id {temp}`; durante il trascinamento gli aggiornamenti in arrivo non spostano la ghiera. Segmenti AUTO/Manuale/Spento → `{modo}`; avviso "Modifica: 22° fino alle 17:30" + "Torna al programma" (`{modo:"auto"}`) visibile se `fonte === "modifica"`, nello spazio riservato; Boost → `{boost}` con testo da `zona.boost`; barra di oggi da `pezziGiorno` + linea dell'ora + "prossimo HH:MM → T"; pressione 700 ms sulla barra → editor (Task 8). In Spento ghiera disattivata con "Spento" e "ANTIGELO 7°" (da `zona.antigelo`). Errore di un comando → messaggio breve in basso che sparisce dopo 4 s, valori riportati allo stato del server.
- [ ] **Step 2:** Verifica a 1180×820 nel browser con lo strumento di prova misurando via JS: `|cimaAnello − bordoAltoSegmenti| ≤ 1 px` e `|lineaBase5° − bordoBassoRiquadro| ≤ 1 px` (cimaAnello = trasformazione di y del bordo esterno dell'arco; lineaBase = y del testo "5°"), sia in tema chiaro sia scuro, con avviso visibile e nascosto. Trascina la ghiera, cambia modo, Boost: lo strumento di prova riceve i comandi e la pagina si aggiorna.
- [ ] **Step 3:** `npm test` → PASS
- [ ] **Step 4:** Commit `Pannello: dettaglio zona`

### Task 8: Pagina — editor delle fasce

**Files:**
- Modify: `pannello/index.html`

- [ ] **Step 1:** Editor come `pannello-bozze/fasce.html`: copia di lavoro di `zona.programma`; settimana lun→dom con `pezziGiorno` e `coloreTemp`; lista del giorno con −/+ orario (15 min, 00:00–23:45 circolare) e temperatura (0,5, entro `zona.limiti`), eliminazione, "+ Aggiungi fascia" (un'ora dopo l'ultima, max 23:45, 20°), "Copia su…" con selezione verde e conferma; due fasce allo stesso orario → l'ultima modificata si sposta di 15 min in avanti; "Annulla" chiude senza inviare; "Salva" → `POST /api/zona/:id/programma {programma}` con `{ora:"HH:MM", temp}`, chiude e mostra "Fasce salvate"; errore → resta aperto con il messaggio. Gli aggiornamenti in arrivo non toccano la copia di lavoro.
- [ ] **Step 2:** Verifica nel browser con lo strumento di prova: modifica martedì, copia su mer–ven, salva → `curl -s localhost:18788/api/stato` mostra il nuovo programma; Annulla non cambia nulla.
- [ ] **Step 3:** `npm test` → PASS
- [ ] **Step 4:** Commit `Pannello: editor delle fasce`

### Task 9: Icona, istruzioni, versione, pacchetto

**Files:**
- Create: `pannello/icona.png` (180×180, generata con uno script Python senza librerie esterne in `scripts/`, non pubblicato nel pacchetto: fondo con sfumatura arancione `#ff9f0a → #ff6a00` e cerchio bianco a 270° come la ghiera — sufficiente una forma semplice)
- Modify: `README.md` (sezione "Pannello iPad": indirizzo `http://<indirizzo del NAS>:18788`, Safari → Condividi → Aggiungi alla schermata Home, Impostazioni → Schermo e luminosità → Automatico, Accesso guidato facoltativo, firewall DSM: consentire la porta per la rete locale), `package.json` → `0.3.0`
- [ ] **Step 1:** Genera l'icona; `file pannello/icona.png` → `PNG image data, 180 x 180`.
- [ ] **Step 2:** README e versione.
- [ ] **Step 3:** `npm test` → PASS; `npm pack` → `homebridge-termostato-0.3.0.tgz`; `tar tzf` contiene `package/pannello/index.html`, `package/pannello/logica.js`, `package/pannello/icona.png`, `package/lib/pannello.js`, e nessun `__pycache__` né `.superpowers`.
- [ ] **Step 4:** Commit `Pannello iPad: versione 0.3.0`
- [ ] **Step 5:** Installazione sul NAS: copia il .tgz come per la 0.2.0, prepara il comando di installazione per l'utente (che lo esegue con sudo), poi verifica nel log `Loaded homebridge-termostato v0.3.0` e `Pannello iPad sulla porta 18788`, e `curl` da Mac a `/api/stato` attraverso la rete di casa.
