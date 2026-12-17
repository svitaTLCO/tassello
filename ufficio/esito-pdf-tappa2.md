# PDF, tappa 2 (lettore): esito

Prove del 17 dicembre 2026, tutte in locale. Chiude il [piano della tappa 2](piano-pdf-tappa2.md).

**Tassello Ufficio ha una quarta app, PDF (`Ctrl+Alt+P`).** Apre un PDF, lo mostra, ci cerca dentro, ne copia il testo e lo stampa, anche solo da tastiera e con uno screen reader. Tutti i rilievi delle revisioni sono corretti con una prova, salvo le scelte elencate sotto.

| Criterio | Limite | Misurato |
|---|---|---|
| Prove, comprese quelle in Chrome | tutte, con `./prove.sh` | Tutto riuscito; 150 prove dell'app PDF in Chrome |
| Prima pagina nell'app | entro 1 s per 95 file su 100 | 1.116 file su 1.117 aperti; mediana 23 ms, 95 su 100 entro 94 ms |
| Blocco dell'interfaccia | sotto 100 ms | nessun file oltre 100 ms con la macchina ferma (vedi sotto) |
| Memoria delle tele | 96 milioni di punti | al massimo 3,3 milioni in tutta la raccolta |
| Accessibilità | nessun difetto A o AA; prova con NVDA | nessun difetto trovato da axe e dalla revisione; **NVDA non ancora provato** |
| Peso di Ufficio | 1,85 MB (alzato da 1,72) | 1.801.285 byte |
| Rilievi delle revisioni | nessuno aperto | nessuno aperto |

## Giro nell'app

Tutti i 1.132 file della raccolta, aperti uno dopo l'altro nell'app in Chrome:

- nessuna scheda chiusa e nessun errore nella console;
- 1.117 si aprono, 13 chiedono la password (giusto);
- 2 errori attesi: un file compresso con Brotli, che Chrome non sa aprire, e un file troncato senza pagine (anche MuPDF e Poppler non ne trovano);
- l'unico file oltre 1 s per la prima pagina è `bug1978317.pdf` (1,03 s).

Due blocchi di poco oltre 100 ms (`issue22462` 103 ms, un PDF cinese senza font 172 ms) sono comparsi solo mentre sulla stessa macchina girava altro. Ripetuti con la macchina ferma: nessun blocco sopra 60 ms. Il PDF cinese blocca solo la prima volta che il sistema prepara i suoi font cinesi.

Documenti costruiti apposta: 30.000 pagine si aprono, si ingrandiscono e si ruotano senza blocchi oltre 100 ms. Oltre 1.500 pagine le pagine stanno in fasce di 256 che si creano quando servono.

## Testo

Il testo delle prime quattro pagine di ogni file è confrontato con Poppler e MuPDF. Le differenze rimaste sono volute: font illeggibili (noi lo diciamo, gli altri danno lettere senza senso), campi dei moduli letti con il nome, testo nascosto in maschere.

Corretti in questa tappa: testo cinese, giapponese e coreano con font non inclusi; ombre del testo spezzate in pezzi diversi; parole inclinate; un link sopra parte di una parola, che la spezzava con spazi («Intro duzione»).

## Browser

- **Mac:** Chrome 159, Firefox 162, Safari 26.6.
- **Windows (senza finestra):** Chrome 159 ed Edge 159.

In tutti: apertura, colori, testo, ricerca, cambio di pagina, zoom, stampa e selezione. Le fasce dei documenti oltre 1.500 pagine si riempiono anche senza `requestIdleCallback`, che Safari può non avere (prova apposta).

## Revisioni

Quattro revisori indipendenti (usabilità, accessibilità, sicurezza, prestazioni), poi una revisione finale di tutto il ramo. I rilievi della revisione finale, tutti corretti con prove:

- un PDF trascinato mentre si prepara la stampa o con una finestra aperta ora chiude quella finestra e ferma la stampa;
- un PDF protetto della bozza, in attesa mentre si è in Testo, non prende più il posto del PDF aperto dopo;
- gli avvisi della prima pagina si sentono anche nel secondo documento aperto;
- un documento abbandonato a metà apertura si chiude;
- «Chiudi il PDF» libera subito la memoria delle pagine;
- un'immagine grande disegnata come miniatura si riduce a passi, senza perdere le linee sottili.

## Prove delle prove

Per vedere se le prove si accorgono di un errore, si cambia una cosa piccola nel codice (un `<` in `<=`, un `&&` in `||`, un numero più 1) e si guarda se almeno una prova fallisce.

- **Testo (`14g`):** 120 cambi a caso. Le prove se ne accorgono subito in 52. Degli altri 68, 43 non cambiano il testo di nessuno dei 277 file reali provati. Dei 25 che lo cambiano, 24 hanno ora una prova apposta. Il venticinquesimo è un caso in cui né il codice né il cambio danno la tabella giusta.
- **Vista (`14h`):** 30 cambi a caso, 21 trovati subito dalle prove. Dei 9 rimasti, 5 sono costanti senza effetto da provare: 300 ms fra due aggiornamenti dei titoli, 8 e 20 px di margine nello scorrimento, un confronto di larghezze uguale al pixel, un'opzione di velocità dello scorrimento. Gli altri 4 hanno ora una prova: «Copia il paragrafo» dalla seconda riga, il tasto «-» che agiva due volte, l'avviso di pagina ripetuto tornando nell'app. L'ultimo era un difetto vero ed è corretto: un PDF che finiva di aprirsi mentre si era in Testo chiudeva la barra Trova di Testo.

## Che cosa non è provato

- **NVDA:** la prova con lo screen reader va fatta sul computer Windows con la sessione aperta davanti. Non si può fare a distanza.
- **Stampa vera:** nelle prove automatiche il foglio si prepara ma non arriva a una stampante.
- **Gestore delle password:** il campo della password del PDF ha `autocomplete=off`, ma un gestore potrebbe proporre di salvarla. In Chrome senza finestra non si vede.
- **Brotli in Chrome ed Edge:** non si apre e lo si dice; si apre con Firefox o Safari.

## Scelte fatte durante il lavoro

Sono tutte nel registro del ramo, una riga ciascuna con il costo se sono sbagliate. Le principali:

- nel DOM resta il testo di al più 60 pagine e 400.000 caratteri; titoli, conti e avvisi si leggono senza DOM fino a 200 pagine;
- `content-visibility:auto` torna sulle pagine: con il testo limitato non dà scatti misurabili;
- le fasce dei documenti oltre 1.500 pagine si riempiono tutte nei momenti liberi, perché lo screen reader che legge di seguito non salti pagine;
- i pulsanti «Carica il testo» stanno solo vicino alla vista e ai confini, non in ogni pagina;
- niente espressioni regolari nella ricerca dei PDF.
