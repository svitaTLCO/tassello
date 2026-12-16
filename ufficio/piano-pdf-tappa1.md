# Motore PDF, tappa 1 (fondamenta): piano di realizzazione

> **Per chi esegue con agenti:** usare superpowers:subagent-driven-development oppure superpowers:executing-plans, un compito alla volta. I passi usano le caselle `- [ ]`.

**Obiettivo:** leggere un PDF e disegnarne le pagine su un canvas con codice nostro, misurando fedeltà e peso.

**Architettura:** quattro sorgenti senza interfaccia (nucleo, filtri, caratteri, disegno) uniti da `ufficio/build.py`. Nucleo, filtri e caratteri sono funzioni pure provate in node; il disegno riceve un contesto canvas, che in node è un registratore di chiamate. Una pagina di prova, fuori dal prodotto, mostra i PDF veri.

**Tecnologie:** JavaScript del browser, Python 3.8+ per la build, node 22 per le prove. Nessuna dipendenza.

**Progetto:** `ufficio/progetto-pdf.md`. Va letto insieme a questo piano.

## Vincoli generali

- Il motore si scrive dalla specifica ISO 32000; non si copia né si traduce pdf.js.
- La CSP di `01-head.html` non cambia: niente worker da blob, niente WebAssembly, niente `eval`.
- Peso di questa tappa: al massimo 170 kB di sorgente per i quattro file (la stima è 160).
- Nessun codice contenuto nel PDF viene eseguito.
- Ciò che il motore non conosce produce un avviso, mai un errore silenzioso.
- Nomi di primo livello con prefisso `pdf` o `Pdf`: la build si ferma sui doppioni. Commenti in italiano, stile dei file vicini.
- Le prove non contengono PDF di altri né dati personali.
- Si lavora sul ramo `pdf-motore`, in una cartella di lavoro separata: la sessione di studio usa quella principale. `docs/` non si tocca.

Limiti contro i file ostili (costante `PDF_LIMITS`): profondità degli oggetti 100; flusso decompresso 256 MB; immagine 100 milioni di pixel; canvas 16 milioni di pixel; annidamento dei form 20; un milione di operatori per pagina. I valori si possono abbassare all'apertura (`pdfOpen(bytes, {limits})`), per i dispositivi con poca memoria.

## Attenzione a

Casi che il progetto sottintende e che è facile dimenticare. Ognuno ha la sua prova nel compito indicato.

1. **Flusso Flate troncato:** si mostra ciò che si è letto, con avviso (compito 2).
2. **Indice (xref) con posizioni sbagliate:** il file si apre lo stesso, ricostruendolo (compito 3).
3. **Password vuota:** il file protetto solo contro le modifiche si apre senza chiedere nulla (compito 4).
4. **Font incorporato illeggibile:** il testo resta visibile con un carattere di sistema, con avviso (compito 6).
5. **Pagina ruotata o con CropBox che non parte da zero:** si vede dritta e intera (compito 7).

## File

| File | Compito |
|---|---|
| `ufficio/src/14-pdf-core.js` | oggetti, lettura, xref, riparazione, pagine, password |
| `ufficio/src/14b-pdf-filters.js` | filtri dei flussi |
| `ufficio/src/14c-pdf-fonts.js` | contorni, codifiche, larghezze |
| `ufficio/src/14d-pdf-render.js` | interprete, colori, immagini, sfumature |
| `ufficio/build.py` | i quattro file in `ORDER`, dopo `13p-page-measure.js` |
| `ufficio/prove/pdf-base.mjs` | carica i sorgenti, crea PDF in memoria, confronta |
| `ufficio/prove/pdf-*.mjs` | una prova per compito |
| `ufficio/prove/pdf-pagina.mjs` | genera la pagina di prova |
| `.github/workflows/prove.yml` | esegue le prove |

---

### Compito 1: oggetti e lettura

**File:** crea `14-pdf-core.js`, `prove/pdf-base.mjs`, `prove/pdf-oggetti.mjs`; modifica `build.py`, `prove.yml`.

