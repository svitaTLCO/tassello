# Progetto: app PDF in Tassello Ufficio, con un motore nostro

Stato: tappa 1 finita il 17 dicembre 2026 ([esito](esito-pdf-tappa1.md)). Tappa 2 pianificata ([piano](piano-pdf-tappa2.md)). Dove il progetto e i documenti più recenti differiscono, valgono questi ultimi: il motore comprende ora JPEG 2000 e le mappe asiatiche, pesa di più, e le prove girano solo in locale.

## Scopo

Aprire, modificare e salvare PDF dentro Tassello Ufficio, senza librerie di altri e senza far crescere troppo il file.

Deciso dall'utente:

- quasi 4 MB non sono accettabili;
- niente librerie compresse: il motore si riscrive per intero, in un unico JavaScript, con le sole parti fondamentali.

Tutto il resto di questo documento è una proposta.

## Strade considerate

| Strada | Ufficio totale | Perché sì o no |
|---|---|---|
| pdf.js e pdf-lib così come sono | circa 3,8 MB | Scartata: troppo pesante |
| pdf.js compresso, senza pdf-lib | circa 2,1 MB | Scartata dall'utente. Era la più veloce da realizzare e la più compatibile |
| **Motore nostro** | **circa 1,6-1,7 MB (stima)** | Scelta. Codice leggibile e controllabile, nessuna licenza in più. Costa più lavoro, e i PDF insoliti all'inizio si vedranno peggio |

Il motore si scrive a partire dalla specifica PDF (ISO 32000), non copiando o traducendo pdf.js. pdf.js si può usare durante lo sviluppo come termine di confronto, mai nel file pubblicato.

## Perché può essere piccolo

Il browser fa già una parte del lavoro:

- `DecompressionStream` decomprime i flussi Flate, che sono la grande maggioranza;
- il browser decodifica i JPEG;
- `crypto.subtle` fa AES e SHA; restano da scrivere RC4 e MD5;
- canvas disegna tracciati, ritagli, sfumature e trasparenze.

La scelta che fa risparmiare di più riguarda i **caratteri**. pdf.js ricostruisce ogni font incorporato perché il browser lo accetti. Noi leggiamo il contorno di ogni lettera e lo disegniamo come tracciato (`Path2D`). Il lettore OpenType e CFF esiste già in `grafica/src/07k-draw-font.js`; va copiato e adattato, perché i tasselli sono indipendenti.

## Che cosa fa

**Lettura.** Pagine, zoom, miniature, segnalibri, link interni, ricerca, selezione e copia del testo, password.

**Modifica.**

1. Compilare i moduli AcroForm: testo, caselle, scelte singole, elenchi.
2. Annotare: evidenziare, sottolineare, note, disegno a mano libera.
3. Aggiungere testo, immagini e una firma disegnata o da immagine. Non è una firma digitale.
4. Pagine: riordinare, ruotare, togliere, estrarre, unire un altro PDF.
5. Correggere il testo esistente, **una riga alla volta**. Se il font incorporato non ha una lettera, la riga passa a un carattere standard e l'app lo dice. I paragrafi non si reimpaginano.

**Salvataggio.** Sempre una copia scaricata; l'originale resta com'è.

- Di norma è *incrementale*: i byte originali restano intatti e le modifiche si aggiungono in fondo. Così non si perde ciò che il motore non conosce.
- Per togliere, estrarre o unire pagine si scrive un file nuovo, perché con l'incrementale le pagine tolte resterebbero recuperabili.

## Che cosa non fa

- Moduli XFA, JavaScript nei PDF, audio, video e 3D.
- Firma digitale e verifica delle firme.
- OCR delle scansioni.
- Oscuramento di dati riservati: coprire un testo non lo cancella, e l'app non deve farlo credere.
- JPEG 2000 nella prima versione: al posto dell'immagine compare un avviso.
- Mappe di caratteri predefinite per cinese, giapponese e coreano non incorporati.

Anti-obiettivo: **mostrare una pagina sbagliata senza dirlo.** Quando il motore incontra qualcosa che non conosce, lo segnala a schermo e allo screen reader.

## Parti

I sorgenti vanno in `ufficio/src/`, uno per compito, e la build li unisce come oggi. Le misure sono stime.

| File | Compito | kB |
|---|---|---|
| `14-pdf-core.js` | Oggetti, xref (anche compressi), riparazione dei file rovinati, password | 30 |
| `14b-pdf-filters.js` | Flate con predittori, LZW, ASCII85, ASCIIHex, RunLength, CCITT, JBIG2 | 35 |
| `14c-pdf-fonts.js` | TrueType, CFF, Type 1, Type 3, codifiche, CMap, nomi dei glifi | 50 |
| `14d-pdf-render.js` | Interprete, colori, immagini, sfumature, trasparenze | 45 |
| `14e-pdf-text.js` | Testo, ricerca, struttura con i tag, ordine di lettura | 20 |
| `14f-pdf-write.js` | Scrittura incrementale e completa | 20 |
| `14g-pdf-edit.js` | Moduli, annotazioni, aggiunte, pagine, correzione del testo | 45 |
| `14h-pdf-view.js` | Interfaccia e comandi | 45 |
| | **Totale** | **290** |

