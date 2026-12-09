# Riconnessione automatica — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Il termostato ritrova da solo strada Thread e dispositivi Matter dopo riavvii di Homebridge, NAS, rete o HomePod.

**Architecture:** Uno script Python (root, ogni 5 minuti da DSM) legge le Router Advertisement IPv6 e imposta la strada `fd…/64` verso il border router Thread. Nel plugin, una piccola logica pura (`lib/riconnessione.js`) decide quando ritentare; `lib/matter.js` la usa per ritentare i collegamenti falliti, forzare la riconnessione dei nodi bloccati e riagganciare il client del relè dopo `structureChanged`.

**Tech Stack:** Python 3.8 (solo libreria standard, socket raw ICMPv6), Node.js ≥20 ESM, `@project-chip/matter.js` 0.18.1, `node:test`, `unittest`.

**Spec:** `docs/superpowers/specs/2026-12-09-riconnessione-automatica-design.md`

## Global Constraints

- Python compatibile 3.8: niente `match`, niente `X | Y` nei tipi, solo libreria standard.
- Nessun comando di rimozione o reset dei dispositivi Matter.
- Mai togliere una strada funzionante se in un giro non arrivano annunci.
- Log: una riga solo quando la strada cambia o quando un nodo viene ritentato/forzato; niente righe a ogni giro.
- Interfaccia di rete: `eth0` (default, sovrascrivibile da argomento).
- Commenti e messaggi in italiano, come nel resto del progetto.

## Review Focus

- Due border router annunciano lo stesso prefisso: la strada non deve saltare dall'uno all'altro a ogni giro → si tiene quella attuale se il suo router è tra gli annunciati (test in Task 1).
- Annuncio con lifetime 0 (router che si ritira): va ignorato, non impostato (test in Task 1).
- Pacchetto malformato o troncato: va scartato senza eccezioni (test in Task 1).
- Nodo che si scollega e ricollega più volte: i gestori di eventi non devono duplicarsi (verifica in Task 3 tramite flag `voce.agganciato`).
- Homebridge che si ferma durante un'attesa di ritentativo: i timer non devono tenere vivo il processo (`unref()`, Task 3).

---

### Task 1: Script `rotta-thread.py`

**Files:**
- Create: `scripts/rotta-thread.py`
- Test: `test/test_rotta_thread.py`

**Interfaces:**
- Produces:
  - `leggi_annuncio(dati: bytes) -> list` — dato il payload ICMPv6 di una Router Advertisement (tipo 134, header ICMPv6 incluso), restituisce `[(prefisso: str, lunghezza: int)]` dalle opzioni Route Information (tipo 24) con lunghezza 64, prefisso in `fc00::/7` e lifetime > 0. Prefisso nel formato `ipaddress.IPv6Network(...).with_prefixlen`, es. `"fd9f:2814:e209::/64"`. Pacchetto non valido → `[]`.
  - `scegli(routers: list, attuale) -> str` — `routers`: indirizzi `fe80::` che hanno annunciato quel prefisso; `attuale`: router della strada attuale o `None`. Restituisce `attuale` se è in `routers`, altrimenti `sorted(routers)[0]`.
  - CLI: `python3 rotta-thread.py [scheda] [--prova]`. Invia una Router Solicitation a `ff02::2` sulla scheda, ascolta 10 s, per ogni prefisso trovato legge la strada attuale (`ip -6 route show <prefisso>`) e, se il router scelto è diverso, esegue `ip -6 route replace <prefisso> via <router> dev <scheda>` e stampa `Strada Thread: <prefisso> via <router>`. Con `--prova` stampa senza eseguire. Nessun annuncio → nessuna azione, uscita 0.

- [ ] **Step 1: Write the failing tests** in `test/test_rotta_thread.py` (carica lo script con `importlib.util.spec_from_file_location`, perché il nome contiene un trattino). Helper `ra(*opzioni)` che costruisce `bytes([134,0,0,0, 64,0, 0,0x1e]) + bytes(8) + b"".join(opzioni)`; helper `rio(prefisso, lung=64, vita=1800)` che costruisce opzione tipo 24, lunghezza 2 (16 byte per /64), `lung`, flag 0, lifetime 4 byte, primi 8 byte del prefisso.