**Produce:**
- `class PdfName{name}`, `class PdfRef{num,gen}`, `class PdfStr{bytes}`, `class PdfDict{map}` con `get(chiave)`, `class PdfStream{dict,bytes}`. Numeri, booleani, `null` e array sono quelli di JavaScript.
- `class PdfLexer(bytes,pos=0)` con `pos` e `next()`: un oggetto, oppure `PdfOp{op}` per una parola chiave, oppure `PDF_EOF`.
- `pdfText(PdfStr) -> string`: UTF-16 con BOM, UTF-8 con BOM, altrimenti PDFDocEncoding.
- `PDF_LIMITS`.
- In `pdf-base.mjs`: `load(nomi) -> oggetto con le funzioni`, `test(nome, fn)`, `eq(a,b)`, `makePdf(oggetti, opzioni) -> Uint8Array`. A fine file una prova fallita dà codice di uscita 1.

- [ ] Scrivi `pdf-oggetti.mjs`:

```js
test('numeri', () => eq(all('12 -3.5 .25 +7 4.'), [12, -3.5, .25, 7, 4]));
test('nome con #', () => eq(one('/A#20B').name, 'A B'));
test('stringa con parentesi e ottali', () => eq(txt('(a(b)\\051\\n)'), 'a(b))\n'));
test('esadecimale dispari', () => eq([...one('<414>').bytes], [0x41, 0x40]));
test('riferimento', () => { const d = one('<</K 3 0 R/N 3>>'); eq(d.get('K').num, 3); eq(d.get('N'), 3); });
test('commento', () => eq(all('1 % due\n3'), [1, 3]));
test('dizionario non chiuso', () => eq(one('<</A 1').get('A'), 1));
test('troppo profondo', () => throws(() => one('['.repeat(5000)), /profond/));
test('testo UTF-16', () => eq(pdfText(one('<FEFF00E8>')), 'è'));
```

- [ ] Esegui `node ufficio/prove/pdf-oggetti.mjs`: deve fallire perché manca `PdfLexer`.
- [ ] Scrivi le classi e il lettore. I riferimenti si riconoscono guardando avanti due elementi.
- [ ] Riesegui: tutte riuscite. Aggiungi la prova a `prove.yml`.
- [ ] Esegui `python3 ufficio/build.py --prova <cartella temporanea>`: build riuscita, nessun nome doppio.
- [ ] Commit: `Motore PDF: oggetti e lettura`.

### Compito 2: filtri di base

**File:** crea `14b-pdf-filters.js`, `prove/pdf-filtri.mjs`.

**Produce:**
- `async pdfDecode(stream, warn, stopAtImage=false) -> {bytes, image}`: applica la catena `Filter`/`DecodeParms`. `image` è `null` oppure `{kind:'jpeg'|'jpx'|'ccitt'|'jbig2', parms}` quando la catena arriva a un filtro d'immagine.
- `pdfInflate(bytes) -> {bytes, ok}`: decompressore nostro, di riserva, che restituisce anche un risultato parziale.
- `pdfLzw`, `pdfAscii85`, `pdfAsciiHex`, `pdfRunLength`, `pdfPredictor(bytes, parms)`: da `Uint8Array` a `Uint8Array`.

`warn(codice, dettaglio)` è il canale unico degli avvisi. Codici di questo compito: `flusso-troncato`, `filtro-sconosciuto`, `flusso-troppo-grande`.

- [ ] Scrivi le prove: andata e ritorno Flate con `node:zlib`; predittore 2 a 8 bit e PNG con tutti i cinque tipi di riga; ASCII85 con `z` e fine `~>`; LZW con `EarlyChange` 0 e 1; due filtri in catena; abbreviazioni `Fl`, `AHx`, `A85`, `LZW`, `RL`, `CCF`, `DCT`. E i casi rovinati:

