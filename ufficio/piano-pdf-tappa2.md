# PDF, tappa 2 (lettore): piano di realizzazione

Stato: **da approvare**. 17 dicembre 2026.

> **Per chi esegue con agenti:** usare superpowers:subagent-driven-development oppure superpowers:executing-plans, un compito alla volta. I passi usano le caselle `- [ ]`.

**Obiettivo:** aprire un PDF in Tassello Ufficio, leggerlo, cercarci dentro, copiarne il testo e stamparlo, anche solo da tastiera e con uno screen reader.

**Architettura:** una quarta app, **PDF**, accanto a Testo, Calcolo e Impagina. Il motore riceve poche aggiunte. `14g-pdf-text.js` ricava dal documento testo, ordine di lettura, segnalibri e link, senza toccare l'interfaccia. `14h-pdf-view.js` mostra le pagine e registra i comandi.

**Tecnologie:** JavaScript del browser, Python 3.8+ per la build, node 22 e Chrome per le prove. Nessuna dipendenza.

**Progetto:** [progetto-pdf.md](progetto-pdf.md). Punto di partenza del motore: [esito-pdf-tappa1.md](esito-pdf-tappa1.md).

## Che cosa avrà chi lo usa

- Apre un PDF da «Apri file» o trascinandolo, da qualunque app. Testo, Calcolo e Impagina restano come li aveva lasciati.
- Scorre le pagine, ingrandisce dal 25% al 400%, adatta alla larghezza o alla pagina, ruota la vista.
- Cerca, seleziona e copia il testo.
- Usa segnalibri, miniature e link interni. Un link esterno mostra l'indirizzo intero e chiede conferma.
- Vede che cosa il motore non è riuscito a disegnare bene, pagina per pagina.
- Stampa e scarica una copia del file originale.
- Riaprendo Tassello ritrova il PDF alla pagina dov'era.

Non si modifica nulla: moduli, annotazioni e salvataggio delle modifiche sono la tappa 3. I campi dei moduli si vedono e si leggono, ma non si compilano.

## Vincoli generali

- La CSP di `01-head.html` non cambia: niente worker da blob, WebAssembly o `eval`.
- Nessun codice, azione o file allegato contenuto nel PDF viene eseguito o aperto. Link ammessi: `http:`, `https:`, `mailto:` e pagine dello stesso documento.
- Tutte le prove girano in locale con `./prove.sh`. Niente prove su GitHub.
- Nel motore la velocità viene prima della leggibilità. Nell'interfaccia vale lo stile dei file vicini.
- Codice nostro: non si copia e non si traduce codice di altri lettori.
- Nomi di primo livello con prefisso `pdf`, `Pdf` o `PDF_`, perché la build si ferma sui doppioni. Testi e commenti in italiano.
- Nel repository non entrano PDF di altri né dati personali.
- Si lavora sul ramo `pdf-lettore`. `docs/` non si tocca: la pubblicazione è una decisione a parte.
- **Tetti di questa tappa:** 10 kB in più nel motore, 22 kB per `14g`, 40 kB per `14h` con comandi, stile e markup. Ufficio intero: 1,72 MB.

## Regole nate dal riesame della tappa 1

1. Ogni compito finisce con una prova in **Chrome vero**, dentro Ufficio costruito, non solo in node.
2. Ogni compito ha almeno una prova con un **file ostile** e una con **più pagine e due documenti aperti uno dopo l'altro**.
3. Ogni prova nuova si vede fallire prima di scrivere il codice.
4. Le prove che proteggono una difesa si controllano anche togliendo la difesa: devono fallire.
5. **Revisione indipendente a metà** (dopo il compito 5) e **alla fine**: usabilità, prestazioni, sicurezza, accessibilità. Si correggono tutti i rilievi, anche i minori, prima di proseguire.
6. Il peso si misura alla fine di ogni compito e si scrive nel commit.

## Attenzione a

Casi che il progetto sottintende e che è facile dimenticare. Ognuno ha la sua prova nel compito indicato.