```python
def test_rio_valida(self):
    self.assertEqual(m.leggi_annuncio(ra(rio("fd9f:2814:e209::"))), [("fd9f:2814:e209::/64", 64)])
def test_ignora_lifetime_zero(self):
    self.assertEqual(m.leggi_annuncio(ra(rio("fd9f:2814:e209::", vita=0))), [])
def test_ignora_non_ula_e_non_64(self):
    self.assertEqual(m.leggi_annuncio(ra(rio("2001:db8::"), rio("fd00::", lung=48))), [])
def test_salta_altre_opzioni(self):
    sllao = bytes([1, 1]) + bytes(6)
    self.assertEqual(m.leggi_annuncio(ra(sllao, rio("fd9f:2814:e209::"))), [("fd9f:2814:e209::/64", 64)])
def test_pacchetto_troncato(self):
    self.assertEqual(m.leggi_annuncio(ra(rio("fd9f:2814:e209::"))[:20]), [])
    self.assertEqual(m.leggi_annuncio(ra(bytes([24, 0]))), [])   # lunghezza opzione 0
    self.assertEqual(m.leggi_annuncio(bytes([135]) + bytes(20)), [])  # non è una RA
def test_scegli_tiene_attuale(self):
    self.assertEqual(m.scegli(["fe80::b", "fe80::a"], "fe80::b"), "fe80::b")
    self.assertEqual(m.scegli(["fe80::b", "fe80::a"], "fe80::c"), "fe80::a")
    self.assertEqual(m.scegli(["fe80::b"], None), "fe80::b")
```

- [ ] **Step 2: Run tests to verify they fail**
Run: `python3 -m unittest test/test_rotta_thread.py -v`
Expected: FAIL (file `scripts/rotta-thread.py` mancante)