```js
test('Flate troncato', async () => {
  const r = await decode(zlib.deflateSync(testo).subarray(0, -40));
  ok(r.bytes.length > 0 && testo.startsWith(latin(r.bytes)));
  eq(r.warnings, ['flusso-troncato']);
});
test('checksum errato', async () => { const z = zlib.deflateSync(testo); z[z.length - 1] ^= 255; eq(latin((await decode(z)).bytes), testo); });
test('byte in più in coda', async () => eq(latin((await decode(Buffer.concat([zlib.deflateSync(testo), Buffer.from('\r\n')]))).bytes), testo));
test('bomba', async () => eq((await decode(bomba)).warnings, ['flusso-troppo-grande']));
```

La prova `bomba` abbassa `PDF_LIMITS.stream` a 1 MB.

- [ ] Esegui `node ufficio/prove/pdf-filtri.mjs`: fallisce.
- [ ] Realizza. Prima `DecompressionStream('deflate')`, letto a pezzi e fermato al limite; se dà errore, `pdfInflate` dall'inizio.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: filtri di base`.

### Compito 3: documento, xref e riparazione

**File:** modifica `14-pdf-core.js`; crea `prove/pdf-documento.mjs`.

**Usa:** `PdfLexer`, `pdfDecode`.

**Produce:**
- `async pdfOpen(bytes, {password='', limits={}}={}) -> PdfDoc`. Errori con `code`: `non-pdf`, `password`, `senza-pagine`, `cifratura-non-disponibile` (manca `crypto.subtle`, per esempio su `http` non locale).
- `PdfDoc`: `bytes`, `trailer`, `warnings` (array di `{code, detail, page}`), `warn(code, detail)`, `async get(x)` che segue i riferimenti, `async key(dict, ...nomi)`, `async stream(x) -> Uint8Array`, `pages`.
- Ogni pagina: `{ref, dict, box:[x0,y0,x1,y1], rotate, resources}`, con i valori ereditati già risolti. `box` è CropBox intersecata con MediaBox e normalizzata; se manca, A4. `rotate` vale 0, 90, 180 o 270.

- [ ] Scrivi le prove con `makePdf`: xref a tabella; xref a flusso con oggetti compressi; file ibrido (`XRefStm`); due aggiornamenti incrementali con `Prev`; linearizzato; valori ereditati; e i rovinati:

```js
for (const [nome, rovina] of Object.entries({ startxrefErrato, posizioniSpostate, xrefMancante, rumoreInTesta, lengthErrata, senzaTrailer }))
  test('riparazione: ' + nome, async () => {
    const d = await pdfOpen(rovina(buono)); eq(d.pages.length, 3);
    eq(latin(await d.stream(d.pages[2].dict.get('Contents'))).includes('terza'), true);
  });
test('Prev circolare', async () => eq((await pdfOpen(prevCircolare)).pages.length, 1));
test('Kids circolare', async () => eq((await pdfOpen(kidsCircolare)).pages.length, 1));
test('oggetto mancante è null', async () => eq(await doc.get(new PdfRef(999, 0)), null));
test('non è un PDF', () => rejects(pdfOpen(bytes('ciao')), 'non-pdf'));
```

- [ ] Esegui: fallisce.
- [ ] Realizza. Si controlla che a ogni posizione ci sia `num gen obj`; se no, si ricostruisce una sola volta scorrendo il file, e vince l'ultima definizione. `Length` vale solo se dopo c'è `endstream`, altrimenti si cerca `endstream`. Avviso: `file-riparato`.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: documento, xref e riparazione`.

### Compito 4: password

**File:** modifica `14-pdf-core.js`; crea `prove/pdf-password.mjs`.

**Usa:** `pdfOpen`, `PdfDoc`.

**Produce:** `PdfDoc.encrypted` (booleano), `PdfDoc.canEdit` (booleano, dai bit di `P`; vero con la password del proprietario), `pdfMd5(bytes)`, `pdfRc4(chiave, bytes)`.

- [ ] Scrivi le prove. Vettori noti: `pdfMd5('')` = `d41d8cd98f00b204e9800998ecf8427e`; RC4 con chiave `Key` e testo `Plaintext` = `bbf316e8d940af0ad3`. PDF cifrati creati nella prova con `node:crypto`, per RC4 a 40 e 128 bit, AES-128 (V4) e AES-256 (V5, R6): password giusta, errata (`code` uguale a `password`), vuota. Inoltre `Identity` nei crypt filter, `EncryptMetadata false` e stringhe dentro gli oggetti compressi, che non si decifrano una seconda volta. Senza `crypto.subtle` un file AES dà `cifratura-non-disponibile`, mentre un file non cifrato si apre.
- [ ] Esegui: fallisce.
- [ ] Realizza con `crypto.subtle` per AES e SHA. Verifica che `crypto.subtle` ci sia anche con il file aperto da `file://` in Chrome; se lì manca, fermati e segnalalo.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: file con password`.