1. **Si apre un secondo PDF mentre il primo si sta ancora disegnando:** resta solo il secondo, senza pagine, testo o avvisi del primo (compito 1).
2. **Documento di 2.000 pagine:** si apre subito e la memoria non cresce scorrendo (compito 3).
3. **Scansione senza testo, o testo che non si può leggere:** lo si dice, e non si annuncia una pagina vuota (compito 4).
4. **Parola spezzata fra due righe o fra due pezzi di testo:** la ricerca la trova lo stesso (compito 6).
5. **Password sbagliata o finestra chiusa con Esc:** si può riprovare o rinunciare, e il lavoro di prima resta al suo posto (compito 8).

## File

| File | Compito |
|---|---|
| `src/14-pdf-core.js`, `14d-pdf-render.js` | aggiunte al motore: testo senza tela, riquadri, priorità, chiusura |
| `src/14g-pdf-text.js` (nuovo) | testo, ordine di lettura, struttura, ricerca, segnalibri, link, proprietà |
| `src/14h-pdf-view.js` (nuovo) | stato `Pv`, pagine a schermo, riquadri laterali, comandi, stampa, bozza |
| `src/01-head.html`, `02-body.html` | stile e markup dell'app PDF |
| `src/04-state.js`, `05-commands.js`, `05b-ribbon.js`, `05d-tasselli.js`, `06b-layout.js`, `06l-drafts.js`, `09-actions.js`, `10-events.js`, `11f-xlsx-read.js`, `02b-base.js` | innesto della quarta app |
| `build.py`, `../prove.sh` | i due file nuovi dopo `14f-pdf-color.js`; il resoconto delle prove saltate |
| `prove/pdf-app.mjs` (nuovo) | apre Ufficio costruito in Chrome ed esegue le prove dell'interfaccia |
| `prove/pdf-testo.mjs`, `prove/pdf-ricerca.mjs`, `prove/pdf-indice.mjs` (nuovi) | prove in node di `14g` |

Nel progetto il file del testo si chiamava `14e`: quel nome ora è delle immagini.

---

## Prima metà

### Compito 1: il filo completo, dal file alla prima pagina in Chrome

**File:** crea `14h-pdf-view.js`, `prove/pdf-app.mjs`; modifica tutti i file della riga «innesto», `01-head.html`, `02-body.html`, `build.py`.

**Produce:**
- `APPS.pdf={pane:'pdfPane',button:'switchPdf',export:'Scarica una copia'}`, `MODE_KEY.pdf='d'`, `APP_NAME.pdf='PDF'`, `isPdf()`. Scorciatoia `Ctrl+Alt+P`, oggi libera.
- `Pv`: lo stato del lettore, con `doc`, `bytes`, `name`, `page`, `zoom`, `turn`, `seq`.
- `async pdfOpenFile(file)`: apre, sostituisce il documento di prima e mostra la prima pagina. `pdfShow()`, `pdfLeave()`, `pdfFocus()`, `pdfTitle()`.
- `prove/pdf-app.mjs`: costruisce Ufficio con `--prova`, avvia Chrome senza finestra, espone `app.open(byte|lista)`, `app.eval(codice)`, `app.key(tasti)`, `app.said()` (ciò che è stato annunciato) e fallisce per ogni errore in console o violazione CSP. Senza Chrome dice «saltata» e `prove.sh` lo riporta nell'ultima riga.

Punti che oggi danno per scontate tre app, da correggere uno per uno: `setMode`, `focusDocument`, `currentTitle`, `workFocus`, `applyTiles`, `layoutMenu`, `regions`, `REGION_NAME`, `openFilePanel`, `handleAction`, `ALL_APPS`, `printStyle`, `openFind`, `changeFontSize`, `wordPaste`, `loadProject`, `newDocument`, `openFile`, `fileSave`, `projectBackup`, `saveTop`, l'ascolto di `docTitle` e il trascinamento. `extName` deve riconoscere `pdf`.