- [ ] **Step 3: Implement** `leggi_annuncio`, `scegli` e il `main` in `scripts/rotta-thread.py`. Socket: `socket.socket(AF_INET6, SOCK_RAW, IPPROTO_ICMPV6)`, `setsockopt(SOL_SOCKET, SO_BINDTODEVICE, scheda)`, Router Solicitation = `bytes([133,0,0,0,0,0,0,0])` inviata a `("ff02::2", 0, 0, socket.if_nametoindex(scheda))` con hop limit 255 (`IPV6_MULTICAST_HOPS`). Il kernel calcola il checksum ICMPv6. Ricevi con `recvfrom` fino a scadenza dei 10 s; il mittente (`addr[0]`, togliere l'eventuale `%scheda`) è il router. Strada attuale: parsare `via (\S+)` dall'output di `ip -6 route show <prefisso>`. Codice dentro `if __name__ == "__main__":`.

- [ ] **Step 4: Run tests to verify they pass**
Run: `python3 -m unittest test/test_rotta_thread.py -v`
Expected: 6 test OK

- [ ] **Step 5: Commit**
```bash
git add scripts/rotta-thread.py test/test_rotta_thread.py
git commit -m "Script che scopre da solo la strada verso la rete Thread"
```

### Task 2: Lanciatore, installazione, README

**Files:**
- Modify: `scripts/rotta-thread.sh`, `scripts/installa.sh:57-61`, `README.md:27`, `package.json` (`scripts.test`)

**Interfaces:**
- Consumes: CLI di `rotta-thread.py` (Task 1).

- [ ] **Step 1:** `rotta-thread.sh`: mantiene `PREFISSO`/`HOMEPOD` come ripiego. Logica: se esiste la variabile `ATTESA` (default 0) fa `sleep $ATTESA`; se `python3` esiste esegue `python3 "$(dirname "$0")/rotta-thread.py" eth0`; se il comando fallisce o Python manca **e** non esiste già una strada per `$PREFISSO` (`ip -6 route show "$PREFISSO" | grep -q via`), esegue il `replace` coi valori fissi. Il vecchio `sleep 30` diventa `ATTESA=30` solo nell'attività di avvio.
- [ ] **Step 2:** `installa.sh` passo 6: sostituire `sh -c "$(grep -v '^sleep' ...)"` con `sh "$QUI/scripts/rotta-thread.sh"`. Messaggio finale: due attività DSM (utente root) — "Avvio": `ATTESA=30 sh <percorso>/rotta-thread.sh`; "Programmata, ogni 5 minuti": `sh <percorso>/rotta-thread.sh`.
- [ ] **Step 3:** README punto 4 aggiornato con le due attività. `package.json`: `"test": "node --test test/*.test.js && python3 -m unittest test/test_rotta_thread.py"`.
- [ ] **Step 4:** Run `sh -n scripts/rotta-thread.sh scripts/installa.sh && npm test` → nessun errore di sintassi, tutti i test OK.
- [ ] **Step 5: Commit** `git commit -am "Strada Thread aggiornata ogni 5 minuti, valori fissi come ripiego"`

### Task 3: Ritentativi e riaggancio in `lib/matter.js`

**Files:**
- Create: `lib/riconnessione.js`
- Modify: `lib/matter.js:52-55` (avvio), `lib/matter.js:70-123` (`collega`), `lib/matter.js:153-155` (`chiudi`)
- Test: `test/riconnessione.test.js`

**Interfaces:**
- Produces (`lib/riconnessione.js`):
  - `export const ATTESE_MS = [60_000, 120_000, 300_000, 600_000]`
  - `export const BLOCCATO_MS = 10 * 60_000`
  - `export function attesaTentativo(n: number) -> number` — `n` = tentativi già falliti (0-based); oltre la fine dell'elenco restituisce l'ultimo valore.
  - `export function daForzare(scollegatoDa: number|null, ora: number) -> boolean` — `true` se `scollegatoDa` non è null e `ora - scollegatoDa >= BLOCCATO_MS`.

- [ ] **Step 1: Write the failing test** `test/riconnessione.test.js`
```js
test("attese crescenti, poi ogni 10 minuti", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 9].map(attesaTentativo), [60_000, 120_000, 300_000, 600_000, 600_000, 600_000]);
});
test("forza dopo 10 minuti scollegato", () => {
    assert.equal(daForzare(null, 1e9), false);
    assert.equal(daForzare(1e9, 1e9 + 599_999), false);
    assert.equal(daForzare(1e9, 1e9 + 600_000), true);
});
```
- [ ] **Step 2:** Run `node --test test/riconnessione.test.js` → FAIL (modulo mancante)
- [ ] **Step 3:** Implement `lib/riconnessione.js`.
- [ ] **Step 4:** Run `node --test test/riconnessione.test.js` → PASS
- [ ] **Step 5: Modifiche a `lib/matter.js`:**
  - Estrarre la lettura degli endpoint (oggi dentro `collega`, righe 97-119) in `async #leggiEndpoint(id, voce, node)`; deve riassegnare sempre `voce.clientRele` (anche se `haRele` era già `true`).
  - In `collega`: i gestori `stateChanged`/`attributeChanged` e un nuovo gestore `structureChanged` (→ `this.#leggiEndpoint(...)` con `.catch` che logga `warn`) si registrano solo se `!voce.agganciato`, poi `voce.agganciato = true`. In `stateChanged`: se lo stato diventa `collegato` → `voce.scollegatoDa = null`, altrimenti, se null, `voce.scollegatoDa = Date.now()`.
  - Nuovo metodo `#ritenta(id, n = 0)`: chiama `collega(id)`; su errore logga `Matter: nodo ${id} non collegato (${e.message}), nuovo tentativo tra ${min} min` e pianifica sé stesso con `n + 1` dopo `attesaTentativo(n)` (timer con `unref()`, salvati in `this.timer` set per `chiudi`). In `avvia` sostituisce l'attuale `collega(...).catch(...)`.
  - In `avvia`, dopo il ciclo: `this.sorveglianza = setInterval(..., 60_000).unref()` che per ogni voce con `daForzare(voce.scollegatoDa, Date.now())` logga `Matter: nodo ${id} scollegato da 10 minuti, forzo la riconnessione`, chiama `voce.node.triggerReconnect()` e rimette `voce.scollegatoDa = Date.now()` (così riprova ogni 10 minuti, non ogni minuto).
  - `chiudi`: `clearInterval(this.sorveglianza)` e cancella i timer dei ritentativi prima di `controller.close()`.
- [ ] **Step 6:** Run `npm test` → tutti i test OK; `node -e "import('./lib/matter.js')"` → nessun errore di sintassi.
- [ ] **Step 7: Commit** `git commit -am "Matter: ritenta i nodi non raggiungibili e riaggancia il relè dopo la riconnessione"`

### Task 4: Pacchetto, installazione e verifica sul NAS

Accesso SSH al NAS con chiave (dati nelle note locali, non nel repository). I comandi `sudo` li lancia l'utente.

- [ ] **Step 1:** `package.json` versione `0.2.0`; `npm pack` → `homebridge-termostato-0.2.0.tgz`; rimuovere il vecchio `.tgz`.
- [ ] **Step 2:** Copia sul NAS: `ssh … 'rm -rf /volume1/Download/homebridge-termostato'` poi `scp -P 72 -r` della cartella (senza `node_modules`, `.git`) in `/volume1/Download/`.
- [ ] **Step 3 (utente):** `sudo python3 /volume1/Download/homebridge-termostato/scripts/rotta-thread.py eth0 --prova` → deve stampare `fd9f:2814:e209::/64 via fe80::…` (stesso prefisso dell'attuale). Se non stampa nulla, fermarsi e indagare prima di installare.
- [ ] **Step 4 (utente):** `cd /volume1/Download/homebridge-termostato && sudo sh scripts/installa.sh`; poi in DSM creare/aggiornare le due attività col comando stampato.
- [ ] **Step 5:** Verifica via SSH dopo il riavvio: nel log di Homebridge le righe `Matter: nodo … pronto` per tutti i nodi; `ip -6 route | grep fd9f` presente.
- [ ] **Step 6: Commit e push** `git commit -am "Versione 0.2.0" && git push`