### Compito 5: contorni dei caratteri

**File:** crea `14c-pdf-fonts.js`, `prove/pdf-contorni.mjs`. Parte dal codice di `grafica/src/07k-draw-font.js`, copiato e adattato.

**Produce:** `pdfFontFile(bytes, tipo) -> PdfFace`, con `tipo` `'truetype'`, `'cff'`, `'type1'` o `'opentype'`.
`PdfFace`: `{kind, matrix, glyphCount, byName(nome)->gid|-1, byCid(cid)->gid, cmap(piattaforma, codifica)->fn|null, builtin: Map codice->gid, glyph(gid)->comandi M/L/C/Z, adv(gid)}`.

- [ ] Scrivi le prove con piccoli font costruiti nella prova: TrueType con glifo semplice e composto; TrueType senza `cmap`, `name` e `OS/2`; CFF nudo con charset e codifica propri; CFF CID con FDSelect; Type 1 con `eexec` binario ed esadecimale, `lenIV` diverso da 4, `seac`, `flex` e `hint replacement`; glifo composto che richiama sé stesso, che deve finire; tabella troncata, che dà un glifo vuoto e non un errore.
- [ ] Esegui: fallisce.
- [ ] Realizza. Rispetto a Grafica: niente GPOS, `kern` e raccolte; `cmap` e `name` facoltative; `cmap` anche nei formati 0 e 6; CFF senza involucro OpenType.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: contorni dei caratteri`.

### Compito 6: codifiche e testo

**File:** modifica `14c-pdf-fonts.js`; crea `prove/pdf-codifiche.mjs`.

**Usa:** `pdfFontFile`, `PdfDoc`.

**Produce:** `async pdfFont(doc, dict) -> PdfFont`.
`PdfFont`: `{decode(PdfStr)->[{code, width, gid, text, space}], face, css, vertical, type3}`. `width` è in millesimi di em; `space` è vero solo per il codice a un byte 32; `css` è il carattere di sistema quando `face` è `null`; `text` viene da `ToUnicode`, poi dalla codifica, poi dal nome del glifo.

- [ ] Scrivi le prove: `WinAnsi`, `MacRoman` e `Standard` con `Differences`; nomi `uni00E8` e `u1F600`; TrueType simbolico con cmap (3,0) a base `0xF000` e (1,0); `Identity-H` con `CIDToGIDMap` a flusso; `W` nelle due forme e `DW`; `ToUnicode` con `bfchar`, `bfrange` e legature (`fi` dà due lettere); i 14 font standard con le loro larghezze. E:

```js
test('font rovinato', async () => {
  const f = await pdfFont(doc, fontConFile(rumore));
  eq(f.face, null); ok(f.css); eq(f.decode(str('A'))[0].text, 'A');
  eq(codici(doc), ['font-illeggibile']);
});
test('mappa CJK predefinita', async () => { await pdfFont(doc, conEncoding('90ms-RKSJ-H')); eq(codici(doc), ['mappa-non-supportata']); });
```

- [ ] Esegui: fallisce.
- [ ] Realizza. Nomi dei glifi: solo latino, greco, cirillico, punteggiatura, simboli matematici e legature, al massimo 12 kB.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: codifiche e testo`.

