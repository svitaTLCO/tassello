// Prove della lettura degli oggetti PDF: node ufficio/prove/pdf-oggetti.mjs
import { load, bytes, latin, test, eq, ok, throws, run } from './pdf-base.mjs';
const { PdfLexer, pdfText, PDF_EOF, PdfOp, PdfName, PdfRef } = load(['14-pdf-core.js']);

const one = s => new PdfLexer(bytes(s)).next();
const all = s => { const l = new PdfLexer(bytes(s)), out = []; for (let o; (o = l.next()) !== PDF_EOF;) out.push(o); return out; };
const txt = s => latin(one(s).bytes);

test('numeri', () => eq(all('12 -3.5 .25 +7 4.'), [12, -3.5, .25, 7, 4]));
test('numeri malformati', () => eq(all('--5 1.2.3 6-3 -'), [-5, 1.2, 6, 0]));
test('nome con #', () => eq(one('/A#20B').name, 'A B'));
test('nome vuoto', () => { const a = all('/ 3'); eq(a[0].name, ''); eq(a[1], 3); });
test('stringa con parentesi e ottali', () => eq(txt('(a(b)\\051\\n)'), 'a(b))\n'));
test('stringa con a capo tolto e CRLF', () => eq(txt('(a\\\r\nb\r\nc)'), 'ab\nc'));
test('esadecimale dispari', () => eq([...one('<414>').bytes], [0x41, 0x40]));
test('riferimento', () => { const d = one('<</K 3 0 R/N 3>>'); ok(d.get('K') instanceof PdfRef); eq(d.get('K').num, 3); eq(d.get('N'), 3); });
test('RG non è un riferimento', () => { const a = all('1 0 0 RG'); eq(a.slice(0, 3), [1, 0, 0]); ok(a[3] instanceof PdfOp); eq(a[3].op, 'RG'); });
test('riferimenti in un elenco', () => eq(one('[3 0 R 4 0 R 5]').map(x => x.num ?? x), [3, 4, 5]));
test('commento', () => eq(all('1 % due\n3'), [1, 3]));
test('valori fissi', () => eq(all('true false null'), [true, false, null]));
test('dizionario non chiuso', () => eq(one('<</A 1').get('A'), 1));
test('dizionario interrotto da endobj', () => { const a = all('<</A 1 /B endobj'); eq(a[0].get('A'), 1); eq(a[0].get('B'), undefined); eq(a[1].op, 'endobj'); });
test('elenco interrotto da endobj', () => { const a = all('[1 2 endobj'); eq(a[0], [1, 2]); eq(a[1].op, 'endobj'); });
test('chiusura di troppo', () => eq(all('] >> 5').at(-1), 5));
test('troppo profondo', () => throws(() => one('['.repeat(5000)), /profond/));
test('operatori', () => eq(all("f* ' T*").map(o => o.op), ['f*', "'", 'T*']));
test('testo UTF-16', () => eq(pdfText(one('<FEFF00E8>')), 'è'));
test('testo UTF-8', () => eq(pdfText(one('<EFBBBFC3A8>')), 'è'));
test('testo PDFDocEncoding', () => eq(pdfText(one('(caff\\350 \\240 \\204)')), 'caffè € —'));
test('le parole chiave non diventano nomi ereditati', () => eq(one('<</A 1>>').get('constructor'), undefined));
await run('Oggetti');
