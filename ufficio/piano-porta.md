# Piano: la porta per l'agente

> Per chi esegue: superpowers:executing-plans. Passi con caselle `- [ ]`.

**Obiettivo:** la porta descritta in `ufficio/progetto-porta.md` (approvato da Sandro il 17 dicembre 2026), in Ufficio.
**Architettura:** un sorgente nuovo `ufficio/src/15-porta.js`, prima di `12-start.js` in `ORDER`. Ganci piccoli in
`runCommand`, `handleAction`, `modal`, `confirmAction`, `toast`, `announce`, `download`. `start()` chiama `portaApri()` alla fine.
**Prove:** `ufficio/prove/porta.mjs`, Chrome vero con `chrome.mjs`; l'ospite si installa con
`Page.addScriptToEvaluateOnNewDocument` prima del caricamento e mette la porta in `window.__porta` (solo nelle prove).
`prove.sh` la lancia.

## Vincoli

- Ufficio sotto 1,85 MB; la porta sotto 12 KB.
- CSP invariata; niente `postMessage`; la porta non resta in `window`.
- Commenti in italiano; codice fitto come il resto dei sorgenti.
- Senza `tasselloOspite` nessun comportamento cambia (le prove esistenti restano verdi).

## Da tenere d'occhio in revisione

1. Una conferma dentro un dialogo con campi: la conferma deve fermare il comando anche dopo i valori.
2. `sayLong` apre una finestra senza campi: con la porta diventa un annuncio, non un rifiuto.
3. Un comando che apre un dialogo e non lo attende (finestra lasciata aperta): l'esito non deve restare appeso.
4. Due `esegui` contemporanei: il secondo aspetta il primo (coda).
5. Il testo del documento nei `detti`: resta testo, mai interpretato.

---

### Compito 1: chiusura ed esito di `runCommand`

**File:** crea `src/15-porta.js`; modifica `build.py` (ORDER), `05-commands.js` (`runCommand`), `09-actions.js`
(`handleAction`), `12-start.js`; crea `prove/porta.mjs`; modifica `prove.sh`.

**Interfacce prodotte:** `runCommand(id)` → `{esito:'riuscito'|'rifiutato'|'fallito', motivo?}` (i chiamanti di oggi
ignorano il valore). `handleAction` restituisce `false` se ha preso un errore o il comando non vale. Variabile
`porta` (null o lo stato della chiamata in corso: `{detti, file, valori, conferme, ferma}`). `portaApri()`.

- [ ] Prove: «senza ospite nessuna porta»; «l'ospite sparisce da window ed è chiamato una volta»; «un ospite che non è
  funzione si ignora»; «esegui di un id inesistente è rifiutato»; «esegui di un comando di un'altra app è rifiutato»;
  «zoomUp riuscito»; «un comando che lancia un errore è fallito».
- [ ] Vederle fallire, scrivere il codice, vederle passare, `./prove.sh`, commit.

### Compito 2: dialoghi e conferme

**File:** `03-ui.js` (`modal`), `03c-zip.js` (`confirmAction`), `15-porta.js`.

**Interfacce:** `portaModal(title,body,fields,opts)` → `{v}` (valori o `null`) quando la porta è in corso;
`modal` la usa al posto della finestra. `portaConferma(msg)` → bool.

- [ ] Prove: «insertTable senza valori dà servono-valori con i campi e non cambia il testo»; «insertTable con righe e
  colonne inserisce la tabella»; «un numero fuori limite è fallito con il messaggio»; «un valore che non è un campo è
  rifiutato»; «una conferma dà serve-conferma e nulla cambia»; «con la conferma giusta passa, con un'altra no»;
  «un dialogo con soli bottoni è rifiutato»; «sayLong torna nei detti».
- [ ] Rosso, verde, `./prove.sh`, commit.

### Compito 3: annunci e file

**File:** `03-ui.js` (`toast`, `announce`), `02b-base.js` (`download`), `15-porta.js`.

- [ ] Prove: «gli annunci tornano in detti e la regione dello screen reader resta vuota»; «gli annunci fuori da esegui
  arrivano ad ascolta»; «salva in Testo dà un DOCX e nessun link di scaricamento»; «salva in Calcolo dà un XLSX».
- [ ] Rosso, verde, commit.

### Compito 4: stato, leggi, seleziona

**File:** `15-porta.js`.

- [ ] Prove: «stato in Testo dice app, titolo, paragrafo»; «stato in Calcolo dice foglio e cella»; «leggi testo dà i
  paragrafi in dati»; «leggi celle A1:B2 dà valori e formule»; «seleziona B3 sposta la cella»; «seleziona cerca e poi
  bold mette in grassetto proprio quella parola, senza fuoco nell'editor»; «leggi pdf 1 dà ordine, scansione, blocchi».
- [ ] Rosso, verde, commit.

### Compito 5: apri e gruppi

**File:** `15-porta.js`.

- [ ] Prove: «apri un PDF passa a PDF e salva ne restituisce la copia»; «apri un DOCX costruito da salva lo riapre»;
  «un gruppo di tre comandi si annulla in un colpo»; «un gruppo si ferma al primo passo non riuscito e dice quale».
- [ ] Rosso, verde, commit.

### Compito 6: comandi() e il registro intero

- [ ] Prove: «comandi() elenca solo quelli dell'app, con stato no per menu, nativi, palette, open, print»;
  «ogni comando del registro, in ogni app, dà uno dei cinque esiti senza errori in console».
- [ ] Scrivere `ufficio/porta-agente.md` (contratto per l'agente Z3), controllare il peso, `./prove.sh` tutto, commit.