- [ ] **Passo 1: scrivere le prove** in `pdf-app.mjs`:
  - «un PDF aperto da ognuna delle tre app»: `state.mode==='pdf'`, una tela non bianca, titolo = nome del file; tornando indietro `wordHTML`, fogli e pagina di Impagina sono uguali a prima.
  - «PDF trascinato mentre si è in Impagina»: si apre nel lettore e non diventa un'immagine.
  - «secondo PDF durante il disegno del primo»: dopo l'apertura `Pv.doc.pages.length` e i colori della tela sono quelli del secondo.
  - «ogni comando del registro eseguito in PDF, senza e con un documento»: nessun errore e nessuna modifica a testo, fogli e Impagina.
  - «file che non è un PDF, vuoto o senza pagine»: messaggio con il motivo, e il documento di prima resta aperto.
  - ostile: «32 milioni di stringhe in un elenco» da `pdf-sicurezza.mjs`; la scheda risponde e Testo si riapre.
- [ ] **Passo 2:** `node ufficio/prove/pdf-app.mjs`. Atteso: falliscono tutte, perché `APPS.pdf` non esiste.
- [ ] **Passo 3:** scrivere innesto e `pdfOpenFile`. Ogni apertura aumenta `Pv.seq`; ciò che arriva con un numero vecchio si butta, e il disegno in corso si interrompe con `AbortController`.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «Ufficio: app PDF, dal file alla prima pagina».

### Compito 2: ciò che manca al motore

**File:** modifica `14-pdf-core.js`, `14d-pdf-render.js`; prove in `prove/pdf-uso.mjs`.

**Produce:**
- `async pdfPageText(doc,page,{signal})` → `{texts,warnings}`: gli stessi testi di `pdfRender`, senza tela e senza decodificare immagini.
- Ogni testo ha in più `steps` (posizione di ogni carattere lungo la riga, in punti) e `mcid` (numero del contenuto con tag, oppure assente).
- `pdfRender(…,{area:[x,y,w,h]})`: disegna solo quel riquadro della pagina ingrandita, per gli zoom alti.
- `pdfRender` e `pdfPageText` accettano `first:true`: passano davanti a chi è in fila.
- `doc.close()`: interrompe i lavori e libera tele, immagini e contorni. Dopo, ogni chiamata dà l'errore `chiuso`.
- `pdfOpen` distingue `password` (manca) da `password-sbagliata`. `doc.may` → `{print,copy,edit}`.

- [ ] **Passo 1: scrivere le prove:**
  - `pdfPageText` e `pdfRender` danno gli stessi testi su tutti i file di `pdf-strani` e su tre pagine di uno stesso documento; `makeCanvas` non viene mai chiamato.
  - `steps` ha un valore per carattere, crescente; l'ultimo è uguale a `width` entro 0,1 punti, anche con legature, testo verticale e arabo.
  - quattro riquadri affiancati danno gli stessi colori della pagina intera.
  - con cinque disegni in fila, quello con `first` finisce per secondo.
  - dopo `doc.close()` le memorie sono vuote e il disegno in corso finisce con `interrotto`.
  - password mancante, sbagliata, vuota e del proprietario: i codici e `may` giusti.
  - ostile: `pdfPageText` sui 49 casi di `pdf-sicurezza.mjs`, con gli stessi limiti di tempo e memoria.
- [ ] **Passo 2:** `node ufficio/prove/pdf-uso.mjs`. Atteso: falliscono le prove nuove, `pdfPageText is not a function` e simili.
- [ ] **Passo 3:** scrivere le aggiunte, senza rallentare `pdfRender`: sulla raccolta la somma dei tempi resta entro il 3% di prima.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «Motore PDF: testo senza tela, riquadri, priorità, chiusura».

### Compito 3: le pagine a schermo

**File:** modifica `14h-pdf-view.js`, `01-head.html`, `02-body.html`, `05-commands.js`, `05b-ribbon.js`; prove in `pdf-app.mjs`.

**Usa:** `pdfRender` con `area` e `first`, `doc.close()`.

**Produce:** `pdfGoTo(pagina,{top})`, `pdfZoom(valore|'width'|'page')`, `pdfTurn(±90)`, `pdfVisible()`. Comandi `pdNext`, `pdPrev`, `pdFirst`, `pdLast`, `pdGoto`, `pdFitWidth`, `pdFitPage`, `pdTurnRight`, `pdTurnLeft`; `zoomUp`, `zoomDown` e `zoomReset` valgono anche qui.

