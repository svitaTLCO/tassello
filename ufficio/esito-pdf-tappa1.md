# PDF, tappa 1: esito

Prove del 16 dicembre 2026, su macOS con Google Chrome.

**I criteri sono rispettati su una raccolta ridotta.** Mancano PDF di Word, LibreOffice e LaTeX e scansioni vere, che il progetto chiedeva. Sui PDF provati non ci sono differenze evidenti senza avviso; restano le differenze di tono e i casi rari elencati sotto. Il motore pesa 164.747 byte su 170.000.

| Criterio | Richiesto | Misurato |
|---|---|---|
| PDF senza differenze evidenti | almeno 9 su 10 | 23 su 23 della raccolta, con le riserve qui sotto |
| Differenze taciute | nessuna | nessuna evidente nelle raccolte; quelle conosciute sono elencate sotto |
| Peso dei quattro sorgenti | entro 170 kB | 164.747 byte |
| Build di prova di Ufficio | entro 1,75 MB | circa 1,54 MB |
| Errori della regola di sicurezza (CSP) | nessuno | nessuno, pagina aperta da `file://` |

## Come si è provato

`node ufficio/prove/pdf-pagina.mjs CARTELLA` crea una pagina con i quattro sorgenti e la stessa CSP di Tassello. I programmi usati sono in `prove/pdf-raccolta`: `genera.sh` crea la raccolta, `confronta.mjs` la apre in Chrome e la confronta; servono un Mac e Chrome. Ogni PDF è stato aperto lì, e confrontato con il lettore di macOS su quadretti di 8 × 8 punti. Conta come diverso un quadretto il cui colore medio cambia di oltre 32 livelli su 255. Il confronto è automatico; le pagine con più differenze sono state guardate a occhio.

| Raccolta | PDF | Risultato |
|---|---|---|
| Generati da noi: stampa di Chrome, documenti .docx stampati da macOS, grafica di macOS, scansioni, password, modulo, 300 pagine | 23 | 21 con meno dell'1% di quadretti diversi per pagina; negli altri 2 (`chrome-sfumature`, `chrome-svg`) sbaglia il lettore di macOS: il nostro disegno corrisponde alla pagina HTML di partenza |
| PDF di sistema di macOS e delle applicazioni installate, 157 scelti per varietà. Non sono nel repository | 157 | 144 sotto l'1%. Degli altri 13, 11 sono stati ridisegnati più grandi: restano solo bordi, toni di grigio e spessore dei caratteri |
| Strani o rovinati (`prove/pdf-strani`) | 106 | I 102 della tappa 1 come previsto, tranne due in cui il motore dà un avviso che lo studio non voleva; gli altri 4 riguardano tappe successive |
| Costruiti per bloccare il programma (`prove/pdf-ostili.mjs`) | 21 | Tutti finiscono entro 3 secondi. Li ha suggeriti la revisione indipendente: 19 di questi prima bloccavano il programma, lo rallentavano per secondi o davano un errore non previsto |

## Tempi

Scala 1,5 per la raccolta, 1 per i PDF di sistema. Il tempo comprende l'apertura del file.

| | Raccolta | PDF di sistema |
|---|---|---|
| Prima pagina, caso tipico | 2-60 ms | 4 ms (mediana) |
| Prima pagina, caso peggiore | 123 ms | 161 ms |
| Blocco più lungo dell'interfaccia | 30 ms | 159 ms |

In una prima esecuzione a browser appena aperto `chrome-svg` ha bloccato l'interfaccia per 242 ms; nelle successive 17-34 ms. Il piano prevede di cedere il controllo ogni 12 ms: una singola operazione del canvas può superarli.

## Che cosa manca o cambia

- **JPEG in quadricromia con valori diretti:** al loro posto c'è un riquadro grigio con l'avviso `jpeg-cmyk`. Quelli di Adobe con valori invertiti si vedono.
- **JPEG 2000:** non si vede; avviso `jpeg2000`.
- **Annotazioni e campi dei moduli:** non si disegnano ancora (tappa 3); avviso `annotazioni`.
- **Sovrastampa:** si disegna come stampa normale; avviso `sovrastampa`.
- **Profili colore:** i profili ICC non si applicano. Grigi e quadricromia possono essere un po' più chiari o più scuri che in altri lettori. **Non dà avviso.**
- **JBIG2:** due casi su venti con «raffinamento» e zone uguali differiscono dal lettore di macOS. È una codifica rarissima e non sappiamo chi dei due abbia ragione. Ora c'è l'avviso `immagine-incerta`.
- **Gruppi «knockout»:** si disegnano come gruppi normali; avviso `gruppo-knockout`.
- **Voci rare non considerate, senza avviso:** unità di misura della pagina (`UserUnit`), espressioni `/VE` dei livelli, funzioni di trasferimento, misure verticali `/W2`, `/Matte` delle maschere, codifica `MacExpertEncoding`.
- **Immagini JBIG2 enormi:** c'è un tetto al lavoro per immagine. Una scansione oltre i 100 milioni di punti può fermarsi a metà, con l'avviso `immagine-incompleta`.

## Che cosa non è stato provato

- PDF di LaTeX, LibreOffice e Microsoft Word: i programmi non sono su questo computer. I .docx sono stati stampati da macOS.
- Scansioni vere e PDF di altre persone.
- Safari, Firefox, Edge, Windows e telefoni.
