// Prove del testo ricavato da un PDF: ordine di lettura, paragrafi, tabelle, tag. node ufficio/prove/pdf-testo.mjs
import { load, makePdf, onePage, test, eq, ok, run } from './pdf-base.mjs';
import { makeTtf, box } from './font-finti.mjs';
import { deflateSync } from 'node:zlib';
const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js', '14g-pdf-text.js']), { pdfOpen, pdfRead, pdfAsText } = M;
const F = '/Font<</F 9 0 R/B 8 0 R>>', fx = { 9: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', 8: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>' }, A4 = '/MediaBox[0 0 595 842]';
const esc = s => s.replace(/[\\()]/g, c => '\\' + c), T = (x, y, s, size = 10, f = 'F') => `BT /${f} ${size} Tf ${x} ${y} Td (${esc(Buffer.from(s, 'latin1').toString('latin1'))}) Tj ET\n`;
const col = (x, y, l, lead = 12, size = 10) => l.map((s, i) => T(x, y - i * lead, s, size)).join('');
const open = (c, extra = {}, page = A4, res = F) => pdfOpen(makePdf(onePage(c, res, { ...fx, ...extra }, page)));
const read = async (c, extra, page, res) => pdfRead(await open(c, extra, page, res), 0), text = async (...a) => pdfAsText(await read(...a)), kinds = r => r.blocks.map(b => b.kind);
const sound = r => { const go = b => { if (b.rows) return b.rows.forEach(l => l.forEach(go)); eq(b.runs.map(x => x.text).join(''), b.text); for (const x of b.runs) if (x.t) ok(x.from >= 0 && x.to <= x.t.text.length && x.from <= x.to, 'pezzo fuori dal testo'); }; r.blocks.forEach(go); };

const SX = ['Il primo paragrafo comincia nella colonna', 'di sinistra e prosegue per alcune righe che', 'riempiono tutta la larghezza disponibile fino', 'alla fine della colonna e poi ricomincia in'], DX = ['cima alla colonna di destra, dove termina il', 'discorso iniziato prima. Segue una seconda', 'frase abbastanza lunga da arrivare al bordo', 'e infine la chiusura del testo su due colonne.'];
test('due colonne: prima tutta la sinistra, poi la destra, anche se sono disegnate a righe', async () => { const r = await read(SX.map((s, i) => T(50, 700 - i * 12, s) + T(310, 700 - i * 12, DX[i])).join('')); sound(r); eq(r.order, 'dedotto'); eq(pdfAsText(r), [...SX, ...DX].join(' ')); });
test('titolo a tutta larghezza, tre colonne, riga a tutta larghezza in fondo', async () => {
  const c = [1, 2, 3].map(n => [`Colonna ${n}, prima riga di testo`, `seconda riga della colonna ${n} che`, `continua fino alla terza riga e`, `finisce con la quarta riga qui.`]);
  const r = await read(T(50, 760, 'Un titolo molto grande che attraversa tutte le colonne', 18, 'B') + c.map((l, i) => col(50 + i * 175, 700, l)).join('') + T(50, 600, 'Una riga finale che attraversa la pagina da una parte all’altra senza fermarsi alle colonne di sopra.'.replace('’', "'")));
  eq(kinds(r), ['h1', 'p', 'p', 'p', 'p']); eq(pdfAsText(r), ['Un titolo molto grande che attraversa tutte le colonne', ...c.map(l => l.join(' ')), "Una riga finale che attraversa la pagina da una parte all'altra senza fermarsi alle colonne di sopra."].join('\n'));
});
test('tabella: si legge per righe, con le celle su più righe riunite', async () => {
  const r = await read(col(50, 760, ['Ecco i prezzi di questo mese, validi per tutti i negozi della rete e per gli acquisti in linea.']) + T(50, 720, 'Articolo') + T(250, 720, 'Quantità'.replace('à', '\xe0')) + T(400, 720, 'Prezzo') + T(50, 700, 'Penna') + T(250, 700, '12') + T(400, 700, '1,50') + T(50, 680, 'Quaderno a righe') + T(250, 680, '3') + T(400, 680, '2,20') + T(50, 668, 'formato grande') + T(50, 648, 'Gomma') + T(250, 648, '1') + T(400, 648, '0,80'));
  eq(kinds(r), ['p', 'table']); eq(r.blocks[1].rows.map(l => l.map(c => c.text)), [['Articolo', 'Quantità', 'Prezzo'], ['Penna', '12', '1,50'], ['Quaderno a righe formato grande', '3', '2,20'], ['Gomma', '1', '0,80']]); eq(pdfAsText(r).split('\n')[1], 'Articolo\tQuantità\tPrezzo'); sound(r);
});
test('cella vuota in una tabella: le altre restano nella loro colonna', async () => { const r = await read(T(50, 720, 'Nome') + T(200, 720, 'Telefono') + T(350, 720, 'Nota') + T(50, 705, 'Anna') + T(350, 705, 'ok') + T(50, 690, 'Bruno') + T(200, 690, '0123') + T(350, 690, 'no')); eq(r.blocks[0].rows.map(l => l.map(c => c.text)), [['Nome', 'Telefono', 'Nota'], ['Anna', '', 'ok'], ['Bruno', '0123', 'no']]); });
test('paragrafi: rientro, riga vuota e parola spezzata a fine riga', async () => {
  eq(await text(col(50, 700, ['La prima riga di questo paragrafo arriva fino al bordo e la pa-', 'rola spezzata si ricompone; qui finisce.']) + T(62, 676, 'Il secondo paragrafo comincia con un rientro e prosegue ancora') + col(50, 664, ['nella riga dopo, dove termina dicendo cose utili a chi legge.']) + T(50, 630, 'Dopo una riga vuota ce ne comincia un terzo.')),
    'La prima riga di questo paragrafo arriva fino al bordo e la parola spezzata si ricompone; qui finisce.\nIl secondo paragrafo comincia con un rientro e prosegue ancora nella riga dopo, dove termina dicendo cose utili a chi legge.\nDopo una riga vuota ce ne comincia un terzo.');
  eq(await text(col(50, 700, ['Il documento del 2019-', '2020 parla di Emilia-', 'Romagna'])), 'Il documento del 2019-2020 parla di Emilia-Romagna');
});
test('elenchi: ogni voce per conto suo, con il suo segno', async () => { const r = await read(T(50, 700, '\x95') + T(70, 700, 'prima voce che prosegue') + T(70, 688, 'nella riga di sotto') + T(50, 676, '\x95') + T(70, 676, 'seconda voce') + T(50, 664, '\x95') + T(70, 664, 'terza voce')); eq(kinds(r), ['li', 'li', 'li']); eq(pdfAsText(r), '• prima voce che prosegue nella riga di sotto\n• seconda voce\n• terza voce'); const n = await read(T(50, 700, '1.') + T(70, 700, 'uno') + T(50, 688, '2.') + T(70, 688, 'due') + T(50, 676, '3.') + T(70, 676, 'tre')); eq(kinds(n), ['li', 'li', 'li']); eq(pdfAsText(n), '1. uno\n2. due\n3. tre'); });
test('nota a piè di pagina: dopo il testo, separata', async () => eq(await text(col(50, 700, ['Il testo della pagina cita una fonte autorevole e poi continua', 'con altre parole fino a concludersi in questo punto.']) + T(50, 60, '1 Autore, Titolo della fonte, Editore, 2020.', 7)), 'Il testo della pagina cita una fonte autorevole e poi continua con altre parole fino a concludersi in questo punto.\n1 Autore, Titolo della fonte, Editore, 2020.'));
test('indice con i puntini di guida: titolo e numero', async () => { const r = await read(T(50, 700, '1 Introduzione . . . . . . . . . . . . . . . . . .') + T(236, 700, '3') + T(50, 688, '2 Metodi..............................') + T(230, 688, '12')); eq(pdfAsText(r), '1 Introduzione\t3\n2 Metodi\t12'); });
test('titoli: dimensione, o grassetto da solo sulla riga', async () => { const body = y => col(50, y, ['Testo normale che occupa una riga intera della pagina e va', 'a capo una volta prima di finire.']); const r = await read(T(50, 780, 'Grande', 24) + T(50, 750, 'Medio', 15) + body(730) + T(50, 690, 'Un titoletto', 10, 'B') + body(676) + T(50, 640, 'Attenzione:', 10, 'B') + T(110, 640, 'non spegnere la macchina.')); eq(kinds(r), ['h1', 'h2', 'p', 'h3', 'p', 'p']); });
test('testo ruotato: un blocco a parte, leggibile', async () => { eq(await text(col(80, 700, ['Testo principale della pagina, scritto in orizzontale', 'su due righe.']) + 'BT /F 10 Tf 0 1 -1 0 30 300 Tm (Etichetta laterale) Tj ET'), 'Testo principale della pagina, scritto in orizzontale su due righe.\nEtichetta laterale'); const p = SX.map((s, i) => `BT /F 10 Tf 0 1 -1 0 ${100 + i * 12} 50 Tm (${s}) Tj ET`).join('\n'); eq(await text(p), SX.join(' ')); eq(await text(p, {}, A4 + '/Rotate 90'), SX.join(' ')); });
test('scansione storta con il testo riconosciuto: le righe restano righe', async () => { const a = 3 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); eq(await text('3 Tr ' + SX.flatMap((l, i) => [...l.matchAll(/\S+/g)].map(m => `BT /C 10 Tf ${c} ${s} ${-s} ${c} ${60 + m.index * 6 * c + i * 14 * s} ${600 + m.index * 6 * s - i * 14 * c} Tm (${m[0]}) Tj ET`)).join('\n'), {}, A4, F.replace('>>', '/C<</Type/Font/Subtype/Type1/BaseFont/Courier>>>>')), SX.join(' ')); });
const uni = (m) => ({ d: '', s: `1 begincodespacerange <00> <FF> endcodespacerange ${m.length} beginbfchar ${m.map(([c, t]) => `<${c}> <${t}>`).join(' ')} endbfchar` });
test('arabo con numeri e parole latine', async () => { const x = { 7: uni([['01', '0645'], ['02', '0631'], ['03', '062D'], ['04', '0628'], ['05', '0627'], ['06', '0020'], ['07', '0032'], ['08', '0035'], ['09', '0050'], ['0A', '0044'], ['0B', '0046']]), 6: `<</Type/Font/Subtype/Type1/BaseFont/Helvetica/ToUnicode 7 0 R/FirstChar 1/LastChar 11/Widths[${'500 '.repeat(11)}]>>` };
  // Disegnato da sinistra come si vede: «PDF 25 ابحرم»; si legge da destra.
  const r = await read('BT /A 10 Tf 100 700 Td <0504030201> Tj ET BT /A 10 Tf 85 700 Td <0708> Tj ET BT /A 10 Tf 65 700 Td <090A0B> Tj ET', x, A4, '/Font<</A 6 0 R>>'); eq(pdfAsText(r), 'مرحبا PDF 25'); });
