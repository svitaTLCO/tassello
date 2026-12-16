# PDF strani o rovinati: che cosa fare

Guida per il motore PDF di Ufficio (`progetto-pdf.md`, `piano-pdf-tappa1.md`). Nasce dallo studio di pdf.js 6.5.438 (commit `0a41533`, 31 ottobre 2026). Descrive comportamenti, non codice: il motore si scrive dalla ISO 32000.

**Come si legge**

- **Fonte:** file e funzione sono in `src/core/` di [mozilla/pdf.js](https://github.com/mozilla/pdf.js), salvo diversa indicazione. «i. 18122» è la [issue o PR 18122](https://github.com/mozilla/pdf.js/issues/18122), «bug 1978317» è di [bugzilla.mozilla.org](https://bugzilla.mozilla.org/).
- **Probabilità:** **D** indica un dato con fonte (elenco in fondo). **S** è una mia stima: *alta* = capita a chi apre qualche centinaio di PDF, *media* = qualche migliaio, *bassa* = più raro. Una issue prova che il caso esiste, non quanto è frequente.
- **Tappa:** 1, *dopo* oppure *mai*.
- **Avviso:** *sì* se si perde qualcosa. *Nota* se il file è stato riparato senza perdite: si registra, ma non si interrompe l'utente.
- **Prova:** il nome del PDF creato da `prove/pdf-strani/genera.mjs`.

## Che cosa cambia per il progetto

1. **`DecompressionStream` da solo non basta.** In Chrome 159 un solo byte dopo la fine dei dati è un errore, come un checksum sbagliato. Node 22 invece accetta i byte in coda, quindi **le prove in node non vedono questo guasto**. Serve il decompressore nostro già previsto dal piano (stima: 3 kB).
2. **Il peso dei filtri è probabilmente stimato basso.** Il progetto prevede 35 kB in tutto, ma JBIG2 e CCITT da soli ne prendono forse 30-40 (stima). pdf.js non li scrive più in JavaScript: usa un modulo WebAssembly di 104 kB. Ufficio ha circa 80 kB di margine, quindi il tetto regge, ma conviene misurare presto.
3. **Il browser non basta per i JPEG CMYK.** Chrome considera sempre invertiti i loro valori: se il PDF li contiene diretti, l'immagine esce **nera** e il colore non si può recuperare. Serve un decodificatore nostro (stima: 12-15 kB, non prevista nei pesi) oppure un segnaposto con avviso. Gli altri JPEG difficili si sistemano con quattro ritocchi ai byte (caso 8).
4. **Disegnare i glifi come tracciati va bene.** Anche pdf.js sa farlo (`font_renderer.js`) e molti suoi rimedi servono solo a far accettare il font al browser: a noi non servono. Due limiti: il testo piccolo può apparire meno nitido su Windows e alcuni vecchi font cinesi e giapponesi si deformano senza le istruzioni di hinting. Sono stime, da guardare nella pagina di prova.
5. **I font non incorporati non hanno tracciati.** Erano il 29% in una raccolta di vecchi PDF pubblici (D1). Lì si usa `fillText` con un font di sistema e le larghezze del PDF.
6. **Senza worker si può lavorare**, cedendo il controllo a tempo. Ma vanno interrotti anche i lavori lunghi dentro un solo flusso: decompressione nostra, JBIG2, CCITT, cifratura RC4, ricostruzione dell'indice.

## I 15 casi più importanti per la tappa 1

| # | Caso | Regola |
|---|---|---|
| 1 | Indice (xref) sbagliato, assente o con posizioni spostate | Prima si prova la lettura normale. Si controlla che a ogni posizione ci sia l'oggetto giusto e che la prima e l'ultima pagina si carichino. Se no, si ricostruisce una volta sola scorrendo il file. |
| 2 | Ricostruzione con oggetti compressi | Si aprono anche i flussi `/ObjStm` trovati, e non solo gli `n g obj`. pdf.js non lo fa, se l'xref a flusso è illeggibile, e rifiuta il file. |
| 3 | `/Length` sbagliata | Vale solo se subito dopo c'è `endstream`; altrimenti si cerca `endstream`, anche storpiato. |
| 4 | File troncato | Si apre ciò che c'è. Senza catalogo o albero si elencano le pagine trovate. Avviso con il numero di pagine recuperate. |
| 5 | Flate con byte in coda, checksum errato o troncato | Si tiene tutto ciò che è stato decompresso. Byte in coda e checksum non sono una perdita; il troncamento sì, e si avvisa. |
| 6 | Albero delle pagine rovinato: cicli, `/Count` falso, pagine mancanti | Si visita l'albero ricordando i nodi già visti. `/Count` non si usa mai. Una pagina mancante resta vuota **al suo posto**, così i numeri di pagina non cambiano. |
| 7 | Font non incorporato o illeggibile | Font di sistema simile, con le larghezze del PDF. Avviso solo se il font era incorporato e non si legge. |
| 8 | JPEG che il browser decodifica male | Prima di passarlo al browser: togliere i byte prima di `FF D8`; neutralizzare l'orientamento EXIF; se i dati sono RGB, aggiungere il marcatore Adobe con trasformazione 0; se manca la fine, aggiungere `FF D9`. I CMYK senza `/Decode [1 0 1 0 1 0 1 0]` non vanno dati al browser: segnaposto e avviso, finché non c'è un decodificatore nostro. |
| 9 | TrueType senza `cmap`, o con una `cmap` diversa da quella dichiarata | Si provano in ordine tutte le strade disponibili, senza fidarsi del flag «simbolico» (ordine nella sezione Caratteri). |
| 10 | Tipo di font dichiarato male | Il tipo si decide dai primi byte del file, mai dal dizionario. |
| 11 | Un glifo rovinato | Glifo vuoto, con avviso; il resto del font resta valido. Larghezza sempre dal PDF. |
| 12 | Operatori sconosciuti, argomenti mancanti o in più, `q`/`Q` spaiati | Si salta il comando, non la pagina. Con troppi argomenti valgono gli ultimi. `Q` in eccesso si ignora; i `q` aperti si chiudono alla fine della pagina o del form. |
| 13 | Immagine inline con `EI` nei dati | Se l'immagine non è compressa, la lunghezza si calcola. Negli altri casi `EI` vale solo se dopo ci sono operatori credibili. |
| 14 | Testo che si vede ma non si può leggere (manca `/ToUnicode`) | Si disegna e si avvisa: ricerca, copia e screen reader non possono funzionare su quel testo. |
| 15 | Password vuota e file ostili | Si prova sempre prima la password vuota. Ogni lavoro ha un tetto: profondità, byte, pixel, operatori, tempo. |

## Dove il piano della tappa 1 va completato

Il piano copre già quasi tutti i casi. Mancano o vanno corretti:

- **Compito 2:** la prova «byte in più in coda» passa in node anche senza rimedio. Va ripetuta nella pagina di prova, in Chrome. Il decompressore nostro deve fermarsi alla fine dei dati e dire se il flusso era completo.
- **Compito 3, file ibridi:** un oggetto segnato libero nella tabella ma presente in `/XRefStm` è quello buono. Se la voce libera vince, la pagina sparisce: pdf.js ci cade, PDFKit no.
- **Compito 3, ricostruzione:** leggere anche gli `/ObjStm`. Vince l'ultima definizione, ma solo se si legge: in un file troncato l'ultima può essere a metà.
- **Compito 3, `/MediaBox` assente:** il piano dice A4. pdf.js e PDFKit usano 612 x 792 punti. Consiglio 612 x 792, per avere la stessa pagina degli altri lettori.
- **Compito 6:** `(3,0)` va provata anche nei font dichiarati non simbolici.
- **Compito 8, CMYK:** il piano prevede di correggere i colori se Chrome li inverte. Con i valori diretti non si può: il risultato è già nero.
- **Compito 8:** i quattro ritocchi ai JPEG. `createImageBitmap` rifiuta i JPEG troncati e quelli con byte prima dell'inizio, e ruota secondo l'EXIF **anche** con `imageOrientation: 'none'`.
- **Compito 8:** il tetto di 100 milioni di pixel va controllato sulle misure dichiarate, prima di riservare memoria.
- **Compito 10:** il contesto registratore non ha pixel. Nei PDF di prova le forme sono rettangoli: basta trovare l'ultimo che copre il punto atteso. Fanno eccezione i JPEG, da controllare nel browser.

---

## Struttura

| Caso | Che cosa si vede | Probabilità | Che cosa facciamo | Tappa | Avviso | Fonte | Prova |
|---|---|---|---|---|---|---|---|
| Byte prima di `%PDF` | Tutte le posizioni sono spostate | D1: testata non conforme 8,3% (limite massimo) | Cercare `%PDF-` nei primi 1024 byte. Provare le posizioni da lì e, se sbagliate, dall'inizio del file; poi ricostruire | 1 | nota | `document.js checkHeader` | `testata-dopo-spazzatura`, `testata-dopo-spazzatura-offset-assoluti` |
| `%PDF` assente | Altri lettori rifiutano | S bassa | Proseguire se si trovano oggetti e un catalogo; altrimenti «non è un PDF» | 1 | nota | `checkHeader` | `testata-mancante` |
| `startxref` sbagliato o assente | Il file non si apre | S media | Cercarlo dalla fine; se non porta a un indice, ricostruire | 1 | nota | `document.js startXRef`, `xref.js readXRef`; i. 15590 | `startxref-errato`, `startxref-mancante` |
| Posizioni sbagliate nell'indice | Pagine vuote o errore | D1: 2,1% | Controllare `n g obj` a ogni posizione; al primo errore ricostruire, una volta sola | 1 | nota | `xref.js fetchUncompressed`, `pdf_manager.js initDocument`; i. 7496, 10326 | `xref-offset-sbagliati` |
| Tabella che parte da 1 invece che da 0 | Ogni oggetto è scambiato con il vicino | S bassa | Se la prima voce è libera con generazione 65535, è l'oggetto 0 | 1 | nota | `xref.js readXRefTable`; i. 3248, 7229 | `xref-parte-da-1` |
| Righe dell'indice di lunghezza diversa da 20 byte | Posizioni lette male | S media | Leggere a parole, non a colonne | 1 | no | `readXRefTable` | `xref-righe-corte` |
| `/Prev` circolare | Blocco | S bassa | Ricordare le posizioni già lette | 1 | no | `xref.js readXRef`; bug 1393476 | `xref-prev-circolare` |
| Una sezione vecchia dell'indice è illeggibile | Mancano oggetti | S bassa | Tenere le altre sezioni; ricostruire se manca qualcosa | 1 | nota | `readXRef`; i. 15833 | |
| Indice a flusso e oggetti compressi | Nessun problema: è normale | D2: 7% in una raccolta vecchia; S molto più alta oggi | Supporto pieno | 1 | no | `readXRefStream`, `fetchCompressed` | `xref-flusso-conforme` |
| Numero d'ordine errato nell'oggetto compresso | Oggetto scambiato | S bassa | Conta il numero scritto nella testata del flusso | 1 | no | `fetchCompressed`; bug 1978317 | `xref-flusso-indici-errati` |
| Indice a flusso illeggibile | File rifiutato | S media | Ricostruire aprendo anche gli `/ObjStm`. Se ci sono più versioni, vince il flusso più avanti nel file | 1 | sì: possono tornare versioni vecchie | `xref.js indexObjects` (qui pdf.js rifiuta) | `xref-flusso-rovinato` |
| File ibrido | La pagina sembra non esistere | S bassa | Una voce libera della tabella non copre quella di `/XRefStm` | 1 | no | `readXRef` (qui pdf.js fallisce) | `xref-ibrida` |
| Aggiornamenti incrementali | Nessuno | S alta | Vince la versione più recente | 1 | no | `readXRef` | `aggiornamento-incrementale`, `aggiornamento-startxref-errato` |
| Definizioni ripetute durante la ricostruzione | Torna contenuto vecchio | S media | Vince l'ultima che si legge; a parità, quella con generazione uguale | 1 | nota | `indexObjects`; i. 11230, 9552, 13783 | `aggiornamento-startxref-errato` |
| Trailer assente o falso | File rifiutato | S media | Scegliere il trailer con un `/Root` che porta a un catalogo con pagine. Se manca, cercare direttamente il catalogo | 1 | nota | `indexObjects`; i. 9418, 12402, 14269, 15893, 18986 | `troncato-senza-trailer` |
| Dati dopo `%%EOF` | Di solito niente | D1: 1,6% | Cercare `startxref` in tutto il file, non solo in fondo | 1 | no | `startXRef` | |
| File troncato | File rifiutato | D3: raro dove i file sono interi. S media per download interrotti | Aprire le pagine trovate | 1 | **sì**, con il numero | `indexObjects` (qui pdf.js rifiuta) | `troncato-senza-trailer` |
| Oggetto mancante | Manca un'immagine o un font | S media | Vale `null`, come dice la norma | 1 | sì, se serviva a disegnare | `xref.js fetch` | `oggetti-mancanti` |
| Riferimenti circolari | Blocco | S bassa | Ricordare la catena in corso; il ciclo vale `null` | 1 | no | `fetch` (`CIRCULAR_REF`) | `oggetto-circolare` |
| `endobj` assente o attaccato ad altro | Oggetto perso | D1: sintassi non conforme nel 38,8% (quasi sempre innocua) | L'oggetto finisce dove finisce il suo valore | 1 | no | `indexObjects`; i. 9105, 10491 | `endobj-mancanti` |
| `/Length` zero, corta, lunga, assente o irrisolvibile | Pagina vuota o piena di errori | D1: 32,1% (conta anche differenze di un byte) | Vedi caso 3 | 1 | nota | `parser.js makeStream`, `#findStreamLength` | `length-*` |
| `endstream` storpiato o assente | Flusso perso | D1: delimitatori non conformi 12% | Accettare `endstrea` e `endsteam`; se non c'è nulla, fermarsi a `endobj` | 1 | nota | i. 10004, 18122 | `endstream-storpiato` |
| Dizionari e numeri malformati | Valore perso | S media | Chiave non valida: saltarla. Chiave ripetuta: vale l'ultima. `#` non valido in un nome: carattere normale. Stringa o array non chiusi: finiscono col file | 1 | no | `parser.js Parser.getObj`, `Lexer`; i. 9252, 13610, 15604 | `numeri-malformati` |
| Albero circolare | Blocco o pagine doppie | S bassa | Ogni nodo si visita una volta | 1 | sì | `catalog.js getPageDict`, `getAllPageDicts` | `pagine-circolari` |
| `/Count` falso | Pagine mancanti o inesistenti | S media | Contare le pagine visitando l'albero | 1 | no | `document.js checkLastPage` | `pagine-count-errato` |
| Pagina mancante o rotta | Cambiano i numeri delle pagine successive | S bassa | Pagina vuota al suo posto, con messaggio | 1 | **sì** | `catalog.js`; i. 22011 | `pagina-mancante` |
| Pagina scritta dentro `/Kids`, o senza `/Type` | Pagina persa | S bassa | Accettare; un nodo senza `/Kids` è una pagina | 1 | no | `getPageDict`; i. 9540, 21436 | `pagina-dentro-kids`, `pagina-senza-type` |
| `/MediaBox` assente, vuota o rovesciata | Pagina di misura sbagliata | S bassa | Ordinare gli angoli; se è inutilizzabile, 612 x 792. `/CropBox` vuota: si ignora | 1 | nota | `document.js` | `mediabox-mancante`, `mediabox-rovesciata` |
| `/Rotate` non multiplo di 90 | Pagina storta | S bassa | Vale 0; i negativi si normalizzano | 1 | no | `document.js` | `oggetto-circolare` |
| `/Parent` circolare | Blocco | S bassa | Limite alla risalita | 1 | no | `core_utils.js getInheritableProperty` | |
| Linearizzato e poi modificato | Si vede la versione vecchia | S media | Ignorare la linearizzazione: si ha già tutto il file | 1 | no | `Linearization.create` | |

## Filtri

| Caso | Che cosa si vede | Probabilità | Che cosa facciamo | Tappa | Avviso | Fonte | Prova |
|---|---|---|---|---|---|---|---|
| Flate con byte in coda | Pagina vuota, solo nel browser | S alta | Ignorare ciò che segue la fine dei dati | 1 | no | `flate_stream.js asyncGetBytes` | `flate-byte-in-coda` |
| Flate con checksum errato o assente | Come sopra | S media | Ignorare il checksum | 1 | no | `flate_stream.js` | `flate-checksum-errato` |
| Flate troncato o corrotto | Manca la fine | S media | Tenere la parte letta. Per i contenuti, scartare l'ultimo comando incompleto | 1 | sì | i. 22044 | `flate-troncato` |
| Testata Flate sbagliata | Flusso vuoto | S bassa | Riprovare come deflate senza testata; poi vuoto | 1 | sì | `flate_stream.js` (pdf.js dà vuoto) | |
| Ultima riga del predittore incompleta o mancante | Manca la fine | S bassa | Tenere le righe lette; tipo di riga sconosciuto = nessun predittore | 1 | sì, se mancano righe | `predictor_stream.js` | `predittore-righe-mancanti` |
| Predittore con parametri assenti | Colori a strisce | S bassa | `Colors` 1, `BitsPerComponent` 8, `Columns` 1 | 1 | no | `predictor_stream.js` | |
| LZW | Nessuno | D1: circa 7,5% dei file vecchi usa LZW | Supporto pieno con `EarlyChange` 0 e 1; codice fuori tabella: fermarsi e tenere il resto | 1 | no | `lzw_stream.js` | `lzw-*` |
| ASCII85 e ASCIIHex con fine tronca | Manca la fine | S bassa | `~` basta come fine; ignorare spazi e caratteri estranei | 1 | no | `ascii_85_stream.js`; i. 11385 | `ascii85-fine-tronca` |
| Nomi abbreviati fuori dalle immagini inline | Filtro sconosciuto | S bassa | Accettarli ovunque; accettare anche `F` e `DP` al posto dei nomi lunghi | 1 | no | `parser.js filter`, `makeFilter` | `filtri-in-fila` |
| Filtro sconosciuto | Rumore | S bassa | **Non** interpretare i byte grezzi: flusso vuoto | 1 | sì | `makeFilter` (pdf.js passa i dati così come sono) | |
| `/BrotliDecode` | Flusso illeggibile | S bassa, in crescita | Avviso. Serve un decompressore nostro, con il suo dizionario: troppo peso | dopo | sì | `makeFilter` | |
| CCITT troncato o con errori | Righe mancanti | S media nelle scansioni | Tenere le righe lette, il resto bianco. In K ≥ 0 risincronizzarsi alla riga seguente | 1 | sì | `ccitt_stream.js`; i. 14305 | `ccitt-troncato` |
| CCITT senza parametri | Immagine illeggibile | S bassa | `K` 0, `Columns` 1728, `BlackIs1` falso. Se `Columns` e `/Width` non coincidono, decodifica `Columns` | 1 | no | `ccitt_stream.js` | |
| JBIG2 con la testata del file autonomo | Immagine assente | S bassa | Saltarla | 1 | no | `jbig2_stream.js stripFileHeader` | `jbig2-con-testata-di-file` |
| JBIG2 con un segmento non supportato o rotto | Parti mancanti | S bassa | Tenere i segmenti già disegnati | 1 | **sì**: nelle scansioni possono mancare parole | `jbig2_ccittFax.js` | |
| JPEG 2000 | Immagine assente | S media nelle scansioni d'archivio (79 modifiche in pdf.js lo citano) | Riquadro segnaposto, come da progetto | dopo | sì | `jpx_stream.js` | |

## Immagini

| Caso | Che cosa si vede | Probabilità | Che cosa facciamo | Tappa | Avviso | Fonte | Prova |
|---|---|---|---|---|---|---|---|
| JPEG CMYK invertito (Adobe) con `/Decode [1 0 ...]` | Colori in negativo | S media nei PDF per la stampa | Il browser restituisce già il colore giusto: **non** applicare di nuovo `/Decode` | 1 | no | `jpg.js`, `image.js` | `jpeg-cmyk-adobe` |
| JPEG CMYK o YCCK diretto, senza `/Decode` che inverte | Immagine nera | S media nei PDF per la stampa | Non darlo al browser: segnaposto. Il decodificatore nostro si decide contando questi file nella raccolta del compito 11 | 1 segnaposto, dopo il resto | **sì** | `jpg.js` | `jpeg-cmyk-senza-decode` |
| JPEG RGB dichiarato da `/ColorTransform 0` | Rosso che diventa verde | S bassa | Aggiungere il marcatore Adobe con trasformazione 0 | 1 | no | `jpg.js canUseImageDecoder` | `jpeg-rgb-colortransform-0` |
| JPEG troncato | Immagine assente | S media | Aggiungere `FF D9`: la parte letta si vede, il resto è grigio | 1 | sì | i. 11052 | `jpeg-troncato` |
| Byte prima del JPEG | Immagine assente | S bassa | Cominciare da `FF D8` | 1 | no | `jpeg_stream.js #skipUselessBytes` | `jpeg-dopo-spazzatura` |
| Orientamento EXIF | Immagine ruotata | S media (foto da telefono) | Neutralizzare il segmento EXIF | 1 | no | bug 1942064 | `jpeg-exif-ruotato` |
| Altezza errata nel JPEG | Immagine schiacciata o tagliata | S bassa | Lasciare al browser; se fallisce, avviso | 1 | sì, se fallisce | `jpg.js`; i. 10880, 10989, 15492 | |
| Misure diverse fra dizionario e file | Immagine tagliata | S media | Contano quelle del file immagine, adattate al riquadro | 1 | no | `image.js PDFImage` | `jpeg-misure-diverse` |
| Dati più corti del dovuto | Righe mancanti | S media | Le righe mancanti restano trasparenti, non nere | 1 | sì | `image.js` | `immagine-dati-corti` |
| Mancano `/ColorSpace` o `/BitsPerComponent` | Immagine assente | S bassa | Spazio dai componenti (1, 3, 4). Bit: 1 per le maschere, altrimenti ricavati dalla lunghezza; se è ambigua, saltare | 1 | sì, se si salta | `image.js` | |
| `/SMask` senza misure, o di misura diversa | Sfondo nero o immagine assente | S media per le misure diverse | Senza misure: quelle dell'immagine. Diverse: ridimensionare la più piccola | 1 | no | `image.js fillOpacity`; i. 19611 | `smask-*` |
| `/Matte` | Aloni scuri ai bordi | S bassa | Togliere la premoltiplicazione | dopo | no | `image.js undoPreblend` | |
| `/Mask` a intervallo | Sfondo visibile | S bassa | Confronto sui valori grezzi, prima di `/Decode`. Con i JPEG il valore grezzo non c'è: confronto approssimato | 1 | no | `image.js` | |
| `/Mask` senza `/ImageMask` | Maschera ignorata | S bassa | Ignorarla | 1 | nota | `image.js` | |
| `/Decode` troppo corto o lungo | Colori sbagliati | S bassa | Corto: ignorare. Lungo: usare i primi valori | 1 | no | `colorspace.js` | |
| Inline: `EI` nei dati | Immagine tagliata, poi rumore sulla pagina | S media | Vedi caso 13. Con i filtri, meglio far dire al decodificatore dove finisce | 1 | sì, se la fine è incerta | `parser.js findDefaultInlineStreamEnd`; i. 11124, 19494, 8823 | `inline-ei-*` |
| Inline: `EI` attaccato ai dati | Tutto il resto della pagina sparisce | S bassa | Stessa regola, senza pretendere lo spazio prima | 1 | no | i. 10388 | `inline-ei-attaccato` |
| Immagine enorme | Memoria esaurita | S media (mappe, scansioni grandi) | Ridurre mentre si decodifica; oltre il tetto, segnaposto | 1 | sì | `image_resizer.js`, `evaluator.js buildPaintImageXObject` | `immagine-smisurata` |

## Caratteri

**Ordine per trovare il glifo in un TrueType.** Ci si ferma alla prima strada che dà un glifo diverso da 0.

1. Non simbolico con codifica: nome del glifo → Unicode → `cmap` (3,1) o (0,x); poi (1,0) con MacRoman.
2. `cmap` (3,0): il codice, poi `F000` + codice (anche `F100` e `F200`).
3. `cmap` (1,0) con il codice diretto.
4. Tabella `post`, con il nome del glifo.
5. `/ToUnicode` e poi `cmap` Unicode.
6. Il codice come numero del glifo, solo se non c'è nessuna `cmap`. Con avviso.

| Caso | Che cosa si vede | Probabilità | Che cosa facciamo | Tappa | Avviso | Fonte | Prova |
|---|---|---|---|---|---|---|---|
| Font non incorporato | Testo con un altro carattere | D1: 29,4% | Scegliere fra sans, serif e monospazio da nome e flag; grassetto e corsivo dal nome. Avanzamento dal PDF, glifo stretto o allargato se serve | 1 | nota; sì per i simbolici sconosciuti | `evaluator.js translateFont`, `getBaseFontMetrics` | `font-non-incorporato` |
| Symbol e ZapfDingbats non incorporati | Lettere al posto di simboli | S media (elenchi puntati, caselle) | Tabella codice → Unicode propria; ignorare la codifica indicata | 1 | sì, se il simbolo manca | i. 16464 | |
| File del font vuoto, assente o illeggibile | Testo assente | S media | Font di sistema | 1 | sì | `evaluator.js`; i. 15292, 18941 | `font-file-vuoto` |
| Tipo dichiarato sbagliato | Testo assente | S media | Riconoscere il tipo dai primi byte | 1 | no | `fonts.js getFontFileType`; i. 6782, 7598, 9949 | `cff-dichiarato-truetype` |
| TrueType senza `cmap` | Riquadri vuoti | S alta: permesso nei font CID | Ordine qui sopra | 1 | no, salvo il passo 6 | `fonts.js readCmapTable` | `tt-senza-cmap` |
| Font simbolico, o dichiarato male | Testo assente o scambiato | S alta | Ordine qui sopra | 1 | no | `fonts.js checkAndRepair` | `tt-simbolico-*`, `tt-solo-cmap-mac` |
| Mancano `hhea`, `hmtx`, `OS/2`, `name`, `post` | pdf.js passa a un altro font | S media | A noi non servono: basta la larghezza del PDF. Indispensabili solo `glyf`, `loca`, `head`, `maxp` | 1 | no | `checkAndRepair` | `tt-tabelle-mancanti` |
| `loca` corta, disordinata o di formato sbagliato | Glifi mancanti o mescolati | S media | Formato dedotto dalla lunghezza. Intervallo non valido: glifo vuoto. Se è corta e c'è spazio dopo, leggere oltre | 1 | sì, se mancano glifi usati | `fonts.js sanitizeHead`, `sanitizeGlyphLocations`; i. 13425, 14618, 17671 | `tt-loca-corta` |
| Glifo composto circolare | Blocco | S bassa | Profondità massima 10; oltre, vuoto | 1 | sì | `glyf.js pruneCompositeGlyphCycles` | `tt-composto-circolare` |
| CFF con byte prima della testata | Testo assente | S bassa | Cercare la testata nei primi byte | 1 | no | `cff_parser.js parseHeader` | `cff-spostato` |
| CFF con un glifo rotto | Un carattere assente | S media | Glifo vuoto. Limiti: 10 sottoprogrammi annidati, 48 valori in pila (513 in CFF2) | 1 | sì | `cff_parser.js parseCharString` | |
| CFF con `charset`, `FDSelect` o `Private` fuori misura | Glifi scambiati | S bassa | Tenere la parte leggibile; `Private` illeggibile = valori normali | 1 | sì, se incide | `cff_parser.js`; bug 1146106; i. 7625 | |
| Type 1 con `/Length1` e `/Length2` sbagliate | Testo assente | S media | Cercare `eexec`; provare binario ed esadecimale | 1 | no | `type1_font.js`; i. 3928, 5686 | `type1-lunghezze-errate` |
| Type 1 con sezioni ripetute, testata PFB o nomi `RD`/`ND` diversi | Testo assente | S bassa | Accettare; vale il primo blocco di glifi | 1 | no | `type1_parser.js`; i. 14462, 18548 | |
| Codifica assente o sconosciuta | Accenti sbagliati | D1: 7,3% incoerente | Codifica interna del font; per TrueType non simbolico, WinAnsi | 1 | no | `evaluator.js extractDataStructures` | |
| Nomi dei glifi inventati (`g12`, `cid34`, `uni00E8`, `a65`) | Testo copiato sbagliato | S media | `uniXXXX` e `uXXXX` danno Unicode. Gli altri numeri servono solo a trovare il glifo, mai a inventare testo | 1 | come caso 14 | `evaluator.js`; i. 4550, 9655 | |
| `/ToUnicode` assente | Testo illeggibile a ricerca e screen reader | S alta per font CID vecchi | Codifica, nome del glifo, poi `cmap` del font letta al contrario. Se non basta: testo ignoto, mai un carattere a caso | 1 | **sì** | `evaluator.js buildToUnicode` | `cid-senza-tounicode` |
| `/ToUnicode` rovinato o incompleto | Come sopra, in parte | S media | Saltare la sezione rotta, completare dalla codifica. Codici con cifre dispari: zero in testa | 1 | sì, se restano buchi | `cmap.js parseCMap`; i. 8229, 11549, 18099 | `tounicode-rovinato` |
| `/ToUnicode` che mente | Testo copiato senza senso | S bassa | Non si può correggere; se quasi tutto è nell'area privata, trattarlo come assente | dopo | sì | | |
| Larghezze diverse dal font | Lettere sovrapposte se si usa il font | D1: 17,1% | Avanzamento sempre dal PDF; il glifo incorporato non si deforma | 1 | no | `evaluator.js extractWidths` | `larghezze-diverse` |
| `/Widths` assente o corta | Tutto in un punto | S media | Larghezza del font, poi `/MissingWidth`, poi metriche standard | 1 | no | `extractWidths` | `font-senza-larghezze` |
| `/W` malformata | Spazi sbagliati | S bassa | Tenere le voci valide; `/DW` vale 1000 se manca | 1 | no | `extractWidths` | |
| `/CIDToGIDMap` assente, corta o non valida | Glifi scambiati o assenti | D1: 6,1% | Assente = identità. Oltre la fine = glifo mancante | 1 | sì, se il testo usa quei codici | `readCidToGidMap` | `cid-mappa-corta` |
| OpenType con CFF in un font dichiarato TrueType | Testo assente | S bassa | Usare la tabella `CFF ` | 1 | no | `fonts.js` | |
| Mappe CJK predefinite | Testo assente | S media fuori dall'Europa | `Identity-H/V` e mappe incorporate subito; le altre pesano troppo | dopo | **sì** | `cmap.js` | |
| Mappe incorporate ostili | Memoria esaurita | S bassa | Intervalli tenuti come tali, mai espansi | 1 | no | `cmap.js` | |
| Type 3 con `/FontBBox` nulla o falsa | Glifi tagliati | S media | Non usarla per ritagliare | 1 | no | `evaluator.js loadType3Data`; i. 14953, 14999, 19624 | `type3-bbox-vuota` |
| Type 3 che richiama sé stesso | Blocco | S bassa | Interrompere | 1 | sì | `loadType3Data` | `type3-ricorsivo` |
| Type 3 senza un glifo o senza risorse | Carattere assente | S bassa | Vuoto, e si avanza lo stesso. Risorse: quelle della pagina | 1 | sì, per il glifo | `loadType3Data` | |

## Contenuti

| Caso | Che cosa si vede | Probabilità | Che cosa facciamo | Tappa | Avviso | Fonte | Prova |
|---|---|---|---|---|---|---|---|
| Operatore sconosciuto | Di solito niente | S media | Saltarlo e **buttare** i suoi argomenti. Dentro `BX`/`EX` senza avviso | 1 | sì | `evaluator.js EvaluatorPreprocessor.read` (pdf.js li conserva) | `operatore-sconosciuto` |
| Pochi argomenti, o di tipo errato | Forma mancante | S bassa | Saltare il comando | 1 | sì | `read`; bug 1443140 | `argomenti-mancanti` |
| Troppi argomenti | Colore o posizione errati | S bassa | Usare gli ultimi | 1 | no | `read` | `argomenti-in-piu` |
| Contenuto che è solo rumore | Scarabocchi | S bassa | Dopo molti errori di fila, fermare la pagina e tenere ciò che c'è | 1 | sì | `read`; i. 14917 | |
| `q`/`Q` spaiati | Il resto della pagina è spostato | S media | Vedi caso 12 | 1 | no | `evaluator.js`, `display/canvas.js` | `Q-in-eccesso`, `q-non-chiuse-in-form` |
| Comando diviso fra due flussi | Forma mancante | S media | Unire i flussi con uno spazio in mezzo; un flusso mancante si salta | 1 | sì, se manca | `decode_stream.js StreamsSequenceStream` | `contenuti-spezzati` |
| Numeri come `--20`, `2-0`, `.`, `1.2.3` | Posizioni sbagliate | S media | `--20` = -20; un meno in mezzo si ignora; `.` e `-` da soli = 0; il secondo punto chiude il numero | 1 | no | `parser.js Lexer.getNumber`; i. 9252, 15604 | `numeri-malformati` |
| Operatori attaccati | Pagina vuota | S bassa | Una lettera chiude un numero; una parola sconosciuta si prova a dividere in operatori noti | 1 | no | `Lexer.getObj` | `operatori-attaccati` |
| Risorsa mancante | Manca un elemento | S media | Saltare l'elemento, continuare la pagina | 1 | sì | `getOperatorList` | `oggetti-mancanti` |
| Form senza `/Resources` | Testo o immagini assenti | S media: ammesso nei PDF vecchi | Risorse della pagina | 1 | no | `getOperatorList` | `form-senza-risorse` |
| Form ricorsivo | Blocco | S bassa | Interrompere il ciclo | 1 | sì | i. 19800 | `form-ricorsivo` |
| Testo senza `Tf` | Testo assente | S bassa | Saltarlo: la dimensione è ignota | 1 | sì | `evaluator.js ensureStateFont` | `font-mai-impostato` |
| Tracciati dentro `BT`/`ET`, o `ET` assente | Forme assenti | S media | Accettare. Colore e font valgono anche fuori da `BT` | 1 | no | i. 10542 | `tracciato-dentro-BT` |
| Linee di spessore 0 o minore di un pixel | Righe di tabella invisibili | S alta | Disegnare almeno un pixel del dispositivo | 1 | no | `display/canvas.js getScaleForStroking` | |
| Rettangoli senza altezza | Righe di tabella assenti | S media | Tracciarli come linee sottili | 1 | no | `evaluator.js` | |
| Tratteggio non valido | Errore del canvas | S bassa | Scartare i valori non numerici; tutto zero = linea piena | 1 | no | `evaluator.js` | |
| Spazio colore sconosciuto | Colore sbagliato | S bassa | Grigio, RGB o CMYK dal numero di componenti | 1 | sì | `colorspace_utils.js` | `spazio-colore-ignoto` |
| Profilo ICC rovinato | Colore sbagliato | S bassa | Non leggiamo i profili: `/N` e, se coincide, `/Alternate`. Spazio Lab dichiarato come alternativo: rispettarlo | 1 | no | `colorspace_utils.js` | `icc-rovinato` |
| CMYK senza profilo | Tinte più accese che altrove | D2: 58,4% usa CMYK del dispositivo | Formula approssimata più fedele della semplice sottrazione, ricavata da misure nostre | 1 | no | `colorspace.js DeviceCmykCS` | `jpeg-cmyk-adobe` |
| `Indexed` con tabella corta | Colori mancanti | S bassa | Voci mancanti = nero; indice riportato nei limiti | 1 | no | `colorspace.js` | |
| Sfumatura senza funzione o con dominio non valido | Sfondo assente | S bassa | Dominio errato: 0-1. Senza funzione: saltare | 1 | sì, se si salta | `pattern.js` | `sfumatura-senza-funzione` |
| Motivo con passo zero o riquadro vuoto | Blocco o niente | S bassa | Passo zero: misura del riquadro. Riquadro vuoto: saltare | 1 | sì, se si salta | `evaluator.js` | |
| Metodo di fusione sconosciuto o in elenco | Effetto mancante | S bassa | Il primo conosciuto, altrimenti `Normal` | 1 | sì, se sconosciuto | i. 11279 | |
| Maschera di luminosità senza `/BC` | Parti che appaiono o spariscono | S media | Sfondo nero | 1 | no | `evaluator.js` | `maschera-luminosita-senza-sfondo` |
| Errore a metà pagina | Pagina vuota | S media | Tenere tutto ciò che è già disegnato | 1 | **sì** | `getOperatorList` | `flate-troncato` |

## Password, moduli e annotazioni

| Caso | Che cosa si vede | Probabilità | Che cosa facciamo | Tappa | Avviso | Fonte | Prova |
|---|---|---|---|---|---|---|---|
| Protetto solo contro le modifiche | Richiesta di password inutile | S alta | Provare prima la password vuota | 1 | no; dire che è protetto quando si modifica | `crypto.js CipherTransformFactory` | `password-vuota-rc4` |
| Serve una password | Richiesta | D3: almeno 4.295 su 7,9 milioni | Chiederla; provarla come utente e come proprietario | 1 | richiesta | `crypto.js` | `password-aes128` |
| `/CFM` incoerente con `/V` 5 | Pagina vuota | S bassa | Con `V` 5 è sempre AES-256 | 1 | no | bug 2046659 | `password-aes256-cfm-errato` |
| `/Length` della chiave assente o in byte | Password rifiutata | S bassa | Assente = 40 bit, o quella del filtro. Sotto 40 = byte | 1 | no | `crypto.js`; i. 19484 | |
| `/ID` assente | Password rifiutata | D1: 9,3% senza ID (cifrati e non) | Considerarlo vuoto | 1 | no | `crypto.js` | |
| Doppia decifratura | Testo rovinato | S media, se si sbaglia | Non decifrare: il dizionario `/Encrypt`, gli xref a flusso e le stringhe dentro gli `/ObjStm` | 1 | no | i. 7665 | |
| Password con accenti | Password rifiutata | S bassa | R6: normalizzare e poi provare il testo com'è. R2-4: PDFDocEncoding, poi UTF-8 | 1 | no | `crypto.js` | |
| Cifratura a certificato | Non si apre | S bassa | Dire perché | mai | **sì** | `crypto.js` | |
| Annotazioni in generale | Mancano note e moduli | S alta | In tappa 1 solo l'avviso, come da piano | dopo | sì | `annotation.js` | |
| Annotazione senza `/AP` | Nota invisibile | S media; D1: aspetti non validi 1,1% | Disegnare i tipi semplici: evidenziazione, sottolineatura, linea, riquadro, ellisse, penna | dopo | sì, per gli altri | `annotation.js` | `annotazione-senza-aspetto` |
| Campo con valore ma senza aspetto | Il campo sembra vuoto | S media | Disegnare il valore con `/DA`; se `/DA` manca, Helvetica a misura automatica | dopo | no | `annotation.js WidgetAnnotation` | `campo-senza-aspetto` |
| Casella con aspetti ma senza `/AS` | Stato incerto | S bassa | Non disegnare nessuno dei due | dopo | no | `annotation.js setAppearance` | `casella-senza-as` |
| Riferimenti rotti in `/Annots` | Errore | S bassa | Saltare quella annotazione | dopo | no | `annotation.js` | `annotazione-senza-aspetto` |
| XFA dinamico | «Attendere, prego» al posto del modulo | S bassa (moduli della pubblica amministrazione) | Dire che il modulo richiede Acrobat | 1 avviso, supporto mai | **sì** | `xfa/` | |

## Limiti contro i file ostili

pdf.js ha limiti sparsi (mappe, CFF, immagini), ma nessun tetto generale ai byte decompressi. I limiti del piano vanno bene, con queste aggiunte.

| Limite | Valore proposto | Perché | Prova |
|---|---|---|---|
| Byte decompressi | 256 MB per flusso (piano). **Aggiungere 64 MB per i contenuti di una pagina e 1 GB per documento** | Cento flussi da 200 MB passano ogni limite per singolo flusso | `bomba-flate` |
| Pixel | 100 milioni per immagine; la somma in memoria non oltre 400 MB | Un'immagine al limite occupa già 400 MB in RGBA: oltre i 16 milioni va ridotta durante la decodifica | `immagine-smisurata` |
| Canvas della pagina | 16 milioni di pixel: ridurre la scala | `/MediaBox` enorme | `pagina-smisurata` |
| Annidamento | 100 per gli oggetti, 20 per i form, 10 per glifi e sottoprogrammi | La pila di JavaScript finisce. Oltre il limite si salta fino alla chiusura, senza perdere il resto | `array-annidati` |
| `q` aperti | Pila nostra; oltre 1.000 si conta soltanto | pdf.js non ha finito in 20 secondi | `q-mezzo-milione` |
| Voci dell'indice | `/Size` mai usata per riservare memoria; `/W` con somma 0 rifiutata | PDFKit resta fermo 12 secondi | `xref-flusso-w-assurdo` |
| Tempo | Cedere ogni 12 ms (piano); pulsante per fermare dopo 5 secondi; tetto complessivo per pagina di 60 secondi | Nessun worker da chiudere | |
| Ricostruzione | Una sola, in un'unica passata | Più passate su un file di 200 MB bloccano l'app | |

JavaScript, azioni di avvio e file allegati non si eseguono e non si aprono mai.

## Verifiche fatte

**Il generatore.** `node ufficio/prove/pdf-strani/genera.mjs CARTELLA` crea 106 PDF e `elenco.json`. Per ogni file controlla sui byte che il difetto ci sia (a volte solo in parte) e, se manca, esce con errore. Due esecuzioni danno file identici. 102 casi riguardano la tappa 1; gli altri sono le tre annotazioni e `jpeg-cmyk-senza-decode`, che nella tappa 1 deve dare un segnaposto con avviso. Otto non hanno difetti e servono da confronto: se falliscono, il guasto è nel motore.

**I lettori**, il 16 dicembre 2026. Confronto di numero di pagine, colore di alcuni punti e, dove previsto, testo e misure.

| Lettore | Come atteso |
|---|---|
| pdf.js 6.5.438 in Chrome 159 | 96 su 106 |
| PDFKit di macOS 26.6.2 (pagine e pixel) | 87 su 106 |
| Almeno uno dei due | 101 su 106 |

PDFKit non restituisce testo con i nostri piccoli font, nemmeno con quelli sani: il testo atteso è quindi verificato solo con pdf.js.

**Cinque casi non confermati da nessun lettore.** L'atteso è una nostra scelta:

- `xref-flusso-rovinato` e `xref-flusso-w-assurdo`: entrambi li rifiutano. Gli oggetti compressi però sono sani e recuperabili.
- `troncato-senza-trailer`: entrambi lo rifiutano. Le prime due pagine sono intere.
- `pagine-circolari`: entrambi dicono 2 pagine, credendo a `/Count`. Noi ne vogliamo 1.
- `pagina-mancante`: pdf.js toglie la pagina; PDFKit ne conta 3, ma la terza è bianca. Noi vogliamo quella vuota al secondo posto.

**Cinque casi in cui pdf.js sbaglia e PDFKit no:** `xref-ibrida`, `inline-ei-ingannevole`, `tt-simbolico-dichiarato-normale`, `array-annidati`, `q-mezzo-milione`.

**Non verificato:**

- il campo `avviso`: nessun lettore lo espone, è una nostra scelta;
- il valore mostrato in `campo-senza-aspetto`: si controlla solo che la pagina si disegni;
- Acrobat, Firefox, Safari e Windows: non provati;
- i casi delle tabelle senza nome di prova: descritti da codice e issue di pdf.js o dalla norma, non riprodotti.

**`DecompressionStream` con 200.000 byte:**

| Dati | Chrome 159 | Node 22.5 |
|---|---|---|
| Sani | bene | bene |
| Uno o due byte in coda | errore; letti in blocco arrivano 131.072 byte | bene |
| Checksum errato | errore; da 131.072 a 200.000 byte secondo la grandezza dei blocchi | errore |
| Troncati a metà | errore, dopo aver consegnato 83.331 byte | errore |

**JPEG con `createImageBitmap`, Chrome 159:** CMYK invertito giusto; CMYK diretto nero, con o senza marcatore Adobe, e così YCCK diretto; RGB senza marcatore sbagliato, giusto dopo averlo aggiunto; troncato rifiutato, letto dopo aver aggiunto `FF D9`; byte iniziali: rifiutato; EXIF applicato anche con `imageOrientation: 'none'`.

## Fonti dei dati

Le percentuali D1 vengono da una validazione PDF/A, molto severa: dicono quanti file non sono conformi, non quanti si vedono male. Vanno lette come limite massimo.

- **D1:** [Govdocs Selected](https://bitsgalore.org/2014/01/27/identification-pdf-preservation-risks-analysis-govdocs-selected-corpus), circa 15.000 PDF pubblici statunitensi, in gran parte precedenti al 2010.
- **D2:** [BFO, conversione in PDF/A](https://bfo.com/blog/2021/10/07/pdf_a_at_scale_analysis_of_a_mass_conversion/), 15.083 file della stessa famiglia; 4 irrecuperabili.
- **D3:** [CC-MAIN-2021-31](https://digitalcorpora.org/corpora/file-corpora/cc-main-2021-31-pdf-untruncated/cc-main-2021-31-pdf-untruncated-metadata/), circa 7,9 milioni di PDF dal web; `pdfinfo` ne legge il 99,5%. Leggere le informazioni non vuol dire disegnare bene.

Non ho trovato dati recenti sulla frequenza dei difetti che si vedono sullo schermo. Per l'obiettivo «9 PDF su 10» conta quindi di più la raccolta di prova del compito 11.