### Compito 7: interprete, tracciati e testo

**File:** crea `14d-pdf-render.js`, `prove/pdf-disegno.mjs`.

**Usa:** `PdfLexer`, `PdfDoc`, `pdfFont`.

**Produce:**
- `pdfViewport(page, scale) -> {w, h, matrix}`, con la rotazione già applicata.
- `async pdfRender(doc, page, ctx, {scale=1, signal=null, makePath, makeCanvas, yieldMs=12}={}) -> {warnings, texts}`. `texts` è un elenco di `{text, matrix, width}` nell'ordine di disegno, per la tappa 2. Cede il controllo al browser ogni `yieldMs` e si ferma con `signal`. Se la pagina ha `Annots`, dà l'avviso `annotazioni`.
- `async pdfColorSpace(doc, oggetto, risorse) -> {n, rgb(componenti)->[r,g,b], initial}` per Gray, RGB, CMYK, CalGray, CalRGB, Lab, ICCBased (dal numero di componenti), Indexed, Separation, DeviceN.
- `async pdfFunction(doc, oggetto) -> fn(array)->array`, tipi 0, 2, 3 e 4.

- [ ] Scrivi le prove con un contesto che registra le chiamate: rettangolo, curve `v` e `y`, riempimento pari-dispari, `W n`, tratteggio, `cm` annidati; testo con `Tc`, `Tw`, `Tz`, `TL`, `Ts`, `TJ`, `'` e `"`; modi 0-7, con il 3 che non disegna ma entra in `texts`; Type 3; form con `Matrix` e `BBox`; CMYK nero = `[0,0,0]`; una funzione di tipo 4. E:

```js
for (const r of [0, 90, 180, 270]) test('rotazione ' + r, () => {
  const p = { box: [50, 100, 250, 500], rotate: r }, v = pdfViewport(p, 1);
  eq([v.w, v.h], r % 180 ? [400, 200] : [200, 400]);
  eq(limiti(v.matrix, p.box), [0, 0, v.w, v.h]);
});
test('Q di troppo e q mai chiusi', async () => { const c = await disegna('Q Q q q 0 0 10 10 re f'); eq(c.fills.length, 1); eq(c.depth, 0); });
test('operatore sconosciuto', async () => eq((await disegna('1 2 boh 0 0 10 10 re f')).warnings, ['operatore-sconosciuto']));
test('form che richiama sé stesso', async () => ok((await disegna('/Io Do')).warnings.includes('annidamento')));
```

- [ ] Esegui: fallisce.
- [ ] Realizza con una tabella operatore → funzione. I glifi si tengono in memoria per font e `gid`. Un operatore con pochi argomenti si salta con avviso.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: tracciati e testo`.

### Compito 8: immagini, CCITT e JBIG2

**File:** modifica `14b-pdf-filters.js` e `14d-pdf-render.js`; crea `prove/pdf-immagini.mjs`.

**Usa:** `pdfDecode`, `pdfColorSpace`.

**Produce:** `pdfCcitt(bytes, parms) -> Uint8Array`, `pdfJbig2(bytes, globali) -> Uint8Array`, `async pdfImage(doc, stream, risorse, opzioni) -> {w, h, rgba}|{bitmap}|null`.

- [ ] Scrivi le prove: 1, 2, 4, 8 e 16 bit; `Decode` invertito; Indexed; `ImageMask` con il colore corrente; `SMask` di misura diversa; `Mask` a intervallo di colori; immagine inline con `EI` nei dati; CCITT gruppo 4 e gruppo 3 a una e due dimensioni; JBIG2 con regione generica, simboli e testo, usando i dati dell'allegato H di ITU-T T.88; `jpx` che dà `null` e l'avviso `jpeg2000`; immagine oltre il limite che dà `immagine-troppo-grande`.
- [ ] Esegui: fallisce.
- [ ] Realizza. I JPEG passano da `createImageBitmap`. Per i JPEG CMYK e YCCK si confronta il risultato di Chrome con un lettore di riferimento: se i colori sono invertiti si corregge, e se non basta si dà un avviso.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: immagini`.