Regole: ogni pagina ha il suo posto con le misure giuste fin dall'apertura; la tela esiste solo per le pagine visibili e una prima e una dopo. Mentre si cambia zoom resta l'immagine vecchia ingrandita, poi arriva quella nitida. Oltre 16 milioni di punti si disegna a riquadri. In tutto le tele non superano 96 milioni di punti.

- [ ] **Passo 1: scrivere le prove:**
  - documento di 2.000 pagine: prima pagina entro 1 s, e dopo 200 salti al massimo 5 pagine con tela e meno di 96 milioni di punti.
  - zoom al 400% con `devicePixelRatio` 2: nessun avviso `pagina-ridotta` e bordi nitidi al centro della pagina.
  - dopo zoom, rotazione e ridimensionamento della finestra resta in vista lo stesso punto della pagina, entro 4 pixel.
  - pagine di misure e rotazioni diverse nello stesso file.
  - scorrimento rapido: si disegna per prima la pagina su cui ci si ferma.
  - ostile: pagina larga 14.400 punti e pagina di 0,02 punti; nessuna tela oltre 16.384 pixel di lato.
- [ ] **Passo 2:** `node ufficio/prove/pdf-app.mjs`. Atteso: falliscono le prove nuove.
- [ ] **Passo 3:** scrivere la vista.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: pagine, ingrandimento e rotazione».

### Compito 4: testo e ordine di lettura

**File:** crea `14g-pdf-text.js`, `prove/pdf-testo.mjs`; modifica `14h-pdf-view.js`, `build.py`.

**Usa:** `pdfPageText`, `steps`, `mcid`.

**Produce:** `async pdfRead(doc,pagina,{signal})` → `{order:'tag'|'dedotto', scan:boolean, unreadable:boolean, blocks}`. Un blocco è `{kind:'h1'…'h6'|'p'|'li'|'table'|'figure'|'field', text, alt?, lang?, rows?, runs}`; `runs` rimanda ai testi con la loro posizione. `pdfAsText(lettura)` → testo semplice. È anche ciò che userà la porta per l'agente, se sarà approvata.

Ordine con i tag: albero `StructTreeRoot`, con `RoleMap`, `Alt`, `ActualText`, `E` e `Lang`. Senza tag: colonne riconosciute dagli spazi vuoti verticali, righe dalla linea di base, paragrafi da distanza e rientro, titoli dalla dimensione. I contenuti `Artifact`, i testi nascosti doppi e quelli fuori pagina non si leggono.

Strato di testo: elementi HTML veri nell'ordine di lettura, trasparenti e posati sopra la pagina. `scan` vale quando non c'è testo e un'immagine copre almeno metà pagina.

- [ ] **Passo 1: scrivere le prove** in `pdf-testo.mjs` e `pdf-app.mjs`:
  - due colonne, tre colonne con titolo a tutta larghezza, tabella, nota a piè di pagina, testo ruotato, arabo con numeri, giapponese verticale: il testo semplice atteso, scritto per intero nella prova.
  - documento con tag il cui ordine è diverso da quello di disegno: vince quello dei tag, `order==='tag'`.
  - figura con `Alt`, parola con `ActualText`, frase con `Lang`: compaiono nel DOM come testo alternativo, testo e attributo `lang`.
  - scansione, pagina bianca e font senza lettere: `scan`, pagina vuota e `unreadable` restano distinti.
  - in Chrome: selezionando due righe e copiando si ottengono le parole giuste con gli spazi; a tutti gli zoom lo strato resta sopra le lettere, entro 2 pixel.
  - più pagine: la selezione passa da una pagina all'altra.
  - ostile: albero dei tag circolare, profondo 100.000 livelli, con un milione di figli; `mcid` ripetuti.
- [ ] **Passo 2:** `node ufficio/prove/pdf-testo.mjs`. Atteso: fallisce, `pdfRead is not defined`.
- [ ] **Passo 3:** scrivere `14g-pdf-text.js` e lo strato di testo.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: testo, ordine di lettura e selezione».

### Compito 5: tastiera e screen reader

**File:** modifica `14h-pdf-view.js`, `05-commands.js`, `09-actions.js`; prove in `pdf-app.mjs`.