test('giapponese verticale: colonne da destra a sinistra, senza spazi', async () => { const x = { 6: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-V/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/X/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>>>]/ToUnicode 7 0 R>>', 7: { s: '1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0001> <0050> <3042> endbfrange' } }, c = (X, l) => `BT /V 12 Tf ${X} 700 Td <${l.map(n => n.toString(16).padStart(4, '0')).join('')}> Tj ET\n`;
  eq(await text(c(364, [9, 10, 11]) + c(400, [1, 2, 3, 4]) + c(382, [5, 6, 7, 8]), x, A4, '/Font<</V 6 0 R>>'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => String.fromCharCode(0x3041 + n)).join('')); });
test('scansione, pagina bianca e font senza lettere restano distinti', async () => {
  const im = { 10: { d: '/Subtype/Image/Width 1/Height 1/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'x' } }, say = r => [r.scan, r.unreadable, r.blocks.length];
  eq(say(await read('q 500 0 0 700 40 60 cm /I Do Q', im, A4, '/XObject<</I 10 0 R>>')), [true, false, 0]); eq(say(await read('q 50 0 0 70 40 60 cm /I Do Q', im, A4, '/XObject<</I 10 0 R>>')), [false, false, 0]); eq(say(await read('')), [false, false, 0]);
eq(say(await read('BT /F 12 Tf 50 700 Td <0102030405> Tj ET')), [false, true, 0]);
});
test('contorni, testo fuori pagina e testo nascosto già visibile non si leggono', async () => { eq(await text('/Artifact BMC ' + T(50, 820, 'Intestazione') + 'EMC ' + T(50, 700, 'Testo') + T(700, 700, 'Fuori') + '3 Tr ' + T(50.4, 700.2, 'Testo') + '0 Tr '), 'Testo'); });
test('campi dei moduli: nome, valore e stato', async () => {
  const x = { 1: '<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[10 0 R 11 0 R 12 0 R]/DA(/F 0 Tf 0 g)/DR<<' + F + '>>>>>>', 10: '<</Subtype/Widget/FT/Tx/T(nome)/TU(Nome e cognome)/V(Mario Rossi)/DA(/F 10 Tf 0 g)/Rect[120 695 300 710]>>', 11: '<</Subtype/Widget/FT/Btn/T(socio)/AS/Off/V/Off/Rect[120 675 130 685]>>', 12: '<</Subtype/Widget/FT/Tx/T(citta)/DA(/F 10 Tf 0 g)/Rect[120 655 300 670]>>' };
  const r = await read(T(50, 699, 'Nome:') + T(50, 677, 'Socio') + T(50, 659, 'Residenza'), x, A4 + '/Annots[10 0 R 11 0 R 12 0 R]'), l = r.blocks.filter(b => b.kind === 'field'); eq(l.map(b => [b.alt, b.text]), [['Nome e cognome', 'Mario Rossi'], ['socio', 'casella non selezionata'], ['citta', 'vuoto']]); eq(pdfAsText(r), 'Nome:\nNome e cognome: Mario Rossi\nSocio\nsocio: casella non selezionata\nResidenza\ncitta: vuoto'); });

// Documenti con tag: il contenuto è disegnato in un ordine, la struttura ne dice un altro.
const tagged = (c, kids, extra = {}, root = '') => read(c, { 1: `<</Type/Catalog/Pages 2 0 R/MarkInfo<</Marked true>>/Lang(it-IT)/StructTreeRoot 30 0 R>>`, 30: `<</Type/StructTreeRoot/K 31 0 R${root}>>`, 31: `<</S/Document/P 30 0 R/K[${kids}]>>`, ...extra }, A4 + '/StructParents 0');
const mark = (n, s, t = 'P') => `/${t}<</MCID ${n}>>BDC ${s} EMC `, el = (s, k, more = '') => `<</S/${s}/P 31 0 R/Pg 3 0 R/K ${k}${more}>>`;
test('con i tag vince il loro ordine, e i ruoli personali si traducono', async () => { const r = await tagged(mark(0, T(50, 700, 'secondo')) + mark(1, T(50, 600, 'Primo')) + mark(2, T(50, 500, 'terzo')), '32 0 R 33 0 R 34 0 R', { 32: el('Titolone', 1), 33: el('P', '[0]'), 34: el('P', '<</Type/MCR/Pg 3 0 R/MCID 2>>') }, '/RoleMap<</Titolone/Intermedio/Intermedio/H1>>'); eq(r.order, 'tag'); eq(r.lang, 'it-IT'); eq(r.blocks.map(b => [b.kind, b.text]), [['h1', 'Primo'], ['p', 'secondo'], ['p', 'terzo']]); sound(r); });
test('figura con Alt, ActualText, E e Lang', async () => {
  const r = await tagged('/Figure<</MCID 0>>BDC 0 0 9 9 re f EMC ' + mark(1, T(50, 600, 'Ciao ')) + mark(2, T(80, 600, 'xyz')) + mark(3, T(50, 500, 'The end')) + mark(4, T(50, 400, 'ONU')), '32 0 R 33 0 R 35 0 R 36 0 R', { 32: el('Figure', 0, '/Alt(Un gatto sul tavolo)'), 33: el('P', '[1 34 0 R]'), 34: '<</S/Span/P 33 0 R/Pg 3 0 R/K 2/ActualText(mondo)>>', 35: el('P', 3, '/Lang(en-GB)'), 36: el('P', '[<</S/Span/Pg 3 0 R/K 4/E(Organizzazione delle Nazioni Unite)>>]') });
  eq(r.blocks.map(b => [b.kind, b.text, b.alt ?? null, b.runs?.[0]?.lang ?? b.lang ?? null]), [['figure', '', 'Un gatto sul tavolo', null], ['p', 'Ciao mondo', null, null], ['p', 'The end', null, 'en-GB'], ['p', 'ONU', null, null]]); eq(r.blocks[3].runs[0].title, 'Organizzazione delle Nazioni Unite'); eq(pdfAsText(r), 'Un gatto sul tavolo\nCiao mondo\nThe end\nONU'); });
test('tabella ed elenco con i tag', async () => { const c = ['Nome', 'Età'.replace('à', '\xe0'), 'Anna', '30'].map((s, i) => mark(i, T(50 + i % 2 * 100, 700 - (i >> 1) * 20, s))).join('') + mark(4, T(50, 600, '1.')) + mark(5, T(70, 600, 'voce')), k = (s, n, ...l) => `<</S/${s}/Pg 3 0 R/K[${n}]>>`; const r = await tagged(c, '32 0 R 33 0 R', { 32: el('Table', `[${k('TR', k('TH', 0) + k('TH', 1))}${k('TR', k('TD', 2) + k('TD', 3))}]`), 33: el('L', `[${k('LI', k('Lbl', 4) + k('LBody', 5))}]`) }); eq(r.blocks[0].rows.map(l => l.map(x => [x.text, !!x.head])), [[['Nome', true], ['Età', true]], [['Anna', false], ['30', false]]]); eq([r.blocks[1].kind, r.blocks[1].text], ['li', '1. voce']); });
test('tag incompleti: ciò che manca si aggiunge; tag quasi inutili: si deduce', async () => { const half = await tagged(mark(0, T(50, 700, 'Testo con il suo tag, abbastanza lungo')) + T(50, 600, 'senza tag'), '32 0 R', { 32: el('P', 0) }); eq([half.order, pdfAsText(half)], ['tag', 'Testo con il suo tag, abbastanza lungo\nsenza tag']); const none = await tagged(mark(0, T(50, 700, 'x')) + T(50, 760, 'Quasi tutta la pagina non ha alcun tag'), '32 0 R', { 32: el('P', 0) }); eq([none.order, pdfAsText(none)], ['dedotto', 'Quasi tutta la pagina non ha alcun tag\nx']); });
test('un elemento diviso fra due pagine dà a ognuna la sua parte', async () => { const o = { ...onePage(mark(0, T(50, 700, 'inizio')), F, { ...fx }, A4), 1: '<</Type/Catalog/Pages 2 0 R/StructTreeRoot 30 0 R>>', 2: '<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>', 5: `<</Type/Page/Parent 2 0 R${A4}/Contents 6 0 R/Resources<<${F}>>>>`, 6: { s: mark(0, T(50, 700, 'fine')) }, 30: '<</K 31 0 R>>', 31: '<</S/P/Pg 3 0 R/K[0 <</Type/MCR/Pg 5 0 R/MCID 0>>]>>' }, d = await pdfOpen(makePdf(o)); eq([pdfAsText(await pdfRead(d, 1)), pdfAsText(await pdfRead(d, 0))], ['fine', 'inizio']); });

// Difetti trovati dai revisori a metà strada.
const L1 = (s, n = 1) => `[${s}]`, k2 = (s, n, more = '') => `<</S/${s}/Pg 3 0 R/K[${n}]${more}>>`;
test('con i tag: un paragrafo con link e parti senza P resta uno, e parti lontane restano divise', async () => {
  const c = ['PDF.js', ' is a ', 'JavaScript library', ' that renders'].map((s, i) => mark(i, T([50, 80, 100, 182][i], 700, s))).join('') + mark(4, T(50, 660, 'Altro capoverso')); const r = await tagged(c, '32 0 R', { 32: k2('Div', `${k2('NonStruct', 0)}1 ${k2('Link', k2('Span', 2))}${k2('NonStruct', 3)}4`) }); eq(r.blocks.map(b => [b.kind, b.text]), [['p', 'PDF.js is a JavaScript library that renders'], ['p', 'Altro capoverso']]); sound(r);
});
test('tabella con i tag: celle vuote, intestazioni di riga, celle larghe, campo in una cella', async () => {
  const w = ['2024', '2025', 'Ricavi', '10', '20', 'Utile'], c = w.map((s, i) => mark(i, T(50 + i * 60, 700, s))).join(''); const tr = (...l) => k2('TR', l.join('')), r = await tagged(c, '32 0 R', { 32: k2('Table', tr(k2('TH', ''), k2('TH', 0), k2('TH', 1)) + tr(k2('TH', 2), k2('TD', 3), k2('TD', 4)) + tr(k2('TH', 5, '/A<</O/Table/Scope/Row>>'), k2('TD', '<</Type/OBJR/Obj 40 0 R>>', '/A[<</O/Layout>><</O/Table/ColSpan 2>>]'))), 40: '<</Subtype/Widget/FT/Tx/T(nota)/V(ok)/Rect[170 650 300 670]>>', 3: `<</Type/Page/Parent 2 0 R${A4}/Contents 4 0 R/Resources<<${F}>>/Annots[40 0 R]>>` });
  eq(kinds(r), ['table']); eq(r.blocks[0].rows.map(l => l.map(x => [x.text, x.side ?? null, x.cols ?? 1])), [[['', 'col', 1], ['2024', 'col', 1], ['2025', 'col', 1]], [['Ricavi', 'row', 1], ['10', null, 1], ['20', null, 1]], [['Utile', 'row', 1], ['nota: ok', null, 2]]]); sound(r);
});
test('con i tag: elenchi annidati, codice, titoli oltre il sesto, immagini senza descrizione', async () => {
  const c = ['uno', 'sotto', 'due', 'for x in y:', '  print x', 'Titolo'].map((s, i) => mark(i, T(50, 700 - i * 14, s))).join('') + '/Figure<</MCID 6>>BDC 0 0 9 9 re f EMC '; const r = await tagged(c, '32 0 R 33 0 R 34 0 R 35 0 R', { 32: k2('L', k2('LI', k2('LBody', '0 ' + k2('L', k2('LI', k2('LBody', 1))))) + k2('LI', k2('LBody', 2))), 33: k2('Code', '3 4'), 34: k2('H8', 5), 35: k2('Figure', 6, '/Lang(fr)/A<</O/Layout/BBox[0 0 9 9]>>') });
  eq(r.blocks.map(b => [b.kind, b.text, b.level ?? null]), [['li', 'uno', 1], ['li', 'sotto', 2], ['li', 'due', 1], ['code', 'for x in y:\nprint x', null], ['h8', 'Titolo', null], ['figure', '', null]]); eq([r.blocks[5].alt, r.blocks[5].lang, r.blocks[5].box], ['', 'fr', [0, 0, 9, 9]]);
});
test('elenco numerato col rientro: il numero resta con la sua voce', async () => { const l = ['Aprire il pacco e controllare che ci sia tutto quanto', 'dentro la scatola, comprese le viti e le istruzioni', 'Montare le gambe senza stringere le viti fino in fondo', 'perche servono ancora piccoli aggiustamenti finali', 'Girare il tavolo con attenzione insieme a qualcuno', 'e stringere tutte le viti con la chiave piu grande', 'Pulire il piano con un panno umido e poi asciugarlo', 'bene prima di appoggiarci sopra qualsiasi oggetto', 'Riporre gli attrezzi nella loro cassetta e metterla', 'al sicuro dove i bambini non possono arrivare mai', 'Conservare lo scontrino e il foglio della garanzia', 'per almeno due anni dal giorno dello stesso acquisto']; const c = l.map((s, i) => (i % 2 ? '' : T(50, 700 - i * 12, (i / 2 + 1) + '.')) + T(64, 700 - i * 12, s)).join(''); eq(await text(c), [0, 2, 4, 6, 8, 10].map(i => `${i / 2 + 1}. ${l[i]} ${l[i + 1]}`).join('\n')); });
test('indice: il numero del capitolo sta con il suo titolo, non in una colonna sua', async () => { const l = [['1', 'Introduzione'], ['', '1.1 Scopo'], ['', '1.2 Limiti'], ['2', 'Metodo'], ['', '2.1 Raccolta'], ['', '2.2 Analisi'], ['3', 'Risultati'], ['', '3.1 Tempi'], ['', '3.2 Costi'], ['', '3.3 Errori'], ['4', 'Conclusioni']]; const c = l.map(([n, s], i) => (n ? T(50, 700 - i * 14, n) : '') + T(62, 700 - i * 14, s) + T(300, 700 - i * 14, '' + (i + 7))).join(''), r = await read(c); eq(r.blocks[0].rows.map(x => x.map(y => y.text)), l.map(([n, s], i) => [(n ? n + ' ' : '') + s, '' + (i + 7)])); });
test('una scritta che entra in parte nel foglio ritagliato si legge', async () => { eq(await text(T(-60, 700, 'Comincia fuori dal foglio e continua dentro') + T(-200, 650, 'tutto fuori')), 'Comincia fuori dal foglio e continua dentro'); });
test('una lettera vuota che il font non spiega vale uno spazio', async () => { const x = { 7: { s: '1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <0061> <0002> <0062> endbfchar' }, 6: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/ToUnicode 7 0 R/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/X/CIDToGIDMap/Identity/DW 500/FontDescriptor 12 0 R/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>>>]>>', 12: '<</Type/FontDescriptor/FontName/X/Flags 4/FontFile2 13 0 R>>', 13: { s: makeTtf({ glyphs: [box(400), box(400), box(300), []], cmap: null }) } }; eq(await text('BT /A 10 Tf 100 700 Td <0001000200030002000300030001> Tj ET', x, A4, '/Font<</A 6 0 R>>'), 'ab b a'); });
test('testo oltre il bordo del foglio, e grassetto finto scritto due volte', async () => {
  eq(await text(T(50, 700, 'Dentro') + T(597, 700, 'R33') + T(560, 600, 'a cavallo')), 'Dentro\na cavallo'); const other = Array.from({ length: 20 }, (_, i) => T(50, 600 - i * 24, 'Riga ' + i)).join(''); eq((await text(T(50, 700, 'Scrivi qui') + other + T(50.2, 700, 'Scrivi qui'))).match(/Scrivi/g).length, 1);
  eq(await text('BT /F 10 Tf 50 700 Td [(E) 640 (E) (a) 530 (a) (c) 480 (c) (h) 530 (h)] TJ ET'), 'Each'); eq(await text(T(50, 700, 'palla e cassa')), 'palla e cassa');
});
test('righe corte di un indirizzo o di un indice restano righe; un paragrafo a capo resta intero', async () => {
  eq(await text(col(50, 700, ['Mario Rossi', 'Via Garibaldi 12', '20121 Milano', 'Italia'])), 'Mario Rossi\nVia Garibaldi 12\n20121 Milano\nItalia'); eq(await text(col(50, 700, ['Perche Hollywood ha ragione 124', 'Principi 130', 'Legge: durata della protezione 133', 'Legge: portata 136'])), 'Perche Hollywood ha ragione 124\nPrincipi 130\nLegge: durata della protezione 133\nLegge: portata 136');
  eq(await text(col(50, 700, ['Questo paragrafo occupa tutta la riga e quando finisce la', 'riga dopo comincia subito un altro discorso senza rientro', 'e senza punto', 'Il secondo discorso si distingue solo perche la riga prima', 'era corta e la parola seguente ci sarebbe stata comodamente.'])), 'Questo paragrafo occupa tutta la riga e quando finisce la riga dopo comincia subito un altro discorso senza rientro e senza punto\nIl secondo discorso si distingue solo perche la riga prima era corta e la parola seguente ci sarebbe stata comodamente.');
});
test('paragrafo allineato a destra: uno solo', async () => { const W = { a: 1 }, l = ['Questo testo allineato a destra ha', 'righe di lunghezza diversa una dalla', 'altra, ma resta un paragrafo solo', 'fino alla fine.']; const r = await read(l.map((s, i) => `BT /C 10 Tf ${400 - s.length * 6} ${700 - i * 12} Td (${s}) Tj ET`).join('\n'), {}, A4, '/Font<</C<</Type/Font/Subtype/Type1/BaseFont/Courier>>>>'); eq(pdfAsText(r), l.join(' ')); });
test('molte note piccole non fanno un titolo del testo; i numeri di pagina non sono titoli', async () => { const r = await read(col(50, 700, ['Questo e il testo vero della pagina, scritto in corpo', 'dodici su quattro righe, e non deve diventare', 'un titolo soltanto perche sotto ci sono molte note', 'scritte piccole.'], 15, 12) + col(50, 500, Array.from({ length: 6 }, (_, i) => `Nota piccola numero ${i}, piuttosto lunga e fitta, che serve soltanto a riempire la pagina con molte lettere in corpo sette.`), 9, 7) + T(300, 40, '27', 14)); eq(kinds(r).filter(k => k[0] === 'h'), []); });
test('grassetto: i nomi dei font di TeX e le indicazioni del font', async () => { const b = (base, d = '') => read(T(50, 700, 'Gli alberi', 10, 'B') + col(50, 680, ['Testo normale che occupa una riga intera della pagina e va', 'a capo una volta prima di finire.']), { 8: `<</Type/Font/Subtype/Type1/BaseFont/${base}/Encoding/WinAnsiEncoding${d ? '/FontDescriptor 12 0 R' : ''}>>`, 12: `<</Type/FontDescriptor/FontName/${base}${d}>>` }); for (const [n, d] of [['ABCDEF+NimbusRomNo9L-Medi'], ['CMBX10'], ['Strano', '/Flags 262176'], ['Strano', '/Flags 32/FontWeight 700']]) eq(kinds(await b(n, d)), ['h3', 'p'], n); eq(kinds(await b('Gotham-Medium'))[0], 'p'); });
test('campo a scelta: si legge la voce, non il codice, anche se due voci hanno lo stesso codice', async () => { const f = (n, s) => `<</Subtype/Widget/FT/Ch/T(c${n})/Parent 20 0 R/Rect[50 ${700 - n * 30} 200 ${720 - n * 30}]${s}>>`, x = { 20: '<</Opt[[(100)(Voce A)][(200)(Voce B)](Voce C)[(200)(Voce D)]]>>', 10: f(0, '/V(200)/I[3]'), 11: f(1, '/V(200)'), 12: f(2, '/V[(100)(Voce C)]'), 13: f(3, '/V(altro)'), 14: f(4, '/V(100)/I[3]') }; const r = await read(T(50, 780, 'x'), x, A4 + '/Annots[10 0 R 11 0 R 12 0 R 13 0 R 14 0 R]'); eq(r.blocks.filter(b => b.kind === 'field').map(b => b.text), ['Voce D', 'Voce B', 'Voce A, Voce C', 'altro', 'Voce A']); });
test('colonne di righe corte non allineate, e riquadri di commento a parte', async () => {
  const a = ['Dettagli', 'Limite di un buono', 'per ogni persona', 'Non cumulabile', 'con altre offerte', 'Vale fino a giugno'], b = ['Istruzioni', 'Consegnare il buono', 'alla cassa prima', 'di pagare il conto', 'insieme al documento']; eq((await text(a.map((s, i) => T(50, 700 - i * 12, s)).join('') + b.map((s, i) => T(250, 694 - i * 13.5, s)).join(''))).replace(/\n/g, ' '), [...a, ...b].join(' '));
  const r = await read(col(50, 700, SX) , { 30: '<</Subtype/FreeText/Rect[250 660 400 700]/Contents(Nota a margine)/AP<</N 31 0 R>>>>', 31: { d: `/Type/XObject/Subtype/Form/BBox[0 0 150 40]/Resources<<${F}>>`, s: T(2, 15, 'Nota a margine') } }, A4 + '/Annots[30 0 R]'); eq(pdfAsText(r), SX.join(' ') + '\nNota a margine');
});
test('etichette e valori sulla stessa riga si leggono per riga', async () => { const l = [['Intestatario della polizza:', 'Mario Rossi, via Verdi'], ['Data e ora di inizio:', '09/01/2015 ore 09:52'], ['Data e ora di scadenza:', '03/02/2016 ore 12:01'], ['Indirizzo di spedizione:', 'Milano, via Garibaldi 12']]; const r = await read(l.map(([a, b], i) => T(50, 700 - i * 14, a) + T(250, 700 - i * 14, b)).join('') + l.map(([a, b], i) => T(50, 640 - i * 14, a) + T(250, 640 - i * 14, b)).join('')); eq(kinds(r), ['table']); eq(r.blocks[0].rows[0].map(c => c.text), l[0]); });
test('tabella: una riga di totali più larga non unisce due colonne', async () => { const y = 700, r = await read([['Voce', 'Quanti', 'Prezzo', 'Tassa'], ['Penna rossa', '1', '250', '9%'], ['Gomma', '2', '120', '9%'], ['Riga', '3', '130', '9%']].map((l, i) => l.map((c, j) => T([50, 200, 300, 345][j], y - i * 16, c)).join('')).join('') + T(290, y - 64, 'Totale con la tassa') + T(50, y - 64, 'Fine')); eq(r.blocks[0].rows.map(l => l.length), [4, 4, 4, 4, 4]); eq(r.blocks[0].rows[1].map(c => c.text), ['Penna rossa', '1', '250', '9%']); });
test('arabo con le forme già composte: lettere normali', async () => { const x = { 7: uni([['01', 'FEE3'], ['02', 'FEAE'], ['03', 'FEA3']]), 6: `<</Type/Font/Subtype/Type1/BaseFont/Helvetica/ToUnicode 7 0 R/FirstChar 1/LastChar 3/Widths[500 500 500]>>` }; const r = await read('BT /A 10 Tf 100 700 Td <030201> Tj ET', x, A4, '/Font<</A 6 0 R>>'); eq(pdfAsText(r), 'مرح'); });
test('paragrafi staccati di una riga e mezza restano separati', async () => eq(await text(col(50, 700, ['Primo capoverso su due righe, la seconda arriva fino al bordo', 'della colonna proprio come la prima, senza finire col punto'], 14) + col(50, 665, ['Secondo capoverso su due righe, la seconda arriva fino al bor', 'do della colonna proprio come la prima, senza finire in punto'], 14) + col(50, 630, ['Terzo capoverso su due righe, la seconda arriva fino al bordo', 'della colonna proprio come la prima, senza finire col punto'], 14)).then(t => t.split('\n').length), 3));
test('punti elenco: numero attaccato, numeri composti, titolo centrato', async () => { eq(kinds(await read(col(50, 700, ['9. Link alla pagina 9', '10.Link alla pagina 10', '11.Link alla pagina 11']))), ['li', 'li', 'li']); eq(kinds(await read(col(50, 700, ['1.1 Primo punto da trattare', '1.2 Secondo punto da trattare']))), ['li', 'li']); const r = await read(T(250, 720, '1. Sezione', 10, 'B') + col(50, 700, ['Testo normale che occupa una riga intera della pagina e che va poi a capo una volta sola, prima di', 'finire.'])); eq(kinds(r), ['h3', 'p']); eq(await text(T(50, 700, '3.14 e il valore')), '3.14 e il valore'); });
test('etichette in fondo alla riga, a destra, restano per conto loro', async () => eq(await text(col(50, 700, ['MARIO ROSSI, rappresentato dalla madre e dal suo amico', 'piu vicino GIOVANNA ROSSI']) + T(330, 676, 'Ricorrente') + T(50, 664, 'e') + col(50, 652, ['IL MINISTRO PER LA ISTRUZIONE, la Repubblica e il suo', 'PROCURATORE GENERALE'])).then(t => t.split('\n').map(s => s.trim())), ['MARIO ROSSI, rappresentato dalla madre e dal suo amico piu vicino GIOVANNA ROSSI', 'Ricorrente', 'e', 'IL MINISTRO PER LA ISTRUZIONE, la Repubblica e il suo PROCURATORE GENERALE']));
test('gli elementi di contorno si danno a parte, per poterli selezionare', async () => { const r = await read('/Artifact BMC ' + T(50, 820, 'Intestazione') + 'EMC ' + T(50, 700, 'Testo')); eq(pdfAsText(r), 'Testo'); eq(r.deco.map(b => b.text), ['Intestazione']); });
test('un nome di campo senza senso non si legge; testo in parte illeggibile lo dice', async () => { const r = await read(T(50, 700, 'Testo che si legge bene'), { 10: '<</Subtype/Widget/FT/Tx/T(undefined)/Rect[50 600 100 620]>>' }, A4 + '/Annots[10 0 R]'); const f = r.blocks.at(-1); eq([f.alt, f.what, f.box], ['senza nome', 'Campo', [50, 600, 100, 620]]); });

test('mutanti: poche lettere illeggibili non rendono illeggibile la pagina, molte sì', async () => {
  eq((await read(T(50, 700, 'Testo che si legge bene') + 'BT /F 12 Tf 50 680 Td <01> Tj ET')).unreadable, false);
  eq((await read(T(50, 700, 'ab') + 'BT /F 12 Tf 50 680 Td <0102030405> Tj ET')).unreadable, true);
});
test('mutanti: un link sopra una parte della riga non toglie né ripete lettere', async () => {
  const link = r => `<</Subtype/Link/Rect[${r}]/A<</S/URI/URI(https://example.org/)>>>>`, at = (c, r) => read(c, { 10: link(r) }, A4 + '/Annots[10 0 R]');
  for (const r of ['45 695 400 712', '80 695 140 712', '45 695 62 712']) eq(pdfAsText(await at(T(50, 700, '1 Introduzione generale 3'), r)), '1 Introduzione generale 3', r);
  eq((await at(T(50, 700, 'Xyz e altro'), '45 695 56 712')).blocks[0].runs.map(u => [u.text, !!u.link]), [['X', true], ['yz e altro', false]]);
});
test('mutanti: il corpo del testo è la grandezza che pesa di più fra quelle su più di due righe', async () => {
  const body = y => col(50, y, ['Testo normale della pagina che prosegue a lungo per riempire', 'la riga intera e poi ancora la seconda riga del capoverso,', 'e una terza riga per avere un corpo di testo vero e proprio.']);
  eq(kinds(await read(T(50, 790, 'Primo titolo', 16) + body(760) + T(50, 650, 'Secondo titolo', 16) + body(620) + T(50, 510, 'Terzo titolo', 16) + body(480))), ['h2', 'p', 'h2', 'p', 'h2', 'p']);
  eq(kinds(await read(T(40, 790, 'Una scritta grande e lunga in cima alla pagina', 12 * 1.8) + body(740) + T(40, 600, 'Una seconda scritta grande e lunga in fondo', 12 * 1.8))), ['h1', 'p', 'h1']);
});
test('mutanti: un elemento con i tag senza ruolo va a capo solo dove cambia la scritta', async () => {
  const r = await tagged(mark(0, T(50, 700, 'Prima riga del testo')) + mark(1, T(50, 688, 'seconda riga dello stesso')) + mark(2, T(50, 676, 'Riga in grassetto', 10, 'B')), '32 0 R', { 32: el('Div', '[0 1 2]') });
  eq(r.blocks.map(b => b.text), ['Prima riga del testo seconda riga dello stesso', 'Riga in grassetto']);
});
test('mutanti: un widget senza tipo di campo, o senza riquadro, non è un campo', async () => {
  for (const w of ['<</Subtype/Widget/T(x)/V(valore)/Rect[50 600 100 620]>>', '<</Subtype/Widget/FT/Tx/T(x)/V(valore)>>']) eq((await read(T(50, 700, 'Testo della pagina'), { 10: w }, A4 + '/Annots[10 0 R]')).blocks.map(b => b.kind), ['p'], w);
});
test('mutanti: fra cinese e latino lo spazio segue la regola latina, fra due cinesi quella larga', async () => {
  const x = { 7: uni([['01', '6F22'], ['02', '5B57']]), 6: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/ToUnicode 7 0 R/FirstChar 1/LastChar 2/Widths[1000 1000]>>' }, cjk = (X, h) => `BT /A 10 Tf ${X} 700 Td <${h}> Tj ET `;
  eq(await text(cjk(50, '0102') + T(75, 700, 'PDF'), x, A4, '/Font<</A 6 0 R/F 9 0 R>>'), '漢字 PDF');
  eq(await text(cjk(50, '0102') + cjk(75, '0201'), x, A4, '/Font<</A 6 0 R/F 9 0 R>>'), '漢字字漢');
});
test('mutanti: una voce di elenco col segno, scritta più grande, resta una voce', async () => {
  const body = col(50, 700, ['Testo normale della pagina che prosegue a lungo per riempire', 'la riga intera e poi ancora la seconda riga del capoverso,', 'e una terza riga per avere un corpo di testo vero e proprio.']);
  eq(kinds(await read(body + T(50, 640, '\x95', 14) + T(70, 640, 'Voce grande', 14) + T(50, 620, '\x95', 14) + T(70, 620, 'Altra voce', 14))), ['p', 'li', 'li']);
});
test('mutanti: il grassetto fa un titolo solo se è meno di metà della pagina', async () => {
  eq(kinds(await read(T(50, 700, 'Titolo forte', 10, 'B') + T(50, 680, 'Testo piano.'))), ['p', 'p']);
  eq(kinds(await read(T(50, 700, 'Titolo forte', 10, 'B') + T(50, 680, 'Testo piano e un po'))), ['h3', 'p']);
});
test('mutanti: dove cominciano molte righe comincia una colonna, anche se una riga ci arriva quasi attaccata', async () => {
  const l = [['Nome', 'Mario'], ['Cognome', 'Rossi'], ['Telefono', '06 1234'], ['Posta', 'mario@example.org'], ['Citta', 'Roma'], ['Paese', 'Italia'], ['Luogo e data di nascita completi', 'Roma, 1 gennaio']];
  const r = await read(l.map(([a, b], i) => T(50, 700 - i * 14, a) + T(200, 700 - i * 14, b)).join('')), t = r.blocks.find(b => b.kind === 'table');
  eq(t?.rows.at(-1).map(c => c.text), ['Luogo e data di nascita completi', 'Roma, 1 gennaio']);
});
test('mutanti: quando un insieme di pezzi è prosa', async () => {
  const P = l => M.pdfProse(l.map(([w, n]) => ({ x0: 0, x1: w, n })));
  eq([[[120, 20], [100, 31], [150, 22]], [[170, 33], [80, 8], [200, 13], [110, 20], [120, 14]]].map(P), [true, true]);
  eq([[[40, 16], [50, 36], [140, 38], [140, 15], [70, 37], [30, 40]], [[70, 16], [120, 33], [10, 10], [170, 22], [60, 21], [70, 22]], [[120, 12], [150, 27], [110, 33], [200, 25], [10, 23]]].map(P), [false, false, false]);
});
test('mutanti: una riga rientrata, centrata solo per caso, comincia un capoverso', async () => {
  eq((await read(T(50, 700, 'Prima riga di un capoverso qualunque') + T(62, 688, 'Nuovo capoverso che rientra un poco'))).blocks.length, 2);
});
test('mutanti: colonne staccate contano tutte le distanze fra le righe; colonne che si toccano non hanno un canale', async () => {
  const S = l => l.map(([x0, x1, y, size, n]) => ({ x0, x1, y, size, n, ps: [{ text: 'testo' }] }));
  eq(M.pdfApart(S([[58, 131, 101, 11, 3], [54, 133, 120, 11, 37], [54, 132, 140, 11, 44], [54, 128, 161, 11, 41]]), S([[337, 522, 102, 10, 58], [329, 435, 117, 10, 44], [333, 580, 132, 10, 44], [337, 515, 150, 10, 48], [337, 458, 166, 10, 39]])), true);
  eq(M.pdfGutter(S([[58, 238, 101, 15, 15], [54, 303, 121, 12, 54], [54, 212, 139, 11, 15], [50, 230, 157, 11, 8], [54, 307, 176, 11, 21], [54, 305, 195, 11, 15], [58, 297, 214, 12, 7], [58, 126, 233, 11, 47], [313, 412, 101, 12, 60], [309, 399, 121, 12, 60], [313, 499, 143, 12, 27], [305, 380, 164, 12, 60], [305, 490, 186, 12, 47]])), null);
});
test('mutanti: le colonne si confrontano con la grandezza della seconda riga; sei pezzi bastano per cercarle', async () => {
  const S = l => l.map(([x0, x1, y, size, n], i) => ({ x0, x1, y, size, n, ps: [{ text: 'testo' }], id: i }));
  eq(M.pdfApart(S([[58, 302, 102, 11, 25], [50, 301, 115, 11, 58], [50, 119, 128, 11, 49], [50, 207, 139, 11, 11], [50, 289, 153, 11, 58], [54, 286, 166, 11, 24]]), S([[325, 519, 101, 15, 11], [321, 476, 108, 9, 39], [329, 440, 118, 15, 57], [329, 575, 125, 9, 50], [325, 532, 132, 9, 46], [325, 433, 140, 9, 25], [329, 532, 150, 13, 23], [321, 564, 157, 9, 36]])), false);
  const all = S([[58, 202, 102, 10, 54], [58, 132, 120, 10, 59], [54, 171, 140, 10, 21], [54, 185, 160, 10, 29], [318, 388, 101, 8, 46], [322, 400, 123, 11, 43], [318, 404, 144, 8, 49], [318, 472, 164, 8, 55], [318, 395, 186, 8, 48], [326, 570, 206, 10, 17]]);
  eq(M.pdfColumns(all, false).map(l => l.map(s => s.id)), [[0, 1, 2], [4, 5, 6], [3, 7, 8, 9]]);
});

// Ostili.
const quick = async (p, ms = 6000) => { const t = performance.now(), r = await p; ok(performance.now() - t < ms, `${Math.round(performance.now() - t)} ms`); return r; };
test('ostile: albero dei tag circolare, con rimandi ripetuti', async () => eq(pdfAsText(await quick(tagged(mark(0, T(50, 700, 'uno')), '32 0 R 32 0 R 31 0 R 30 0 R', { 32: el('P', '[0 0 0 32 0 R 31 0 R]') }, '/RoleMap<</P/Q/Q/P>>'))), 'uno'));
test('ostile: albero profondo 100.000 livelli', async () => { const x = {}; for (let i = 0; i < 1e5; i++) x[100 + i] = `<</S/Div/Pg 3 0 R/K ${101 + i} 0 R>>`; x[100 + 1e5] = '<</S/P/Pg 3 0 R/K 0>>'; const r = await quick(tagged(mark(0, T(50, 700, 'in fondo al pozzo')), '100 0 R', x)); eq(pdfAsText(r), 'in fondo al pozzo'); });
test('ostile: un milione di figli', async () => eq(pdfAsText(await quick(tagged(mark(0, T(50, 700, 'testo')), '33 0 R '.repeat(1e6) + '32 0 R', { 32: el('P', 0), 33: '<</S/P/Pg 3 0 R/K[]>>' }), 12e3)), 'testo'));
test('ostile: 20.000 scritte sparse e una riga di 200.000 lettere', async () => { let s = 7; const rnd = n => (s = s * 16807 % 2147483647) % n; await quick(read(Array.from({ length: 2e4 }, () => T(rnd(560), rnd(800), 'ab' + rnd(99), 4 + rnd(9))).join(''))); await quick(read('BT /F .01 Tf 1 1 Td (' + 'a b '.repeat(5e4) + ') Tj ET')); });
// Rilievi della revisione di sicurezza. sciolto: finisce in fretta e non blocca mai a lungo chi sta usando l'app.
const sciolto = async (go, tot = 8000, stop = 400) => { let worst = 0, last = performance.now(), on = true; const tick = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; if (on) setImmediate(tick); }; setImmediate(tick); await new Promise(r => setImmediate(r)); const t0 = performance.now(); try { return await go(); } finally { await new Promise(r => setImmediate(r)); on = false; const all = performance.now() - t0; ok(all < tot, `dura ${Math.round(all)} ms`); ok(worst < stop, `blocca ${Math.round(worst)} ms`); } };
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(''), td = (x, y, t) => `1 0 0 1 ${x} ${y} Tm (${t}) Tj `, BT = s => `BT /F 6 Tf ${s}ET`, big = n => `(${'a'.repeat(n)})`, conNote = (a, x = {}) => read('', { 3: `<</Type/Page/Parent 2 0 R${A4}/Contents 4 0 R/Resources<<${F}>>/Annots[${a}]>>`, ...x });
test('tabella con sotto una riga fatta di testo e campo', async () => { const c = T(50, 700, 'Voce') + T(200, 700, 'Importo') + T(50, 685, 'Affitto') + T(200, 685, '500') + T(50, 670, 'Luce') + T(200, 670, '80') + T(50, 659, 'Tot'); const r = await read(c, { 3: `<</Type/Page/Parent 2 0 R${A4}/Contents 4 0 R/Resources<<${F}>>/Annots[<</Subtype/Widget/FT/Tx/T(totale)/V(580)/Rect[200 656 260 668]>>]>>` }); eq(kinds(r), ['table', 'p', 'field']); });
test('ostile: una stringa da 1 MB richiamata da migliaia di elementi, note e campi', async () => {
  await sciolto(() => tagged(mark(0, T(50, 700, 'x')), el('Span', 0, '/ActualText 12 0 R/Alt 12 0 R/E 12 0 R').repeat(3000), { 12: big(1e6) }));
  await sciolto(() => conNote('<</Subtype/Text/Contents 12 0 R/T 12 0 R>>'.repeat(400), { 12: big(4e6) }));
  const x = { 12: big(4e6) }; for (let i = 0; i < 40; i++) x[100 + i] = `<</T 12 0 R/TU 12 0 R/Parent ${100 + (i + 1) % 40} 0 R>>`; await sciolto(() => conNote('<</Subtype/Widget/Rect[0 0 9 9]/Parent 100 0 R>>'.repeat(40), x));
  await sciolto(() => conNote(`<</Subtype/Widget/FT/Ch/Rect[0 0 9 9]/V[${'12 0 R '.repeat(50)}]>>`.repeat(20), { 12: big(4e6) }));
  await sciolto(() => conNote('<</Subtype/Widget/FT/Tx/Rect[0 0 9 9]/V 12 0 R>>'.repeat(50), { 12: { d: '/Filter/FlateDecode', s: deflateSync(Buffer.alloc(3e7, 97)).toString('latin1') } }));
});
test('ostile: un testo sostitutivo lungo ripetuto su migliaia di pezzi', async () => { const n = 3000, r = await sciolto(() => tagged(`BT /F 6 Tf ${rep(n, i => `/Span<</MCID ${i}>>BDC ${td(i % 60 * 10, 790 - (i / 60 | 0) * 3, 'x')}EMC `)}ET`, rep(n, i => el('Span', i, '/ActualText 12 0 R')), { 12: big(20000) })); ok(pdfAsText(r).length < 2.5e6, 'troppo testo: ' + pdfAsText(r).length); ok(r.warnings.some(w => w.code === 'pagina-troppo-complessa'), 'non lo dice'); });
test('ostile: una pagina fitta di scritte diverse si legge in tempo lineare, non quadratico', async () => {
  const pagina = n => Array.from({ length: n }, (_, i) => T(i * 37 % 280, i * 91 % 390, 'a' + i, 5)).join(''), tempo = async n => { const c = pagina(n), t = performance.now(); await read(c); return performance.now() - t; };
  await tempo(5000); const a = await tempo(20000), b = await tempo(80000); ok(b / a < 7, `20.000 scritte ${Math.round(a)} ms, 80.000 ${Math.round(b)} ms`);
});
test('ostile: una tabella enorme fatta di poche scritte, e righe che non fanno tabella', async () => {
  const r = await sciolto(() => read(BT(rep(1000, i => td(i * 14, 7900, 'x')) + rep(1000, i => td(0, 7890 - i * 7, 'a') + td(14, 7890 - i * 7, 'b'))), {}, '/MediaBox[0 0 14400 8000]')); ok(r.blocks.reduce((s, b) => s + (b.rows ? b.rows.length * b.rows[0].length : 0), 0) <= 20000, 'troppe celle');
  await sciolto(() => read(BT(rep(12000, i => { const y = (12000 - i) * 7, o = i % 3 * 8; return td(o, y, 'aaaaaa') + td(o + 40 - i % 2 * 12, y, 'bbbbbb'); })), {}, '/MediaBox[0 0 600 90000]'));
  await sciolto(() => read(BT(rep(12000, i => td(0, (12000 - i) * 7, '-') + td(40, (12000 - i) * 7, 'bb'))), {}, '/MediaBox[0 0 600 90000]'));
});
test('ostile: un paragrafo che continua in migliaia di fasce, e 200.000 scritte sulla stessa riga', async () => {
  const s = 'lorem ipsum dolor sit amet consect'; await sciolto(() => read(BT(rep(6000, i => { const y = (6000 - i) * 20; return td(0, y, s) + td(150, y, s) + td(50, y - 9, s + 'etur'); })), {}, '/MediaBox[0 0 600 120020]'));
  eq((await sciolto(() => read(BT(rep(200000, i => td(i * 20, 10, 'x'))), {}, '/MediaBox[0 0 4000000 20]'), 15000, 1500)).unreadable, false);
});
test('ostile: elenco di figli che contiene sé stesso, e lo stesso campo richiamato mezzo milione di volte', async () => {
  await sciolto(() => tagged(mark(0, T(50, 700, 'x')), '', { 31: '[<</S/Sect/Pg 3 0 R/K 31 0 R>>]' }), 800);
  const n = 10000, x = { 3: `<</Type/Page/Parent 2 0 R${A4}/Annots[${rep(n, i => `${100 + i} 0 R `)}]>>`, 31: `<</S/Document/Pg 3 0 R/K[${rep(n, i => `<</Type/OBJR/Obj ${100 + i} 0 R>>`)}${`<</Obj ${99 + n} 0 R>>`.repeat(2e5)}]>>` }; for (let i = 0; i < n; i++) x[100 + i] = '<</Subtype/Widget/FT/Tx/T(a)/Rect[0 0 9 9]>>'; await sciolto(() => tagged('', '', x));
});
test('testo invisibile e caratteri di controllo: si leggono ma non finiscono negli appunti', async () => {
  const r = await read(T(50, 700, 'Visibile') + '3 Tr ' + T(50, 650, 'Nascosto')); eq(r.blocks.map(b => [b.text, b.runs.every(x => x.mute)]), [['Visibile', false], ['Nascosto', true]]);
  const u = Array.from('curl\r\n\x1b]0;\x07‮a​b\u{e0049}c', c => c).join(''), hex = Buffer.from('﻿' + u, 'utf16le').swap16().toString('hex'); eq((await tagged(mark(0, T(50, 700, 'x')), el('P', 0, `/ActualText<${hex}>`))).blocks[0].text, 'curl ]0; abc');
});
// Font non inclusi con nome cinese, di Taiwan, giapponese o coreano: il testo è nella codifica a due byte del paese.
const vecchio = (base, hex, w = 500) => read(`BT /L 12 Tf 50 700 Td <${hex}> Tj ET`, { 7: `<</Type/Font/Subtype/TrueType/BaseFont/${base}/Encoding/WinAnsiEncoding/FirstChar 0/LastChar 255/Widths[${Array(256).fill(w).join(' ')}]/FontDescriptor<</Flags 4/FontName/X/FontBBox[0 -200 1000 1000]/Ascent 1000/Descent -200/CapHeight 1000/ItalicAngle 0/StemV 80>>>>` }, A4, '/Font<</L 7 0 R>>');
test('font cinese non incluso con nome in GBK: il testo è cinese', async () => eq(pdfAsText(await vecchio('#CB#CE#CC#E5', 'C4BFC2BC20B9D8D3DA')), '目录 关于'));
test('SimSun_GB2312, MingLiU, MS-Mincho, Batang: GBK, Big5, Shift_JIS, EUC-KR', async () => {
  eq(pdfAsText(await vecchio('SimSun_GB2312', 'D6D0CEC4')), '中文'); eq(pdfAsText(await vecchio('MingLiU', 'A4A4A4E5')), '中文'); eq(pdfAsText(await vecchio('MS-Mincho', '93FA967B')), '日本'); eq(pdfAsText(await vecchio('Batang', 'C7D1B1B9')), '한국');
});
test('lo stesso font con testo occidentale accentato resta occidentale', async () => { eq(pdfAsText(await vecchio('SimSun', '636166E920617520666F6E64')), 'café au fond'); eq(pdfAsText(await vecchio('Arial', 'C4BFC2BC')), 'Ä¿Â¼'); });

// Ombre e contorni: la stessa scritta ripetuta un punto più in là, spezzata in pezzi diversi a ogni copia.
test('scritta ripetuta con piccolo spostamento e pezzi diversi: si legge una volta', async () => {
  const c = (x, y, parti) => `BT /F 40 Tf 1 0 0 1 ${x} ${y} Tm ${parti} ET`;
  const t = await text(c(100, 600, '(On) Tj (e-) Tj (St) Tj (op) Tj') + c(100.05, 600, '(On) Tj [(e-) (S)] TJ [(to) (p)] TJ') + c(98.9, 601.1, '(On) Tj [(e-) (S) (t)] TJ (op) Tj') + c(98.95, 601.1, '[(On) (e-) (S)] TJ [(to) (p)] TJ') + T(50, 400, 'Altro testo'));
  eq(t, 'One-Stop\nAltro testo');
});
test('scritte diverse nello stesso punto: una parola fatta di lettere di altre scritte resta', async () => { const t = await text('BT /F 20 Tf 50 700 Td (ax) Tj ET BT /F 20 Tf 50 700 Td (yb) Tj ET BT /F 20 Tf 50 700 Td (ab) Tj ET'); eq(t.replace(/\s/g, '').length, 6); });
test('la stessa parola ripetuta più avanti sulla riga resta due volte', async () => eq(await text('BT /F 20 Tf 50 700 Td (ab) Tj (ab) Tj ( ab) Tj ET'), 'abab ab'));

// La spaziatura fra lettere (Tc) dopo l'ultima lettera di un pezzo è spazio vuoto: conta per decidere se c'è uno spazio fra le parole.
test('spaziatura fra lettere in fondo a un pezzo: lo spazio fra le parole si vede', async () => {
  eq(await text('BT /F 40 Tf 50 700 Td 8 Tc (SS) Tj 0 Tc 69.36 0 Td (OL) Tj ET'), 'SS OL');
  eq(await text('BT /F 40 Tf 50 700 Td 2 Tc (SS) Tj 0 Tc 57.36 0 Td (OL) Tj ET'), 'SSOL');
});

// Una parola scritta un poco inclinata subito dopo un'altra dritta è un'altra parola (Poppler e MuPDF fanno lo stesso).
test('parola inclinata di pochi gradi attaccata a una dritta: c\'è uno spazio', async () => {
  eq(await text('BT /F 40 Tf 1 0 0 1 50 700 Tm (YOUR) Tj ET BT /F 40 Tf .9986 .0523 -.0523 .9986 145 700 Tm (One) Tj ET'), 'YOUR One');
  eq(await text('BT /F 40 Tf 1 0 0 1 50 700 Tm (YOU) Tj ET BT /F 40 Tf 1 0 0 1 125.6 700 Tm (R) Tj ET'), 'YOUR');
});

test('scritta verticale ripetuta quasi nello stesso punto: una volta', async () => { const v = (x) => `BT /V 20 Tf ${x} 700 Td <00410042> Tj ET`; const r = await read(v(100) + v(100.5), { 9: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-V/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/X/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor<</Flags 4/FontName/X>>>>]/ToUnicode 10 0 R>>', 10: { s: '/CIDInit /ProcSet findresource begin 12 dict begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0041> <5404> <0042> <6587> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end' } }, undefined, '/Font<</V 9 0 R>>'); eq(pdfAsText(r).replace(/\s/g, ''), '各文'); });

test('riga con spazi doppi scritta due volte, con altro in mezzo: una volta', async () => eq(await text(T(50, 700, 'Prima.   Dopo') + T(50, 600, 'Altro') + T(50, 700, 'Prima.   Dopo')), 'Prima.   Dopo\nAltro'));

await run('Testo');