### Compito 9: sfumature, motivi e trasparenze

**File:** modifica `14d-pdf-render.js`; crea `prove/pdf-effetti.mjs`.

**Usa:** `pdfFunction`, `pdfColorSpace`, `pdfRender`.

**Produce:** sfumature di tipo 1-7, motivi a piastrelle, `ExtGState` (`ca`, `CA`, `BM`, `SMask`), gruppi di trasparenza, contenuti facoltativi spenti (`OC`).

- [ ] Scrivi le prove: assiale con `Extend`; radiale; funzione a tratti con almeno tre fermate; motivo colorato e non; `ca` applicata una volta sola al gruppo; i 16 metodi di fusione tradotti nei nomi canvas; maschera di luminosità; livello spento non disegnato; sovrastampa ignorata con avviso `sovrastampa`.
- [ ] Esegui: fallisce.
- [ ] Realizza. Gruppi e maschere usano un canvas d'appoggio limitato all'area visibile. Le maglie (tipi 4-7) si disegnano a triangoli.
- [ ] Riesegui: riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: sfumature e trasparenze`.

### Compito 10: PDF strani o rovinati

**File:** crea `prove/pdf-strani.mjs`; modifica i quattro sorgenti dove serve.

**Usa:** `ufficio/studio-pdf-strani.md` e `ufficio/prove/pdf-strani/genera.mjs`, prodotti dalla sessione parallela. Se non sono pronti, questo compito aspetta e il compito 11 può cominciare.

- [ ] Leggi i 15 casi principali e segna quelli già coperti dai compiti 1-9.
- [ ] Scrivi `pdf-strani.mjs`: genera i PDF, li apre, disegna la prima pagina sul contesto registratore e confronta con l'elenco JSON dei risultati attesi.
- [ ] Esegui e correggi un caso per volta. Un caso che non si corregge deve almeno dare un avviso.
- [ ] Tutte riuscite. Aggiungi a `prove.yml`. Commit: `Motore PDF: file strani o rovinati`.

### Compito 11: pagina di prova e verdetto

**File:** crea `prove/pdf-pagina.mjs` e `ufficio/esito-pdf-tappa1.md`.

**Produce:** `node ufficio/prove/pdf-pagina.mjs <cartella>` scrive `pdf-prova.html`, con i quattro sorgenti, la CSP di `01-head.html`, la scelta del file, le pagine, gli avvisi e i tempi. Non entra nella build.

- [ ] Scrivi il generatore e apri la pagina da `file://` in Chrome: non deve esserci nessun errore CSP.
- [ ] Prepara almeno 20 PDF generati da noi: Word o LibreOffice, Chrome, LaTeX, scansione, modulo, password, rovinati. Se un programma manca, scrivilo nell'esito.
- [ ] Confronta ogni pagina con un altro lettore e registra: uguale, differenza segnalata, differenza taciuta.
- [ ] Misura i byte dei quattro sorgenti, la dimensione della build di prova, il tempo della prima pagina e il blocco più lungo dell'interfaccia.
- [ ] Scrivi l'esito. **Si prosegue se:** almeno 9 PDF su 10 senza differenze evidenti, nessuna differenza taciuta, sorgenti entro 170 kB. Altrimenti si decide con l'utente.
- [ ] Commit: `Motore PDF: esito della tappa 1`.

## Ordine

1 → 2 → 3 → 4. Il compito 5 dipende solo da 1. Poi 6 → 7 → 8 e 9 → 10 → 11.

## Fuori da questa tappa

Interfaccia in Ufficio, ricerca, tag, moduli, annotazioni e scrittura: tappe 2-5, ognuna con il suo piano. Le annotazioni già presenti nel PDF non si disegnano ancora: la pagina di prova le segnala con l'avviso `annotazioni`.