**Usa:** `pdfRead`, `pdfGoTo`, `regions`, `announce`.

**Produce:** `pdDescribe` (`Alt+Maiusc+I`): pagina, totale, ordine dei tag o dedotto, scansione, avvisi. `pdOverview` (`Alt+Maiusc+D`): che cosa c'è nel documento. `pdNextHeading` e `pdPrevHeading`.

Ogni pagina è una regione con nome «Pagina 3 di 12». Il testo di tutte le pagine entra nel DOM a poco a poco, fino a 200 pagine o 2 milioni di caratteri; oltre, la pagina contiene un pulsante «Carica il testo della pagina N». Così chi legge con le frecce non trova un vuoto senza spiegazione. Quando si caricano o si tolgono pagine, il focus e la selezione non si spostano.

- [ ] **Passo 1: scrivere le prove:**
  - giro completo con F6 e Maiusc+F6: barra, riquadro laterale, pagine, barra di stato, senza trappole.
  - PagGiù, PagSu, Home, Fine e «Vai a pagina» annunciano «Pagina N di M» una volta sola.
  - il testo esatto di `pdDescribe` per un documento con tag, uno senza, una scansione e una pagina con avvisi.
  - il focus dentro un link a pagina 1 resta lì mentre si caricano le altre pagine.
  - axe-core, da una copia locale fuori dal repository: nessun difetto A o AA nell'app PDF, in tema chiaro, scuro e contrasto elevato. Se la copia manca, la prova dice «saltata».
  - a 320 pixel di larghezza la barra e i riquadri non costringono a scorrere in orizzontale; la pagina del PDF può.
- [ ] **Passo 2:** `node ufficio/prove/pdf-app.mjs`. Atteso: falliscono le prove nuove.
- [ ] **Passo 3:** scrivere comandi e annunci.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: uso da tastiera e descrizioni».

### Revisione di metà strada

- [ ] Quattro revisori indipendenti, ognuno con il progetto, questo piano e il codice: usabilità, prestazioni, sicurezza, accessibilità.
- [ ] Ogni rilievo, anche minore, ha una prova vista fallire e la correzione.
- [ ] `./prove.sh` verde, peso misurato, resoconto breve all'utente con una copia da provare.

---

## Seconda metà

### Compito 6: ricerca

**File:** modifica `14g-pdf-text.js`, `14h-pdf-view.js`, `06-word.js` (la barra «Trova» vale anche in PDF); crea `prove/pdf-ricerca.mjs`.

**Produce:** `pdfSearcher(doc)` con `find(parole,{case,whole,signal,onPage})`: restituisce `{page,runs,before,after}` in ordine di lettura, e i risultati arrivano mentre cerca. `pdfFindStep(±1)`. In PDF «Sostituisci» non compare.

- [ ] **Passo 1: scrivere le prove:**
  - parola spezzata con il trattino a fine riga, divisa in due pezzi di testo, con legatura «fi», con accenti composti, in arabo.
  - maiuscole, parola intera, caratteri come `.*(` cercati alla lettera.
  - 300 pagine: il primo risultato arriva prima della fine della ricerca; cambiando parola la ricerca vecchia si ferma.
  - annuncio: «3 di 17, pagina 5: …testo intorno…»; nessun risultato; e, se ci sono scansioni, «in 4 pagine non si può cercare».
  - il risultato si vede evidenziato nel punto giusto, anche ruotato e al 400%.
  - ostile: 5 milioni di «a» cercando «aaaa»; interfaccia mai ferma oltre 100 ms.
- [ ] **Passo 2:** `node ufficio/prove/pdf-ricerca.mjs`. Atteso: fallisce, `pdfSearcher is not defined`.
- [ ] **Passo 3:** scrivere la ricerca.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: ricerca».

### Compito 7: segnalibri, miniature e link

**File:** modifica `14g-pdf-text.js`, `14h-pdf-view.js`, `05d-tasselli.js`; crea `prove/pdf-indice.mjs`.

