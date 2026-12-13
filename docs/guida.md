<!-- Guida completa di Tassello: è il testo che prima stava nel README. Il riassunto è in ../README.md. -->

<p align="center"><img src="icon.svg" width="96" height="96" alt="Il marchio di Tassello: quattro tasselli colorati"></p>

<h1 align="center">Tassello</h1>

<p align="center"><b>Il necessario per lavorare sui file, in un file solo.</b><br>
Piccoli strumenti liberi e gratuiti per scrivere, compilare, fare i conti, impaginare, migliorare le foto, disegnare, registrare e montare audio e video, senza suite o installazioni ingombranti. Ognuno è un solo file HTML che si apre nel browser.</p>

<p align="center">
<a href="https://svitatlco.github.io/tassello/">Sito</a> ·
<a href="https://svitatlco.github.io/tassello/tassello-ufficio.html">Prova Ufficio</a> ·
<a href="https://svitatlco.github.io/tassello/tassello-media.html">Prova Media</a> ·
<a href="https://svitatlco.github.io/tassello/tassello-grafica.html">Prova Grafica</a> ·
<a href="https://github.com/svitaTLCO/tassello/releases">Scarica</a> ·
<a href="#in-english">English</a>
</p>

> [!IMPORTANT]
> **Usa solo copie ufficiali.** Scarica Tassello solo dal [sito](https://svitatlco.github.io/tassello/) o dalle [release di questo repository](https://github.com/svitaTLCO/tassello/releases). Se qualcuno ti manda il file per email, in chat o su una chiavetta, non aprirlo: scaricalo di nuovo da uno di questi due indirizzi. [Perché è importante](#solo-dai-canali-ufficiali).

## Che cos'è

Tassello è un piccolo coltellino svizzero per i file: ordinato e leggero. Serve per la produttività di base, cioè scrivere una lettera, compilare un modulo, preparare un preventivo, tenere un elenco, fare due conti, comporre un volantino o un post, sistemare una foto, ripulire una registrazione o montare un video, senza dipendere da una suite da installare o da un account.

Ogni strumento della famiglia è un *tassello*: un unico file che si apre con un doppio clic e funziona anche senza rete. L'obiettivo è mettere in mano a chiunque, nel modo più semplice possibile, la capacità di lavorare sui propri file.

**Cosa non è.** Tassello non sostituisce gli strumenti da professionisti: se il tuo lavoro richiede macro, revisioni tracciate, un'impaginazione editoriale professionale, il fotoritocco professionale, un montaggio professionale o strumenti virtuali e MIDI, continua a usare il programma adatto. Non è nemmeno un clone delle app famose: ne apre e salva i formati per scambiare file con tutti, ma ha un disegno suo, con funzioni scelte una per una per il lavoro di tutti i giorni e tutte raggiungibili da tastiera.

**L'accessibilità è la condizione, non un di più.** Un tassello viene distribuito solo se si usa con uno screen reader e con la sola tastiera. Vedi [Accessibilità](#accessibilità).

## Solo dai canali ufficiali

Tassello è leggero perché sta in un unico file HTML. Per lo stesso motivo chiunque può copiarlo, modificarlo e rimetterlo in giro: una copia alterata può sembrare identica all'originale e intanto leggere i tuoi documenti o chiederti dati personali.

I canali ufficiali sono due:

- il sito **[svitatlco.github.io/tassello](https://svitatlco.github.io/tassello/)**;
- la pagina delle **[release su GitHub](https://github.com/svitaTLCO/tassello/releases)**, in questo repository.

Qualche regola semplice:

- **Non aprire copie ricevute.** Un file arrivato per email, in chat, su una chiavetta o da un altro sito non è affidabile, anche se ti fidi di chi te lo manda. Scaricalo di nuovo da un canale ufficiale.
- **Condividi il link, non il file.** Per consigliare Tassello a qualcuno, mandagli l'indirizzo del sito.
- **Aggiorna dallo stesso posto.** Le nuove versioni escono solo sui canali ufficiali: un "aggiornamento" arrivato per altre vie non è ufficiale.
- **Riconosci una copia falsa.** Tassello non si collega a internet (la dettatura usa il servizio del browser) e non chiede mai password, account o pagamenti. Una copia che lo fa non è quella ufficiale: chiudila e cancellala.
- **Verifica una copia.** Nella pagina [Verifica una copia](https://svitatlco.github.io/tassello/verifica.html) scegli il file e il sito ti dice se è identico a una versione ufficiale; il file non lascia il tuo computer. Gli elenchi delle versioni con le loro impronte SHA-256 sono in [`docs/versioni.json`](versioni.json) (Tassello Ufficio), [`docs/versioni-media.json`](versioni-media.json) (Tassello Media) e [`docs/versioni-grafica.json`](versioni-grafica.json) (Tassello Grafica).
- **Controlla l'impronta da solo.** Ogni release indica l'impronta SHA-256 del file, che deve coincidere carattere per carattere. In Windows la calcoli con `certutil -hashfile tassello-ufficio.html SHA256`, in macOS e Linux con `shasum -a 256 tassello-ufficio.html` (per Tassello Media e Tassello Grafica il file è `tassello-media.html` o `tassello-grafica.html`).
- **Controlla la provenienza.** Ogni file delle release (Tassello Ufficio dalla versione 1.3.0, Tassello Media e Tassello Grafica dalla prima release) ha una firma di provenienza di GitHub, che dimostra che è stato costruito da questo repository a partire dal codice pubblico: `gh attestation verify tassello-ufficio.html --repo svitaTLCO/tassello` (o `tassello-media.html`, `tassello-grafica.html`).
- **Installa l'app.** In Chrome o in Edge apri [Tassello Ufficio](https://svitatlco.github.io/tassello/tassello-ufficio.html), [Tassello Media](https://svitatlco.github.io/tassello/tassello-media.html) o [Tassello Grafica](https://svitatlco.github.io/tassello/tassello-grafica.html) nel browser e scegli *Installa*. L'app arriva sempre dal sito ufficiale, funziona senza rete e si aggiorna da sola; le sue bozze restano separate da quelle del file scaricato.
- **Segnala una copia falsa.** Usa il modulo [Copia sospetta](https://github.com/svitaTLCO/tassello/issues/new?template=copia-sospetta.yml), senza allegare il file: basta la sua impronta. Come farlo, e come segnalare in privato un difetto di sicurezza, è spiegato in [SECURITY.md](../SECURITY.md).

Ogni file ufficiale contiene anche una regola di sicurezza del browser (Content Security Policy) che gli impedisce di collegarsi a internet o di caricare script, immagini e suoni esterni. Non protegge da una copia alterata, che può toglierla, ma rende verificabile da chiunque che la copia ufficiale non invia dati.

## Tassello Ufficio

Il primo tassello contiene tre app per i documenti di tutti i giorni:

- **Testo**, per scrivere: stili modificabili, elenchi a più livelli, tabelle, immagini e didascalie, sezioni con orientamento e intestazioni proprie, note a piè di pagina e di chiusura, sommario, indice analitico, riferimenti incrociati, citazioni e bibliografia (APA o Chicago), moduli compilabili, equazioni, commenti, stampa unione. Apre e salva **DOCX**.
- **Calcolo**, per i fogli di calcolo: più di cento funzioni in italiano o in inglese, matrici dinamiche, tabelle pivot con campi calcolati, formattazione condizionale, convalida dati, nomi definiti, note e dodici tipi di grafico. Apre e salva **XLSX** e **CSV**.
- **Impagina**, per comporre pagine: post e caroselli per i social, storie, copertine e miniature, volantini, brochure, newsletter, presentazioni, biglietti da visita, cartoline, inviti, segnalibri e attestati, con 23 formati pronti, margini, colonne, griglia e pagine mastro. La galleria *Nuovo da modello* propone 137 modelli, filtrati per formato e per uso (evento, offerta, annuncio, citazione, menu, listino…), con l'anteprima e la descrizione letta dallo screen reader; *Salva come modello* aggiunge i tuoi. Il testo scorre da una cornice all'altra, anche tra pagine, con stili di paragrafo e di carattere; le immagini si adattano o riempiono la cornice attorno a un punto focale. Le fonti sono locali: una cartella del computer (anche quella sincronizzata da Google Drive, OneDrive o Dropbox) che si rilegge con *Aggiorna dalle fonti*, dati CSV, XLSX o JSON per creare una pagina per riga come in una stampa unione, feed RSS o Atom salvati o incollati, testo da DOCX. Esporta **PNG** per i social e **PDF** con la stampa del browser; il PDF esce accessibile, con titoli, paragrafi, elenchi, tabelle, testi alternativi delle immagini e l'ordine di lettura della pagina. Per i lavori in grande ci sono i poster A2, A1 e A0 e lo striscione, che si stampano *a tessere* su fogli A4, A3 o A5 con la sovrapposizione per incollarli, i segni di taglio e un foglio di montaggio, e il *festone*, una lettera per foglio da appendere a un filo. Le *insegne* sono scritte d'effetto (sfumature, immagine nelle lettere, contorni, ombre, neon, testo su arco, cerchio o onda) che restano testo vero, leggibile dallo screen reader. Nei campi delle misure si può scrivere 1/2, 50%, metà pagina, 2 colonne o +12, e Invio applica; Metti sotto, Stessa misura e Distanza da dispongono una cornice rispetto a un'altra dicendo se esce dai margini, e Vai alla casella e Dove sono nella griglia danno le coordinate a caselle. Per comporre in fretta ci sono l'adattamento a un altro formato, i temi di colore con il contrasto corretto da solo, le sagome per le immagini, le griglie di foto, la scelta di più cornici con gruppi, blocco e distribuzione, e le guide intelligenti, che da tastiera dicono a che cosa la cornice si è allineata. Le cornici si ruotano e hanno ombre, sfumature e contorni tratteggiati; le foto si regolano dentro la cornice (luce, colore e look) senza toccare l'originale, e le regolazioni si copiano da una cornice all'altra (Alt+Maiusc+C e Alt+Maiusc+V); il testo gira attorno alle cornici e, quando non entra, si riduce finché ci sta. Ci sono i codici QR, fatti senza internet, le tabelle, che lo screen reader legge come tabelle anche nel PDF, una raccolta di elementi e icone, i kit del marchio, uno per cliente o progetto, con colori, caratteri e logo, e la presentazione a schermo intero (F5). Per la tipografia ci sono l'abbondanza e i segni di taglio.

### Come si usa

1. Scarica `tassello-ufficio.html` da un canale ufficiale: il [sito](https://svitatlco.github.io/tassello/) o la [pagina delle release](https://github.com/svitaTLCO/tassello/releases/latest).
2. Aprilo con un doppio clic in Chrome o Edge recenti. Funziona anche senza rete.
3. Le bozze restano salvate nel browser; con **Salva** ottieni un file DOCX o XLSX, in Impagina il progetto da riaprire.

## Tassello Media

Il secondo tassello contiene due app per i suoni e i filmati di tutti i giorni:

- **Audio**, per registrare, montare e modificare: un progetto a più tracce, ognuna con volume, bilanciamento, muto, solo, bassi, alti, compressione e riverbero, con un **ingresso di registrazione proprio** (il microfono o l'ingresso connesso che si vuole, scelto anche nel dialogo di registrazione) e una **catena di componenti** in ordine a scelta (compressore, equalizzatore parametrico, delay, riverbero, saturazione, stereo ampio); la stessa catena vale anche per i bus, che raccolgono più tracce con un volume, un compressore e un riverbero soli; regioni da spostare, accorciare, dividere, duplicare, ripetere e incrociare con una dissolvenza, adattabili a una durata esatta senza cambiare l'intonazione; take multiple di una regione, con nome e nota, e comping a sezioni (ogni tratto può venire da una take diversa); una traccia segnata come voce che abbassa da sola le altre mentre parla (ducking), automazione con punti nel tempo di volume, bilanciamento, riverbero, bassi, alti, compressione, guadagno delle regioni e tetto del limitatore finale, contatori di livello per traccia; tempo e griglia a battute, metronomo, ciclo, punch (registra solo fra due punti) e registrazione sulla traccia mentre si ascoltano le altre; tastiere, pedali e mixer **MIDI** comandano trasporto e traccia scelta, con l'assegnazione «Impara» nel menu Strumenti; **tracce MIDI** che suonano un sintetizzatore esterno, con registrazione che perdona (sovraincisione, pedale di risonanza, quantizzazione), tocco umano ripetibile su tempo e intensità, un editor delle note a tabella letto dallo screen reader, file **.mid** da aprire ed esportare, orologio MIDI per sincronizzare drum machine e sequencer e calibrazione del ritardo dell'ingresso. Apre **WAV** (anche RF64 oltre i 4 GB), **AIFF** e **AIFC** (PCM, virgola mobile, µ-law, A-law e IMA 4:1), **MP3**, **M4A**, **OGG**, **Opus**, **FLAC** e l'audio dei video; esporta il brano mixato, le tracce separate o la sola regione in **WAV** con i marcatori e i metadati broadcast **BWF**, in **MP3** con i tag **ID3** e, se il browser lo permette, in **M4A** (AAC) con i suoi tag e in **WebM** (Opus), con preset di consegna per la radio (**EBU R128: −23 LUFS, picco vero −1 dBTP**), il podcast e lo streaming, scelta di 44,1 o 48 kHz e di mono o stereo, dither sui 16 bit, e un **report di consegna** in testo con durata, volume percepito, picco vero, range di volume e rumore di fondo; **converte più file in una volta** nello stesso formato, frequenza e volume, con uno schema di nomi e un riepilogo; salva il progetto in un file **ZIP** con i suoi suoni.
- l'editor della forma d'onda di ogni regione ha: registrazione dal microfono con indicatore di livello, banda d’ascolto, picco trattenuto, impulsi sonori che salgono con la voce (tacciono col metronomo), una prova di tre secondi che dice il guadagno consigliato e lo applica con un clic alla registrazione e avvisi letti dallo screen reader quando è troppo alto o troppo basso, taglia, copia, incolla anche mescolando, duplica, ritaglia, silenzia, marcatori con nome, amplificazione, normalizzazione al picco o al volume percepito (LUFS), dissolvenze, velocità, ritmo senza cambiare intonazione, equalizzatore con filtri, compressore, riduzione del rumore di fondo, de-esser, de-hum a 50 o 60 hertz, de-click, limitatore, una catena «prepara la voce» in un passaggio, accorcia le pause, eco, mono e stereo, statistiche e ricerca delle distorsioni.
- **Video**, per montare: raccolta dei file, traccia video con divisione, tagli, spostamenti, velocità, volume, dissolvenze, transizioni, filtri, luce e colore, rotazione; cartelli, titoli, una traccia audio per musica e voce fuori campo, sottotitoli da scrivere, importare ed esportare in **SRT** e **WebVTT**; verifica dell'accessibilità con controllo di sottotitoli, tempi di lettura, contrasto e lampeggiamenti pericolosi, anche su una parte dello schermo e rossi, con il punto, la zona e l'area, e il riquadro «Mostra dove» sull'anteprima. Esporta **MP4** o **WebM** un fotogramma alla volta, anche con la scheda in secondo piano, oppure solo l'audio o un singolo fotogramma, e salva il progetto in un file **ZIP** con i suoi file.

### Come si usa

1. Scarica `tassello-media.html` da un canale ufficiale: il [sito](https://svitatlco.github.io/tassello/) o la [pagina delle release](https://github.com/svitaTLCO/tassello/releases).
2. Aprilo con un doppio clic in Chrome o Edge recenti. Funziona anche senza rete.
3. Il progetto audio e il progetto video restano salvati nel browser come bozza; con **Esporta** ottieni i file da condividere, con **Salva progetto** un file ZIP da riaprire.

## Tassello Grafica

Il terzo tassello contiene due app per le foto e le grafiche di tutti i giorni:

- **Immagini**, per migliorare le foto: i *piani* guidano secondo quello che vuoi ottenere (foto per i social, ritratto, paesaggio, documento o scontrino, prodotto su fondo chiaro), un passo alla volta e solo con i controlli che servono, con una proposta automatica da accettare o ritoccare; con *Tutti i controlli* si lavora senza piano. Inquadratura con rotazione, riflessione, raddrizzamento e formati pronti (quadrato, 4:5, 9:16, 3:2, 16:9, A4); luce (esposizione, contrasto, alte luci, ombre, bianchi e neri), colore (temperatura, tinta, vividezza e saturazione), curve per canale, tinta, saturazione e luminosità di otto colori, bianco e nero con il miscelatore, dettaglio (chiarezza, foschia, nitidezza e riduzione del rumore) e vignettatura; look pronti e look importati da file LUT **.cube**, con la loro intensità; istogramma descritto a parole. Per lavorare su una parte della foto ci sono le *selezioni* (rettangolo, ellisse, lazo, lazo poligonale, pennello, bacchetta magica e intervallo di colore, da sfumare, espandere o rifinire sui contorni) e le *maschere* con le loro regolazioni, dalla selezione, a pennello o a sfumatura. *Togli lo sfondo* sceglie il soggetto senza internet e senza intelligenza artificiale, da solo o dentro un riquadro, con un bordo che segue capelli e pelo e i tratti *Tieni* e *Togli* per correggerlo, e dietro lascia la trasparenza, un colore pieno o la foto sfocata. Per il ritocco ci sono il correttivo puntuale, il timbro clone e gli occhi rossi; le regolazioni si copiano da una foto e si incollano su un'altra. Apre **JPEG**, **PNG**, **WebP**, **AVIF**, **GIF**, **BMP**, le foto **HEIC** degli iPhone (dove il sistema sa decodificare HEVC) e, dei file **RAW** delle fotocamere, l'anteprima JPEG che contengono; esporta **JPEG**, **PNG** o **WebP** alla dimensione che scegli, senza i dati della fotocamera; *Usa in Disegno* porta la foto nel foglio.
- **Disegno**, per comporre: un foglio nei formati di oggi (post, quadrato, storia, 16:9, banner, A4, icona) o della misura che vuoi, con sfondo pieno o trasparente; rettangoli, ellissi, poligoni, stelle, frecce, fumetti, linee con le estremità a freccia o a punto, testi su più righe, a capo nel riquadro o lungo una curva, e immagini, con posizione, dimensioni, rotazione, colori, sfumature, contorno anche tratteggiato, angoli arrotondati, ombra, sfocatura, fusione e opacità. Tracciati con la *Penna* e lo strumento *Nodi*; *Converti in tracciato* vale per le forme e per i testi, che diventano contorni presi dal file del carattere; unisci, sottrai, interseca ed escludi tra forme e linee, *Taglia con una linea* e *Semplifica il tracciato*; *Matita* a mano libera, *Pennello* che segue la pressione della penna e *Gomma*, che taglia i tratti dove passa, lasciando i pezzi come tratti a sé, oppure li toglie interi. Sulle foto le regolazioni, i look, le maschere e lo scontorno di Immagini, che restano modificabili, e il ritaglio dentro una forma; le foto HEIC e RAW entrano convertite in JPEG. Scelta di più oggetti, gruppi, blocco, livelli, allineamento al foglio o tra gli oggetti, distribuzione e guide intelligenti; duplica, copia e incolla. Salva in **SVG**, che si apre in ogni browser e programma di grafica e che Disegno riapre modificabile, con titolo e descrizione per chi non vede; esporta **PNG** o **JPEG**.

### Come si usa

1. Scarica `tassello-grafica.html` da un canale ufficiale: il [sito](https://svitatlco.github.io/tassello/) o la [pagina delle release](https://github.com/svitaTLCO/tassello/releases).
2. Aprilo con un doppio clic in Chrome o Edge recenti. Funziona anche senza rete.
3. Le foto originali non vengono mai modificate: con **Esporta** ottieni la foto migliorata, in Disegno con **Salva** un file SVG da riaprire.

## Accessibilità

Per Tassello l'accessibilità non è una funzione in più da attivare: è il requisito senza il quale un tassello non viene distribuito. Ogni comando, finestra e messaggio nasce per essere usato anche con uno screen reader o con la sola tastiera.

- <kbd>F6</kbd> passa tra le aree, <kbd>Alt</kbd>+<kbd>Q</kbd> cerca qualsiasi comando, <kbd>Ctrl</kbd>+<kbd>/</kbd> elenca tutte le scorciatoie;
- le descrizioni hanno lo stesso tasto in ogni app: Alt+Maiusc+I descrive quello che hai davanti, D l'insieme, R dove sta l'elemento scelto rispetto agli altri, L la luce o i livelli, O il confronto con l'originale o tra prima e dopo; i colori si sentono con il loro nome e gli annunci arrivati insieme si uniscono in una frase invece di coprirsi;
- il risultato visivo si sente a parole: in Impagina la posizione della cornice rispetto alla pagina e alle altre, le sovrapposizioni e la panoramica della pagina; in Calcolo la descrizione del foglio e, sui grafici, riassunto, massimo, minimo e valori anomali; in Testo dove sei e la formattazione; in Immagini l'effetto di un cursore quando lo lasci, la luce, l'istogramma da percorrere e ascoltare, zone e dominante della foto e lo strumento Esplora; in Disegno i dintorni dell'oggetto e la composizione, con «Ascolta la forma»; in Audio il brano e i livelli, che cosa ha cambiato ogni effetto e il livello che si ascolta come impulsi mentre si registra; in Video il fotogramma, la clip, i cambi di scena e le pause del parlato; la verifica dei lampeggiamenti dice tempo, zona e area di ogni lampo;
- barra, cassetti, riquadri, griglia, grafici, finestre e menu usano i ruoli ARIA standard e annunciano celle, valori e stati;
- i grafici si esplorano con le frecce, si leggono come tabella e si ascoltano come suoni;
- in Audio ogni traccia è un elenco di regioni che si scorre con le frecce, con muto, solo, volume e bilanciamento etichettati e annunciati; nell'editor della regione la forma d'onda è un cursore che fa ascoltare il punto in cui ti trovi: Ctrl+frecce salta da una pausa all'altra del parlato, P e D ascoltano prima e dopo, I e O fissano la selezione anche durante l'ascolto, ogni effetto ha l'anteprima;
- in Video ogni traccia è un elenco che si scorre con le frecce, ogni proprietà ha un campo con il suo nome e la verifica controlla sottotitoli, contrasto e lampeggiamenti;
- in Immagini Alt+Maiusc+I descrive la foto (dimensioni, inquadratura, luminosità, quanta parte è bruciata nelle luci o chiusa nelle ombre, regolazioni cambiate), ogni regolazione è un cursore con il suo nome che Canc riporta a zero, l'istogramma è descritto a parole e se una modifica brucia le luci lo senti subito; gli strumenti sulla foto si usano con un cursore da tastiera che dice il colore sotto il punto, una selezione si può scrivere con le misure, e Alt+Maiusc+S, M e B descrivono la selezione, la maschera e lo scontorno; in Disegno i livelli sono un elenco che si scorre con le frecce, sul foglio le frecce spostano l'oggetto dicendo a che cosa si è allineato, i nodi dei tracciati sono un elenco nelle proprietà, Alt+Maiusc+P descrive il tracciato, un cursore disegna da tastiera con Penna, Matita e Pennello, un testo convertito in tracciato resta come descrizione per chi non vede, e la verifica controlla il contrasto dei testi e la descrizione del disegno;
- in Impagina le pagine e le cornici sono elenchi che si scorrono con le frecce, le cornici sono nell'ordine di lettura (Alt+Maiusc+frecce lo cambia), sulla pagina le frecce spostano la cornice, Alt+frecce la ruotano e Alt+Maiusc+frecce la porta alla guida successiva dicendo a che cosa si è allineata, nei campi X, Y, larghezza e altezza si possono scrivere misure come 1/2, metà pagina o +12 e Invio le applica, Metti sotto, Stessa misura e Distanza da dispongono la cornice rispetto a un'altra dicendo se esce dai margini, e Vai alla casella dà le coordinate a caselle, la galleria dei modelli si sceglie da tastiera e ne legge la descrizione, Alt+Maiusc+I descrive la pagina e la verifica controlla testi alternativi, contrasto, ordine di lettura e testo che non entra;
- modalità lettura, contrasto elevato, tema scuro e verifica dell'accessibilità di documenti e pagine.

La [dichiarazione di accessibilità](../ACCESSIBILITA.md) dice che cosa abbiamo verificato (WCAG 2.2, livello AA: Tassello è parzialmente conforme), come e quali sono i limiti noti. Le prove fatte finora sono nel browser; le segnalazioni di chi usa NVDA, JAWS o Assistente vocale sono molto benvenute, con il modulo [Problema di accessibilità](https://github.com/svitaTLCO/tassello/issues/new?template=accessibilita.yml). Un problema di accessibilità è un difetto da correggere, non un miglioramento da valutare.

Per chi vuole provare Tassello con uno screen reader c'è una [guida alla prova](../PROVA-ACCESSIBILITA.md): come scaricarlo e aprirlo, i compiti da provare app per app, che cosa annotare e come segnalare.

## Privacy

I documenti restano sul tuo dispositivo. L'unica funzione che usa un servizio esterno è la dettatura vocale di Tassello Ufficio: in Chrome l'audio viene inviato ai server di Google, in Edge a quelli di Microsoft. Impagina legge la cartella che colleghi solo quando glielo chiedi e non la modifica; non scarica nulla, nemmeno le immagini indicate in un feed, e crea i codici QR senza internet. Tassello Media usa il microfono solo quando lo chiedi tu e le registrazioni restano sul dispositivo. Tassello Grafica non modifica mai le foto originali, e il file esportato non contiene i dati della fotocamera né la posizione in cui è stata scattata la foto; anche lo scontorno avviene tutto sul dispositivo, senza servizi esterni.

Questo vale per la copia ufficiale. Una copia modificata da altri può comportarsi in modo diverso: è uno dei motivi per [usare solo i canali ufficiali](#solo-dai-canali-ufficiali).

## La famiglia Tassello

Ogni tassello copre un tipo di lavoro sui file e resta indipendente dagli altri: prendi solo quello che ti serve. Un nuovo strumento esce solo quando è accessibile.

| Strumento | File | App | Stato |
| --- | --- | --- | --- |
| Tassello Ufficio | `tassello-ufficio.html` | Testo, Calcolo, Impagina | Disponibile |
| Tassello Media | `tassello-media.html` | Audio, Video | Disponibile |
| Tassello Grafica | `tassello-grafica.html` | Immagini, Disegno | Disponibile |

## Limiti

Tassello Ufficio copre il lavoro di base, non tutto. Macro, revisioni (modifiche tracciate), slicer delle tabelle pivot e grafici combinati non sono supportati; l'apertura di DOCX e XLSX copre un sottoinsieme dei formati. In Impagina il testo va a capo senza sillabazione e usa i caratteri installati sul computer; la cartella collegata si autorizza di nuovo a ogni sessione.

Tassello Media copre il lavoro di base. In Audio le tracce audio non hanno strumenti virtuali; le tracce MIDI mandano le note a un sintetizzatore esterno, non suonano nel mix esportato (il file .mid della regione o della traccia si esporta a parte), si modificano in un editor a tabella che parla e possono sincronizzare un altro strumento con l’orologio MIDI; la calibrazione dell’ingresso misura il ritardo suonando col metronomo (non con un loop audio), gli effetti di traccia sono semplici, la latenza della registrazione è stimata e regolabile, e i progetti molto lunghi richiedono molta memoria; il picco vero è una stima a quattro volte la frequenza di campionamento, con un errore sotto il decimo di decibel, i metadati non si scrivono nei WebM, i tag di un file compresso non cambiano il suono, degli AIFF si leggono PCM, virgola mobile, µ-law, A-law e IMA 4:1 ma non altre compressioni AIFC, e un WAV diventa RF64 solo oltre i 4 GB (sotto resta un WAV normale), la conversione in blocco tiene i file in memoria fino allo ZIP, l'incrocio sposta la regione che segue, il ducking segue il livello della voce e non un ingresso laterale come in un mixer da studio, e il de-click toglie i colpi che si staccano dal livello tipico, non i fruscii continui, l'automazione copre anche il guadagno delle regioni e il tetto del limitatore finale, che resta un compressore di sicurezza e non un limitatore a vero picco, i bus si annidano fino a quattro livelli, ogni take è un suono intero in memoria, nell'editor si sente la take attiva e non il comping, e col punch la registrazione va fermata a mano dopo il punto A (il resto viene tagliato). In Video l'esportazione procede un fotogramma alla volta e la sua velocità dipende dal computer; se un file del montaggio usa un formato che il browser non sa decodificare, l'esportazione avviene invece in tempo reale, quindi dura quanto il montaggio e la scheda va lasciata in primo piano; MP4 dipende dal browser, altrimenti si ottiene WebM; non ci sono fotogrammi chiave né più tracce video sovrapposte; si importano solo i formati che il browser sa riprodurre.

Tassello Grafica copre il lavoro di base. Immagini lavora su una foto alla volta; le foto HEIC si aprono solo se il sistema sa decodificare HEVC (su Windows con le *Estensioni video HEVC*; altrimenti esportale in JPEG), e di un file RAW si apre l'anteprima JPEG già sviluppata dalla fotocamera, non il RAW; lo scontorno usa algoritmi classici, quindi con soggetti che toccano i bordi, capelli sottili, vetro o uno sfondo dei colori del soggetto servono un riquadro o qualche tratto *Tieni* e *Togli*; il file esportato è in sRGB, a 8 bit per canale. In Disegno i testi usano i caratteri installati sul computer: per convertirli in tracciati servono il permesso del browser di leggerli o il file del carattere, e legature e varianti delle lettere non si applicano; gli SVG di altri programmi entrano come immagini.

Conserva sempre una copia degli originali.

## Struttura del repository

```
docs/                 sito pubblicato con GitHub Pages
  index.html          pagina di presentazione (generata da sito/)
  verifica.html       verifica di una copia (generata da sito/)
  accessibilita.html  dichiarazione di accessibilità (generata da sito/)
  en/, fr/, es/       le stesse pagine in inglese, francese e spagnolo (generate da sito/)
  versioni.json       versioni ufficiali con le impronte SHA-256
  versioni-media.json versioni ufficiali di Tassello Media
  versioni-grafica.json versioni ufficiali di Tassello Grafica
  tassello-ufficio.html, tassello-media.html, tassello-grafica.html  i programmi, già costruiti
  manifest.webmanifest, manifest-media.webmanifest, manifest-grafica.webmanifest, sw.js  app installabili e uso senza rete
  stile.css, icon*    stile del sito e marchio
ufficio/
  VERSIONE            numero di versione del programma
  build.py            costruisce docs/tassello-ufficio.html e aggiorna docs/versioni.json
  src/                sorgenti: HTML, CSS e JavaScript senza dipendenze
media/
  VERSIONE            numero di versione di Tassello Media
  build.py            costruisce docs/tassello-media.html e aggiorna docs/versioni-media.json
  src/                sorgenti: HTML, CSS e JavaScript
  terze-parti/        licenze del codice di altri (l'MP3 usa lamejs, LGPL 3.0)
grafica/
  VERSIONE            numero di versione di Tassello Grafica
  build.py            costruisce docs/tassello-grafica.html e aggiorna docs/versioni-grafica.json
  src/                sorgenti: HTML, CSS e JavaScript senza dipendenze
sito/
  build.py            costruisce le pagine del sito in ogni lingua
  pagine/             modelli della pagina iniziale, della pagina Verifica e della dichiarazione di accessibilità
  testi/              testi del sito: it.txt è il riferimento, poi en.txt, fr.txt, es.txt
```

Per ricostruire un programma o il sito dopo una modifica serve solo Python 3.8 o successivo:

```
python ufficio/build.py
python media/build.py
python grafica/build.py
python sito/build.py
```

Per provare una modifica senza toccare `docs/` né gli elenchi delle versioni, `python grafica/build.py --prova <cartella>` (o `ufficio`, `media`) scrive una copia di prova in quella cartella. Ogni build, anche di prova, si ferma se due sorgenti dichiarano lo stesso nome, se un comando è registrato due volte o, quando c'è Node.js, se lo script non si legge: tutto il codice di un tassello finisce in un unico script e un nome ripetuto lo bloccherebbe all'avvio.

Le pagine del sito non si modificano direttamente in `docs/`: si cambiano il modello in `sito/pagine/` o i testi in `sito/testi/` e si ricostruisce. Ogni lingua deve avere le stesse voci dell'italiano; se ne manca una, o ne avanza una, `sito/build.py` si ferma e dice quale.

L'ordine dei file è indicato in ogni `build.py`. Tutto il codice gira dentro un'unica funzione: non ci sono richieste di rete; l'unica libreria di altri è `lamejs` per l'MP3, inclusa senza modifiche e con la sua licenza in `media/terze-parti/`, e la regola di sicurezza in `src/01-head.html` vieta le richieste di rete.

Ogni build registra l'impronta del file nel suo elenco (`docs/versioni.json`, `docs/versioni-media.json` o `docs/versioni-grafica.json`) per la versione scritta nel suo `VERSIONE`. Quando pubblichi una modifica del programma sul sito, aumenta prima il numero di versione: così ogni file pubblicato resta riconoscibile come ufficiale. La release si crea inviando l'etichetta corrispondente: `v` per Tassello Ufficio, per esempio `git tag v1.3.0 && git push origin v1.3.0`, `media-v` per Tassello Media, per esempio `git tag media-v1.0.0 && git push origin media-v1.0.0`, e `grafica-v` per Tassello Grafica, per esempio `git tag grafica-v1.0.0 && git push origin grafica-v1.0.0`.

## Contribuire

Segnalazioni e proposte sono benvenute nelle [issue](https://github.com/svitaTLCO/tassello/issues), in italiano o in inglese, e quelle sull'accessibilità hanno la precedenza: per loro e per le copie sospette ci sono due moduli guidati. I difetti di sicurezza si segnalano solo in privato, come spiegato in [SECURITY.md](../SECURITY.md). Per una modifica al codice apri una pull request che tocchi i file in `ufficio/src/`, `media/src/` o `grafica/src/` e includa il file ricostruito. Correzioni alle traduzioni del sito, o una lingua nuova, si propongono in `sito/testi/`.

## Codice di altri

L'esportazione in MP3 usa **lamejs 1.2.1** ([github.com/zhuker/lamejs](https://github.com/zhuker/lamejs)), un codificatore MP3 in JavaScript distribuito con licenza **LGPL 3.0**: il testo della licenza è in [`media/terze-parti/LGPL-3.0.txt`](../media/terze-parti/LGPL-3.0.txt) e la nota di lamejs in [`media/terze-parti/lamejs-LICENSE.txt`](../media/terze-parti/lamejs-LICENSE.txt) e il file incluso è la versione pubblicata, senza modifiche. LAME è di [lame.sourceforge.net](https://lame.sourceforge.net). È l'unica parte di Tassello scritta da altri: tutto il resto è codice del progetto.

## Licenza

Copyright © 2026 svitaTLCO e collaboratori. Tassello è distribuito con la [European Union Public Licence 1.2](../LICENSE) (EUPL 1.2): puoi usarlo, studiarlo, modificarlo e ridistribuirlo; le versioni modificate che distribuisci devono restare libere con la stessa licenza o con una licenza compatibile e, come chiede la licenza, dire in modo evidente che sono state modificate. Una versione modificata non è una copia ufficiale di Tassello.

Microsoft, Office, Word ed Excel sono marchi di Microsoft Corporation. Tassello non è collegato a Microsoft: apre e salva i formati DOCX e XLSX per essere compatibile.

---

## In English

The website is available in [English](https://svitatlco.github.io/tassello/en/), [French](https://svitatlco.github.io/tassello/fr/) and [Spanish](https://svitatlco.github.io/tassello/es/) as well as Italian.

**Tassello** is a small family of free and open source tools for basic, everyday work on files: writing a letter, filling in a form, keeping a list, doing the numbers, laying out a flyer or a social media post, touching up a photo. Each tool is a single HTML file that runs in your browser, with no bulky suite to install, no account and no cloud. Think of it as a small, tidy Swiss Army knife for your files: not a replacement for professional software, and not a clone of famous apps.

**Only use official copies.** Download Tassello only from the [website](https://svitatlco.github.io/tassello/) or from the [releases of this repository](https://github.com/svitaTLCO/tassello/releases). Because it is a single file, anyone could alter a copy and pass it around: do not open copies you receive by email, chat or USB stick, and share the link instead of the file. Tassello never connects to the internet (dictation uses the browser's own service) and never asks for passwords, accounts or payments. The [verification page](https://svitatlco.github.io/tassello/verifica.html) tells you whether a file is identical to an official version, and in Chrome or Edge you can install each tool as an app that always comes from the official website and works offline. Report accessibility problems and suspicious copies with the guided [issue forms](https://github.com/svitaTLCO/tassello/issues/new/choose), and security vulnerabilities only privately, as explained in [SECURITY.md](../SECURITY.md).

**Tassello Ufficio** contains **Testo**, a word processor, **Calcolo**, a spreadsheet, and **Impagina**, a multi-page layout editor for social posts, flyers, brochures, newsletters, posters, banners, slides, business cards, invitations and certificates, with a gallery of 137 templates in 23 formats (plus your own), text threaded across frames and pages and wrapped around them, master pages, rotation, shadows and gradients, photo adjustments inside frames that can be copied between frames, offline QR codes, accessible PDFs with headings, lists, tables and alternative text, brand kits, a full-screen slideshow, bleed and crop marks, decorative text effects that stay real text, posters printed as tiles across standard sheets, and local sources only (a linked folder, CSV, XLSX or JSON data merged into pages, saved RSS or Atom feeds, DOCX text). It opens and saves DOCX, XLSX and CSV files, exports PNG and PDF, and works offline in recent Chrome and Edge. **Tassello Media** contains **Audio**, a multitrack recorder and editor with per-track volume, pan, mute, solo, EQ, compression and reverb, regions, tempo grid, metronome, cycle and overdubbing, plus a waveform editor with markers, noise reduction and loudness normalization (WAV, M4A and WebM export), and **Video**, a timeline editor with titles, a music and voice-over track, captions in SRT and WebVTT and an accessibility check for captions, contrast and flashing (MP4 or WebM export). **Tassello Grafica** contains **Immagini**, a photo editor with guided plans by goal (social media, portrait, landscape, document or receipt, product), framing, light, colour, curves, per-colour adjustments, detail, vignetting, looks and .cube LUTs, selections and masks for local adjustments, offline background removal without AI, healing, clone and red-eye tools, HEIC photos where the system can decode HEVC, the JPEG preview inside RAW files and a histogram described in words (JPEG, PNG and WebP export without camera data), and **Disegno**, a vector drawing tool for posts, stories, banners, flyers and icons with a pen and node editing, pencil, pressure-sensitive brush, an eraser that cuts strokes where it passes (or removes whole strokes), shapes, gradients, shadows, boolean operations that treat lines as lines, cutting with a line, path simplification, groups, smart guides, text on a curve that can be converted to paths, and images that keep their masks and cut-outs editable, saved as editable SVG with a title and description. Accessibility is a requirement, not an add-on: no tool is released unless it works with a screen reader and with the keyboard alone. Every app describes visual results in words and sounds (positions and overlaps, light and colours, scenes, levels), and the [accessibility statement](../ACCESSIBILITA.md) explains what has been evaluated against WCAG 2.2 AA (partially conformant) and the known limitations. The interface is currently in Italian.

To rebuild them from source, run `python ufficio/build.py`, `python media/build.py` and `python grafica/build.py`; the website pages are built with `python sito/build.py` from the templates in `sito/pagine/` and the texts in `sito/testi/`.

Licensed under the [EUPL 1.2](../LICENSE). Microsoft, Office, Word and Excel are trademarks of Microsoft Corporation; Tassello is not affiliated with Microsoft.
