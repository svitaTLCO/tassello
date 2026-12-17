# Progetto: la porta per l'agente

17 dicembre 2026. Approvato da Sandro il 17 dicembre 2026; le differenze nate costruendo sono in fondo. Da rivedere: l'agente del progetto Z3.
Richiesta d'origine: `z3-linux-porting/docs/superpowers/note/2026-12-16-porta-agente-per-review-tassello.md`.

## Perché

Sandro vuole comandare Tassello a voce da un telefono senza touch (Xperia Z3 Compact, WebKitGTK).
Sul telefono un agente ascolta, decide e parla. Tassello gli offre una **porta**: un oggetto
con poche funzioni, che esegue i comandi del registro `C` senza mouse, senza fuoco e senza finestre.

Si comincia da **Ufficio** (Testo, Calcolo, Impagina, PDF). Media e Grafica dopo.

## Obiettivi

- Ogni comando del registro si esegue con un **esito chiaro**: riuscito, rifiutato, fallito.
- I dialoghi ricevono i valori senza aprirsi. Se manca qualcosa, la porta dice cosa manca.
- Le conferme non si superano mai in silenzio: tornano al telefono, che chiede il tasto fisico.
- Gli annunci tornano all'agente, invece di essere letti due volte.
- Si leggono testo, celle e pagine PDF, per controllare il risultato.
- Si apre e si salva un file senza finestre né download.

## Non obiettivi

- Il lato telefono (voce, WebKitGTK, tasto fisico): lo fa l'agente Z3.
- Media e Grafica: dopo Ufficio, con lo stesso contratto.
- Comandi nuovi per le funzioni che oggi richiedono il puntatore (trascinare, disegnare a mano).
- La modifica dei PDF.

## Cose da evitare

- Una porta raggiungibile da altre pagine o da altri script: niente `postMessage`, niente oggetto in `window`.
- Codice eseguito dall'esterno: la porta accetta solo id del registro e valori semplici.
- Il testo del documento trattato come istruzione. La porta lo restituisce sempre dentro un campo `dati`;
  il contratto avverte l'agente.
- Una conferma superata senza che Sandro l'abbia vista.
- Peso: Ufficio resta sotto 1,85 MB (oggi 1,38 MB). La porta deve stare sotto 12 KB.

## Chiusura

Chi ospita la pagina definisce `window.tasselloOspite` prima che parta lo script.
Alla fine dell'avvio Tassello controlla: se è una funzione, la **toglie da `window`** e la chiama
**una volta** con la porta. Nel browser normale non esiste e non succede nulla.

- La CSP non cambia. Nessuna rete, nessuno script esterno.
- La porta è congelata (`Object.freeze`): chi la riceve non può cambiarla.
- Un'estensione del browser potrebbe definire la funzione, ma può già leggere e cambiare la pagina:
  la porta non aggiunge un rischio nuovo.

## Il contratto

Tutte le funzioni restituiscono una `Promise`. I nomi restano in italiano.

| Funzione | Cosa fa |
|---|---|
| `comandi()` | comandi disponibili adesso: `{id, nome, categoria, tasti, stato?, parametri?}` |
| `esegui(id, valori, {conferme})` | esegue un comando e restituisce l'esito |
| `stato()` | app, titolo, modifiche non salvate, posizione, selezione |
| `leggi(cosa)` | testo, celle o pagina PDF, sempre dentro `dati` |
| `seleziona(dove)` | sposta cursore o selezione |
| `apri(blob, nome)` | apre un file come «Apri file» |
| `salva()` | esegue «Salva» e restituisce `{nome, blob}` invece di scaricare |
| `gruppo(nome, passi)` | più comandi in fila; si ferma al primo che non riesce |
| `annullaGruppo()` | riporta tutto a prima dell'ultimo gruppo |
| `ascolta(fn)` | riceve gli annunci che arrivano fuori da `esegui` |

### L'esito

```js
{ esito: 'riuscito' | 'rifiutato' | 'fallito' | 'servono-valori' | 'serve-conferma',
  motivo: 'testo per Sandro',   // quando non è riuscito
  detti: ['annunci', '...'],    // quello che lo screen reader avrebbe sentito
  file: [{nome, blob}],         // i file che il comando avrebbe scaricato
  campi: [...],                 // con servono-valori
  conferma: 'testo'             // con serve-conferma
}
```

- **rifiutato**: il comando non esiste, non vale in questa app, è spento (lettura, modulo, `cmdOff`),
  o non si comanda dalla porta (vedi sotto). Nulla è cambiato.