**Produce:** `pdfOutline(doc)` → albero `{title,page,top,children}`; `pdfLinks(doc,pagina)` → `{box,page?,top?,url?,label}`; `pdfDest(doc,valore)`; `pdfLabels(doc)` (numeri di pagina come «iv» o «A-3»). Riquadri `pdfSidePane` (segnalibri e miniature), con le stesse regole degli altri tasselli.

Se il documento non ha segnalibri, il riquadro mostra i titoli trovati nel testo e lo dice. Un link esterno apre una conferma con l'indirizzo intero; gli indirizzi con caratteri che imitano altri si mostrano anche nella forma tecnica (`xn--`).

- [ ] **Passo 1: scrivere le prove:**
  - destinazioni dirette, con nome nei due formati, `GoTo`, `XYZ`, `Fit`, `FitH`, e verso una pagina che non esiste.
  - etichette romane, con lettere e con prefisso; «Vai a pagina» accetta sia «iv» sia il numero.
  - link a `javascript:`, `file:`, `data:`, `Launch`, `GoToR`, `SubmitForm`: non sono attivabili e il nome dice perché.
  - clic, Invio e screen reader attivano lo stesso link; il link ha come nome il testo che copre, oppure `Contents`.
  - miniature di 2.000 pagine: se ne disegnano solo quelle visibili, dopo la pagina in vista.
  - secondo documento: segnalibri e miniature del primo spariti.
  - ostile: segnalibri circolari, 200.000 voci, titoli da 1 MB e con caratteri di controllo.
- [ ] **Passo 2:** `node ufficio/prove/pdf-indice.mjs`. Atteso: fallisce, `pdfOutline is not defined`.
- [ ] **Passo 3:** scrivere indice, link e riquadro.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: segnalibri, miniature e link».

### Compito 8: password, proprietà e avvisi

**File:** modifica `14g-pdf-text.js`, `14h-pdf-view.js`; prove in `pdf-app.mjs`.

**Usa:** `modal`, `doc.may`, `pdfNote`.

**Produce:** `pdfInfo(doc)` → `{title,author,created,modified,version,pages,tagged,signed,encrypted,may}`; finestra «Proprietà del documento»; `PDF_SAY`: una frase in italiano semplice per ogni codice di avviso del motore.

Gli avvisi silenziosi (`quiet`) stanno solo nelle proprietà. Gli altri compaiono nella barra di stato come «2 avvisi in questa pagina» e si aprono in un elenco, che porta alla pagina. Un documento firmato si dichiara «firmato, firma non verificata».

Permessi: se il PDF vieta la copia o la stampa, il comando è spento e dice perché. Lo screen reader legge sempre il testo.

- [ ] **Passo 1: scrivere le prove:**
  - password giusta, sbagliata e poi giusta, Esc; dopo Esc il documento di prima è ancora lì e il focus torna dov'era.
  - la password non finisce nella bozza, in console, nel titolo né negli annunci.
  - ogni codice passato a `warn(` o a `pdfError(` nei sorgenti `14*` ha la sua frase in `PDF_SAY`: la prova li estrae dai sorgenti.
  - nomi e proprietà con HTML dentro compaiono come testo.
  - copia e stampa vietate: comando spento, testo ancora leggibile nel DOM.
  - ostile: titolo da 10 MB, data senza senso, 200.000 avvisi.
- [ ] **Passo 2:** `node ufficio/prove/pdf-app.mjs`. Atteso: falliscono le prove nuove.
- [ ] **Passo 3:** scrivere finestre e frasi.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: password, proprietà e avvisi».

### Compito 9: stampa, copia e bozza

**File:** modifica `14h-pdf-view.js`, `06l-drafts.js`, `10c-print.js`, `11f-xlsx-read.js`; prove in `pdf-app.mjs`.

**Produce:** `pdfPrint({from,to})`, `pdfSaveCopy()` (gli stessi byte aperti, su `Ctrl+S`), `pdfPersist()`, `pdfRestore()`. Voci IndexedDB `pdf-file` (byte e nome) e `pdf` (pagina, zoom, rotazione, riquadri).

La stampa disegna le pagine a 200 punti per pollice, una alla volta, con avanzamento e «Annulla»; oltre 50 pagine chiede prima l'intervallo. Il formato del foglio segue la pagina. Un file oltre 100 MB, o che il browser non riesce a conservare, non entra nella bozza e lo si dice. Il progetto JSON non contiene il PDF: il comando in PDF non c'è.