Ufficio passerebbe da 1,38 a circa 1,67 MB. **Tetto: 1,85 MB** (era 1,75; alzato dall'utente il 17 dicembre 2026). Se si supera, ci si ferma e si decide che cosa togliere.

I file da `14` a `14g` non toccano l'interfaccia. Così quasi tutto si prova con node, come `ufficio/prove/misure.mjs`.

`14e-pdf-text.js` restituisce il testo **per pagina** e dice se l'ordine viene dai tag o è dedotto, e se la pagina è una scansione senza testo. Serve all'accessibilità e a chi ospita Tassello (richiesta del progetto del telefono, 16 dicembre 2026).

## Innesto in Ufficio

- Nuova modalità `pdf` in `APPS` (`04-state.js`), `MODE_KEY` e `APP_NAME` (`05-commands.js`), con `isPdf()` e la lettera di comando `d`.
- Nuova voce in `OPENERS` (`11f-xlsx-read.js`) e `.pdf` in `fileInput`.
- `openFile` manda tutto a `pageOpenFiles` quando si è in Impagina: un PDF va riconosciuto prima.
- I punti che danno per scontate tre app vanno corretti uno per uno: `setMode`, `fileSave`, `currentTitle`, `focusDocument`, `workFocus`, `openFilePanel`, `handleAction`, `printStyle`, `applyTiles`, `newDocument`, il titolo e `saveTop`.
- `extName` deve riconoscere anche l'estensione `pdf`.
- Bozza in IndexedDB: i byte originali e l'elenco delle modifiche in voci proprie, come fa Impagina. Non entrano nel backup JSON; l'app lo dice.
- Annulla e ripeti lavorano sull'elenco delle modifiche, non su copie del file.

## Sicurezza

- Un PDF è un file non fidato: limiti a profondità, numero di oggetti, dimensione decompressa e pixel; i riferimenti circolari si interrompono.
- Nessun codice contenuto nel PDF viene eseguito, comprese le funzioni PostScript, che si interpretano.
- I link esterni mostrano l'indirizzo completo e chiedono conferma.
- La CSP attuale **non cambia**.
- Il disegno avviene a piccoli passi, così l'interfaccia non si blocca: la CSP non permette worker da blob.
- Se il PDF vieta le modifiche, si apre in sola lettura.
- Se il PDF è firmato, prima di salvare l'app avvisa. Il salvataggio incrementale conserva la versione firmata, ma i lettori segnaleranno modifiche successive; la riscrittura completa elimina la validità della firma.

## Accessibilità

Vale la regola della famiglia: senza, non esce.

- Il testo di ogni pagina è testo vero nel DOM. Con i tag si usano titoli, elenchi, tabelle e testi alternativi; senza tag l'ordine è dedotto e l'app lo dice.
- Una scansione senza testo viene annunciata come tale.
- I campi dei moduli sono campi HTML veri con la loro etichetta.
- Ogni annotazione o aggiunta si crea, sposta e descrive da tastiera. Le posizioni si sentono a parole, come in Impagina.
- Le annotazioni salvate hanno il testo descrittivo; i tag esistenti si conservano.

## Tappe

Ogni tappa è utile da sola e si può pubblicare. Si passa alla successiva solo se le prove della precedente riescono.

1. **Fondamenta:** nucleo, filtri, caratteri e disegno. Si misura quanti PDF reali si vedono bene e quanto pesa il codice. È il punto in cui si conferma o si ripensa la scelta.
2. **Lettore:** interfaccia, testo, ricerca, accessibilità.
3. **Compila e annota:** moduli, annotazioni, aggiunte, salvataggio incrementale.
4. **Pagine:** riordino, estrazione, unione, riscrittura completa.
5. **Correzione del testo** esistente.

## Prove

- Prove in node per nucleo, filtri, caratteri e scrittura, eseguite anche nelle CI.
- Una raccolta di PDF generati da noi e senza dati personali: Word, LibreOffice, Chrome, LaTeX, scansioni, moduli, file con password, file rovinati.
- Confronto delle pagine disegnate con un altro lettore, solo in sviluppo.
- Ogni file salvato si riapre con il nostro motore e con almeno due lettori diversi.
- Prova da tastiera e con NVDA prima di ogni pubblicazione.

Obiettivo della tappa 1: almeno 9 PDF su 10 della raccolta senza differenze evidenti, e nessuna differenza taciuta negli altri.

## Alla pubblicazione

Aggiornare `docs/guida.md`, `ACCESSIBILITA.md`, `PROVA-ACCESSIBILITA.md`, i testi del sito in quattro lingue e `ufficio/VERSIONE`.

## Lasciato a chi realizza

Nomi interni, dettagli dell'interfaccia coerenti con le altre app, uso delle cache, forma dei messaggi.