- **fallito**: il comando è partito ed è finito in errore. Il motivo è il messaggio d'errore.
- **servono-valori**: il comando ha aperto un dialogo e mancano valori. Il dialogo è annullato,
  nulla è cambiato. `campi` dice cosa serve: `{id, etichetta, tipo, valore, scelte?, min?, max?}`.
  Si richiama `esegui` con i valori.
- **serve-conferma**: il comando chiede una conferma. È annullato, nulla è cambiato.
  Il telefono legge `conferma` a Sandro, aspetta il tasto, poi richiama `esegui` con
  `{conferme: ['testo']}`. Passano solo le conferme con **quel testo esatto**: una seconda
  conferma diversa torna di nuovo al telefono.

### Dialoghi

`modal(titolo, corpo, campi, ...)` controlla se un comando della porta è in corso.
Se sì, non apre la finestra:

1. ogni campo prende il valore passato, o quello già proposto dal dialogo se l'ospite lo omette
   e il campo non è obbligatorio (un campo è obbligatorio se il suo valore proposto è vuoto);
2. se manca un valore obbligatorio: `servono-valori`;
3. i valori passano dagli stessi controlli della finestra (limiti numerici e `opts.validate`):
   un errore dà `fallito` con il messaggio del controllo;
4. i valori di troppo, che non sono campi, danno `rifiutato`: proteggono dagli errori di nome.

Parametri dichiarati in anticipo: solo per le eccezioni, nel registro `C` (`extra.porta`).
Per gli altri, `esegui(id)` senza valori fa da domanda: risponde `servono-valori` con l'elenco.

**Dialoghi senza campi** che non sono conferme (circa 20 in Ufficio: scelte con bottoni,
anteprime, riquadri propri): la porta risponde `rifiutato`, motivo «dialogo non comandabile
dalla porta», e il titolo. Si rendono comandabili uno per uno in seguito, se servono.

### Comandi che la porta non esegue

Restano in `comandi()` con `stato: 'no'` e il motivo:

- menu a comparsa (`menu:1`) e menu contestuali: servono solo a scegliere altri comandi, che si
  eseguono direttamente;
- taglia, copia, incolla (`native:1`): il browser li permette solo da un gesto della persona;
- ricerca comandi, scorciatoie, aree (F6): sono interfaccia, non lavoro;
- «Apri file» e «Importa CSV»: si usa `apri`;
- «Stampa»: apre la finestra del browser; il telefono non la usa.

### Annunci

Con la porta attiva, `toast` e `announce` non scrivono più nella regione letta dallo screen reader:
il telefono ha già la sua voce. Il riquadro visibile del `toast` resta.

- Durante `esegui` gli annunci finiscono in `detti`. Dopo la fine del comando la porta aspetta
  ancora 450 ms (alcuni annunci di Calcolo partono dopo 400 ms).
- Gli annunci fuori da `esegui` (fine di un caricamento, salvataggio bozza) vanno a `ascolta(fn)`.

### File

- `download(contenuto, nome, tipo)` durante un comando della porta non scarica: il file finisce in `file`.
- `salva()` è `esegui('save')` (in PDF, la copia del PDF) e restituisce il primo file.
- `apri(blob, nome)` crea un `File` e chiama `openFile`. Torna quando il documento è aperto,
  con `riuscito` o `fallito` e gli annunci dell'apertura.

### Stato

```js
{ app: 'testo'|'calcolo'|'impagina'|'pdf', titolo, modificato: bool,
  posizione: { ... }   // testo: paragrafo n di m e titolo in cui si trova
                       // calcolo: foglio e cella
                       // impagina: pagina e cornice scelta
                       // pdf: pagina n di m
  selezione: 'testo o intervallo, accorciato a 200 caratteri, dentro dati' }
```

### Leggere

`leggi(cosa)` restituisce `{esito, dati}`:

- `'testo'`: i paragrafi di Testo, `[{tipo: 'p'|'h1'..|'li'|'tabella', testo}]`;
- `'celle'` o `{celle: 'A1:C10'}`: valori mostrati e formule, al più 2.000 celle;
- `{pdf: n}`: la pagina n del PDF da `pdfRead`: `{ordine: 'tag'|'dedotto', scansione, illeggibile,
  blocchi: [{tipo, testo}]}`. L'agente può dire se l'ordine è dedotto e se la pagina è una scansione;
- `'impagina'`: le cornici della pagina corrente con tipo e testo.

### Selezionare

`seleziona(dove)`:

- Testo: `{paragrafo: n}`, `{cerca: 'parole', volta: 1}`, `'inizio'`, `'fine'`, `'tutto'`.
  La selezione si salva come quella del cursore (`wordSelectionSave`): i comandi la ritrovano anche
  senza fuoco nell'editor.