- [ ] **Passo 1: scrivere le prove:**
  - stampa in PDF da Chrome di tre pagine, una orizzontale: tre fogli, misure giuste, colori uguali entro 8 livelli.
  - annullare a metà stampa: nessuna tela rimasta nella pagina.
  - la copia scaricata è identica byte per byte all'originale, anche per un file con password.
  - ricaricando la pagina si torna allo stesso documento, pagina e zoom; con un file protetto si richiede la password.
  - bozza rovinata o spazio esaurito: Ufficio si avvia lo stesso, e Testo, Calcolo e Impagina sono intatti.
  - due documenti: la bozza contiene solo il secondo.
- [ ] **Passo 2:** `node ufficio/prove/pdf-app.mjs`. Atteso: falliscono le prove nuove.
- [ ] **Passo 3:** scrivere stampa, copia e bozza.
- [ ] **Passo 4:** `./prove.sh`. Atteso: «Tutto riuscito.»
- [ ] **Passo 5:** commit «PDF: stampa, copia e bozza».

### Compito 10: misure, revisione finale ed esito

**File:** crea `ufficio/esito-pdf-tappa2.md`; modifica ciò che i rilievi chiedono.

- [ ] **Passo 1:** aprire **nell'app**, non nella pagina di prova, la raccolta pubblica di 1.132 file: nessuna scheda chiusa, nessun errore in console, prima pagina entro 1 s per almeno 95 file su 100.
- [ ] **Passo 2:** confrontare il testo estratto con quello di Poppler e MuPDF sui file che ne hanno; guardare a mano i 30 più diversi.
- [ ] **Passo 3:** ripetere l'uso principale in Safari e Firefox sul Mac, e in Chrome ed Edge su Windows (REBORN). Ciò che non si riesce a provare si scrive.
- [ ] **Passo 4:** prova con NVDA su Windows: apertura, lettura, ricerca, segnalibri, scansione. Dal riepilogo della sintesi, come per la versione 1.12.1.
- [ ] **Passo 5:** secondo giro dei quattro revisori, e correzione di tutti i rilievi con la loro prova.
- [ ] **Passo 6:** mutazioni su `14g` e `14h`: ogni modifica sbagliata che sopravvive chiede una prova o una spiegazione.
- [ ] **Passo 7:** scrivere l'esito con i numeri veri, compreso ciò che non è stato provato. Chiedere all'utente prima di unire a `main`.

La pubblicazione (versione, guida, dichiarazione di accessibilità, sito) si decide dopo l'esito.

## Criteri per dire «finita»

| Criterio | Limite |
|---|---|
| Prove, comprese quelle in Chrome | tutte, con `./prove.sh` |
| Prima pagina nell'app | entro 1 s per 95 file su 100 |
| Blocco dell'interfaccia | sotto 100 ms, tranne i file già elencati nell'esito della tappa 1 |
| Memoria delle tele | 96 milioni di punti, qualunque sia il numero di pagine |
| Accessibilità | nessun difetto A o AA; prova con NVDA eseguita |
| Peso di Ufficio | 1,72 MB |
| Rilievi delle revisioni | nessuno aperto |

## Da decidere con l'utente, prima della tappa 3

**Il peso delle tappe successive.** Ufficio oggi è a 1,645 MB. Con questa tappa arriva a circa 1,72. Le tappe da 3 a 5 (moduli, annotazioni, pagine, correzione del testo) sono stimate in altri 65-85 kB: si arriverebbe a circa 1,80 MB, sopra il tetto di 1,75. La tappa 2 ci sta; la decisione serve prima della tappa 3. Proposta: portare il tetto a 1,85 MB.

## Scelte fatte qui, da correggere se non vanno

- L'app si chiama **PDF** e ha la scorciatoia `Ctrl+Alt+P`.
- Si tiene aperto un solo PDF alla volta.
- I divieti di copia e stampa scritti nel PDF si rispettano.
- La porta per l'agente dello Z3 non è in questo piano. `pdfRead` e i comandi registrati le preparano il terreno.
