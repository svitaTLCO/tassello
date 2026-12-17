# PDF, motore completo: esito

Prove del 16 e 17 dicembre 2026, tutte in locale su un Mac. Sostituisce l'esito della tappa 1 e chiude il [piano del motore completo](piano-pdf-completo.md).

**Il motore legge tutti i tipi di immagine, colore e trasparenza previsti dalla norma, con le eccezioni elencate sotto.** Le quattro revisioni indipendenti (conformità, usabilità, sicurezza, prestazioni) non hanno rilievi aperti, salvo i limiti accettati qui sotto.

| Criterio | Limite | Misurato |
|---|---|---|
| Prove automatiche del motore | tutte | 759 su 759, con `./prove.sh` |
| Peso dei sorgenti senza commenti | 270 kB | 267.305 byte |
| Ufficio intero | 1,75 MB | 1.644.884 byte |
| File pubblici aperti in Chrome | nessun blocco | 1.132 su 1.132 arrivano in fondo |
| File costruiti per bloccare il programma | nessuna scheda chiusa | 49 su 49 in Chrome; il più lento 6,6 s |

Il tetto del motore era 230 kB nel piano. È salito a 270 per le difese contro i file ostili e per le strade veloci.

## Confronto con altri lettori

Ogni pagina è confrontata con macOS, PDFium, MuPDF e Poppler su quadretti di 8 × 8 punti. Un quadretto è diverso se il colore medio cambia di oltre 32 livelli su 255. Conta la distanza dal lettore più vicino.

| Prima pagina di 1.114 file | File |
|---|---|
| Fino all'1% di quadretti diversi | 1.077 |
| Da 1% a 5% | 20 |
| Oltre il 5% | 17 |

Degli altri 18 file, 13 chiedono una password, 3 non hanno un'immagine di confronto, uno usa Brotli e uno non ha pagine.

Dei 17 oltre il 5%, 7 danno un avviso. Gli altri 10 sono stati riguardati a occhio: in 9 anche gli altri lettori sono in disaccordo fra loro; nell'ultimo le linee sotto il mezzo punto sono più marcate, come in PDFium.

## Tempi in Chrome

| | Prima delle ultime due revisioni | Adesso |
|---|---|---|
| Prima pagina di tutta la raccolta, somma | 22,4 s | 16,7-18,6 s |
| 92 documenti, fino a 10 pagine ciascuno, somma | 4,9 s | 1,9 s |
| Caso tipico | 4 ms | 3-4 ms |
| 95 file su 100 entro | 65 ms | 57 ms |
| File peggiore | 1,2 s | 1,0 s |

Restano due file reali che fermano l'interfaccia per più di un decimo di secondo: `issue1905.pdf` (circa 0,35 s) e `22060_A1_01_Plans.pdf` (circa 0,16 s). Contengono decine di migliaia di linee.

Sotto l'ingrandimento 1,5 la tela usa il processore, sopra usa la scheda grafica. Chi ha molte trasparenze guadagna sotto 1,5; chi ha moltissime linee guadagna sopra. Nel caso più sfavorevole provato il disegno è circa tre volte più lento di prima: 456 ms invece di 146 per una pagina di soli gruppi trasparenti, a 2×.

## Browser

- **Chrome:** tutte le prove di questa pagina.
- **Safari (motore WebKit di macOS):** tutta la raccolta. Trovato e corretto un errore nelle sfumature non estese. Poi sono state ripetute in Safari solo le 11 pagine diverse o sensibili: restano 4 pagine con differenze fra 0,9% e 2,6%, sui bordi.
- **Firefox 153 per Linux:** tutta la raccolta si apre. In quest'ultimo giro sono stati controllati errori e tempi, non le immagini.
- **Non provati:** Firefox sul Mac (fermo su una finestra di macOS), Edge, telefoni.

## Limiti accettati

- **Non si aprono:** file compressi con Brotli, che non è ancora nella norma, e un file di prova senza pagine recuperabili.
- **Immagini:** JPEG aritmetico o senza perdita e CCITT con parti non compresse danno un avviso. Sono varianti che il PDF non prevede o che non si incontrano.
- **Sovrastampa:** si disegna come stampa normale, con l'avviso `sovrastampa`.
- **Fusioni in quadricromia:** si calcolano in RGB, con un avviso.
- **Ignorate perché riguardano la stampa:** intenti di resa, generazione del nero, retini.
- **Livelli:** le condizioni su ingrandimento, lingua e stampa non si valutano.
- **Testo:** se il font non dice a quali lettere corrispondono i segni, il testo non si può copiare; avviso `testo-non-leggibile`.
- **Font mancanti:** si usa quello più simile del computer; avviso `font-sostituito`.
- **File ostile da 14 MB con un milione di oggetti sovrapposti:** blocca l'interfaccia per circa 2 secondi, poi si riprende.

## Correzioni all'esito precedente

- La prima pagina più lenta dei PDF di sistema era arrivata a 281 ms in un giro, non a 161.
- Dei 13 PDF di sistema diversi ne erano stati riguardati 10, non 11.

## Come ripetere le prove

`./prove.sh` esegue tutte le prove, `./prove.sh pdf` solo quelle del motore. `node ufficio/prove/pdf-raccolta/confronta.mjs CARTELLA` confronta in Chrome i PDF di una cartella; servono un Mac e Chrome. I PDF di altri non sono nel repository.
