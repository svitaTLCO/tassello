# Motore PDF completo: decodifica totale, velocità, nessun difetto rimandato

Continua la [tappa 1](piano-pdf-tappa1.md) e viene prima della tappa 2. Lo ha chiesto l'utente il 16 dicembre 2026, dopo il riesame della tappa 1.

## Regole

- Tutto gira in locale: `./prove.sh`. Niente prove su GitHub.
- La velocità e il risultato contano più della leggibilità del codice.
- Nessun difetto conosciuto si rimanda: si corregge, oppure si spiega perché la specifica non lo chiede.
- Codice nostro, dagli standard (ISO 32000, T.81, T.800, T.88, T.6, ICC.1). Nessun codice copiato o tradotto da altri.
- Ogni parte ha anche prove con file ostili e con più pagine, viste fallire prima.
- Tetti: motore 270 kB (erano 230; alzato per difese e velocità), Ufficio intero 1,85 MB (era 1,75; alzato dall'utente il 17 dicembre 2026, a metà della tappa 2).

## Lavori

| N. | Lavoro | È finito quando |
|---|---|---|
| 1 | Raccolta con programmi veri: LibreOffice (Linux e Windows), LaTeX, Ghostscript, Cairo, Inkscape, ReportLab, OCRmyPDF, Edge, Firefox, Word | ogni PDF è confrontato con macOS, Poppler e MuPDF |
| 2 | JPEG: base, esteso, progressivo, 8 e 12 bit, da 1 a 4 componenti | i byte coincidono con libjpeg entro 2 livelli |
| 3 | JPEG 2000 parte 1 completa, con tavolozze, canali, trasparenza | i punti coincidono con OpenJPEG (5/3 esatto, 9/7 entro 1) |
| 4 | JBIG2: chiariti i due casi dubbi, modelli estesi | coincide con jbig2dec e con macOS |
| 5 | Colore: profili ICC, CalRGB, CalGray, spazi predefiniti, profilo di uscita | entro 3 livelli da LittleCMS |
| 6 | Trasparenze: gruppi knockout, Matte, funzioni di trasferimento, SMaskInData, AIS | confronto con MuPDF e Poppler |
| 7 | Voci rare: UserUnit, VE, W2, MacExpert, codifiche asiatiche, aspetto delle annotazioni | nessuna voce ignorata senza avviso |
| 8 | Difetti minori della tappa 1 | una prova ciascuno |
| 9 | Velocità: profilo, percorsi veloci, blocchi sotto i 16 ms | misure prima e dopo nell'esito |
| 10 | Browser: Chrome, Safari, Firefox, Edge | stessi risultati |
| 11 | Revisioni indipendenti: sicurezza, prestazioni, usabilità, conformità | nessun rilievo aperto |