- Calcolo: `'B3'` o `'A1:C4'`, eventualmente `{foglio: 'Nome'}`.
- PDF: `{pagina: n}`.
- Impagina: `{pagina: n}`, `{cornice: n}`.

### Gruppi

`gruppo(nome, [[id, valori], ...])` salva prima una copia completa del lavoro (`snapshot()` più
la pubblicazione di Impagina) e poi esegue i passi in fila. Si ferma al primo esito diverso da
`riuscito` e lo restituisce, con l'indice del passo. Le conferme e i valori mancanti fermano il
gruppo come un singolo comando: il telefono chiede e rilancia il gruppo.

`annullaGruppo()` ricarica la copia (`loadProject`). Vale solo per l'ultimo gruppo. Si usa la copia
completa, e non le singole cronologie, perché queste hanno un limite e un gruppo lungo lo supera.
Effetto collaterale: le cronologie di annullamento delle app ripartono da quel punto.

## Approcci per le tre app

| Approccio | Pro | Contro |
|---|---|---|
| **A. Solo in Ufficio ora**, in un file proprio (`ufficio/src/15-porta.js`) | semplice; si impara sul caso più grande | Media e Grafica dovranno copiarlo |
| **B. Sorgente unico** in `comune/porta.js`, incluso dai tre `build.py`, più un adattatore per app | una sola copia del codice | le tre app differiscono già in `toast`, `modal` e contatori degli annunci; si generalizza prima di sapere cosa serve |
| C. Copia identica nelle tre app subito | — | tre copie da tenere allineate, senza bisogno attuale |

**Proposta: A.** La porta si scrive in Ufficio, divisa in una parte generale (chiusura, esito, dialoghi,
annunci, file) e una parte per app (stato, leggi, seleziona). Quando arriva Media si sposta la parte
generale in un sorgente unico (B), con le differenze già note.

## Prove

In `ufficio/prove/porta.mjs`, in Chrome vero con `chrome.mjs`, lanciate da `./prove.sh`:

- senza `tasselloOspite` non c'è nessuna porta e nulla cambia; con una funzione, la funzione sparisce
  da `window` e viene chiamata una volta; un valore che non è una funzione si ignora;
- ogni comando del registro, in ogni app, dà uno dei cinque esiti, senza errori in console;
- un dialogo con campi riceve i valori; senza valori dà `servono-valori`; con un valore fuori limite
  dà `fallito`; con un valore di troppo dà `rifiutato`;
- una conferma dà `serve-conferma` e nulla cambia; con il testo giusto passa;
- gli annunci tornano in `detti` e la regione dello screen reader resta vuota;
- `salva` restituisce un DOCX, un XLSX e la copia del PDF; nessun download parte;
- `apri` apre un DOCX, un XLSX e un PDF; `leggi({pdf: 1})` dà l'ordine e la scansione;
- un gruppo di tre comandi si annulla in un colpo;
- il testo letto da un documento non viene mai eseguito.

## Lasciato a chi costruisce

- I nomi interni delle funzioni e dove agganciare `modal`, `download`, `toast` e `announce`.
- Il formato preciso di `posizione` per ogni app, purché semplice.
- Quali dialoghi senza campi rendere comandabili per primi, se costano poco.

## Differenze nate costruendo

Il contratto valido è `ufficio/porta-agente.md`. Rispetto a quanto sopra:

- **`scrivi(testo)` in più.** Senza, a voce non si poteva dettare: scrive testo semplice al posto della selezione in
  Testo, o nella cella attiva in Calcolo.
- **Valori dei dialoghi:** `esegui(id)` senza valori fa da domanda; `esegui(id, {})` accetta i valori proposti; un
  campo obbligatorio (proposto vuoto e non detto facoltativo) va sempre dato.
- **Stato:** al posto di `modificato` c'è `bozza`, lo stato del salvataggio automatico: Tassello non tiene un segno
  di «modifiche non salvate in un file».
- **Attesa degli annunci:** 80 ms dopo ogni comando; i 450 ms di Calcolo solo dopo `scrivi`. Gli annunci più tardi
  vanno a `ascolta`. Aspettare 450 ms dopo ogni comando rendeva lenti i gruppi.
- **Impagina:** `stato` sì, `leggi` e `seleziona` non ancora.
- **`apri(blob, nome, valori)`:** i valori servono ai dialoghi dell'apertura (password di un PDF).
- **Peso:** la porta è 15 KB con i commenti, non 12. Ufficio di prova: 1,82 MB, sotto il limite di 1,85.
- Una finestra aperta da un comando già finito non si apre e lo si dice con `ascolta`.
