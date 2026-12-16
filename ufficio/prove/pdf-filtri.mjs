// Prove dei filtri dei flussi PDF: node ufficio/prove/pdf-filtri.mjs
import zlib from 'node:zlib';
import { load, bytes, latin, test, eq, ok, run } from './pdf-base.mjs';
const { PdfLexer, PdfStream, pdfDecode, pdfInflate, pdfLzw, pdfAscii85, pdfAsciiHex, pdfRunLength, pdfPredictor, PDF_LIMITS } = load(['14-pdf-core.js', '14b-pdf-filters.js']);

const dict = s => new PdfLexer(bytes(`<<${s}>>`)).next();
async function decode(data, d = '/Filter/FlateDecode', limits = PDF_LIMITS) {
  const warnings = [], r = await pdfDecode(new PdfStream(dict(d), bytes(data)), c => warnings.push(c), { limits });
  return { ...r, warnings };
}
let testo = ''; for (let i = 0; i < 3000; i++) testo += `riga ${i * 7919 % 10007} del testo\n`;

test('Flate', async () => { const r = await decode(zlib.deflateSync(testo)); eq(latin(r.bytes) === testo, true); eq(r.warnings, []); eq(r.image, null); });
test('nessun filtro', async () => eq(latin((await decode('abc', '')).bytes), 'abc'));
for (const [nome, opt] of [['fisso', { strategy: zlib.constants.Z_FIXED }], ['dinamico', { level: 9 }], ['senza compressione', { level: 0 }]])
  test('decompressore nostro: ' + nome, () => { const r = pdfInflate(bytes(zlib.deflateSync(testo, opt))); eq(r.ok, true); ok(latin(r.bytes) === testo); });
test('Flate troncato', async () => {
  const r = await decode(zlib.deflateSync(testo).subarray(0, -40));
  ok(r.bytes.length > testo.length / 2 && testo.startsWith(latin(r.bytes)));
  eq(r.warnings, ['flusso-troncato']);
});
test('Flate rovinato a metà', async () => { const z = zlib.deflateSync(testo); z.fill(255, z.length >> 1); const r = await decode(z); ok(r.bytes.length > 1000); eq(r.warnings, ['flusso-troncato']); });
test('checksum errato', async () => { const z = zlib.deflateSync(testo); z[z.length - 1] ^= 255; const r = await decode(z); ok(latin(r.bytes) === testo); eq(r.warnings, []); });
test('byte in più in coda', async () => ok(latin((await decode(Buffer.concat([zlib.deflateSync(testo), Buffer.from('\r\n')]))).bytes) === testo));
test('Flate vuoto', async () => eq((await decode('')).bytes.length, 0));
test('bomba', async () => { const r = await decode(zlib.deflateSync(Buffer.alloc(5e6)), '/Filter/FlateDecode', { ...PDF_LIMITS, stream: 1e6 }); eq(r.warnings, ['flusso-troppo-grande']); ok(r.bytes.length <= 1e6); });
test('bomba RunLength', async () => eq((await decode(bytes(Array(40000).fill([129, 0]).flat()), '/Filter/RL', { ...PDF_LIMITS, stream: 1e6 })).warnings, ['flusso-troppo-grande']));

test('ASCII85', () => { eq(latin(pdfAscii85(bytes('87cURD]i,"Ebo80~>'))), 'Hello World!'); eq([...pdfAscii85(bytes('z 5sb~>'))], [0, 0, 0, 0, 65, 66]); });
test('ASCIIHex', () => eq(latin(pdfAsciiHex(bytes('48 65 6C6c 6F7>xx'))), 'Hellop'));
test('RunLength', () => eq(latin(pdfRunLength(bytes([2, 97, 98, 99, 254, 120, 128, 1, 2]))), 'abcxxx'));

// Compressore LZW di prova: cambia larghezza un codice prima (early 1) o al momento giusto (early 0).
function lzw(data, early) {
  let t, w, out = [], acc = 0, n = 0; const put = c => { acc = acc * 2 ** w + c; n += w; while (n >= 8) { n -= 8; const d = 2 ** n; out.push(Math.floor(acc / d)); acc %= d; } };
  const reset = () => { t = new Map(); for (let i = 0; i < 256; i++) t.set(String.fromCharCode(i), i); w = 9; }; let next = 258;
  reset(); put(256); let s = '';
  for (const ch of data) { if (t.has(s + ch)) { s += ch; continue; } put(t.get(s)); t.set(s + ch, next++); if (next + early > 2 ** w && w < 12) w++; if (next >= 4094) { put(256); reset(); next = 258; } s = ch; }
  put(t.get(s)); next++; if (next + early > 2 ** w && w < 12) w++; put(257); if (n) out.push(acc * 2 ** (8 - n)); return out;
}
for (const early of [1, 0]) test('LZW EarlyChange ' + early, async () => {
  const r = await decode(lzw(testo, early), `/Filter/LZWDecode/DecodeParms<</EarlyChange ${early}>>`); ok(latin(r.bytes) === testo, 'testo diverso');
});
test('LZW, esempio della specifica', () => eq([...pdfLzw(bytes([0x80, 0x0B, 0x60, 0x50, 0x22, 0x0C, 0x0C, 0x85, 0x01]))], [45, 45, 45, 45, 45, 65, 45, 45, 45, 66]));

const parms = (p, c, b, w) => ({ Predictor: p, Colors: c, BitsPerComponent: b, Columns: w });
test('predittore TIFF a 8 bit', () => eq([...pdfPredictor(bytes([1, 2, 3, 1, 1, 1, 5, 5, 5, 250, 251, 252]), parms(2, 3, 8, 2))], [1, 2, 3, 2, 3, 4, 5, 5, 5, 255, 0, 1]));
test('predittore TIFF a 16 bit', () => eq([...pdfPredictor(bytes([0, 255, 0, 1]), parms(2, 1, 16, 2))], [0, 255, 1, 0]));
test('predittore TIFF a 1 bit', () => eq([...pdfPredictor(bytes([0b11000000]), parms(2, 1, 1, 8))], [0b10000000]));
test('predittori PNG', () => eq([...pdfPredictor(bytes([0, 1, 2, 3, 1, 1, 1, 1, 2, 1, 1, 1, 3, 10, 10, 10, 4, 1, 1, 1]), parms(15, 1, 8, 3))],
  [1, 2, 3, 1, 2, 3, 2, 3, 4, 11, 17, 20, 12, 18, 21]));
test('ultima riga PNG incompleta', () => eq([...pdfPredictor(bytes([0, 1, 2, 3, 2, 1]), parms(12, 1, 8, 3))].slice(0, 4), [1, 2, 3, 2]));
test('due filtri in catena', async () => {
  const hex = zlib.deflateSync('ciao').toString('hex') + '>'; eq(latin((await decode(hex, '/Filter[/AHx/Fl]/DecodeParms[null null]')).bytes), 'ciao');
});
test('predittore dentro la catena', async () => eq([...(await decode(zlib.deflateSync(Buffer.from([2, 1, 1, 2, 1, 1])), '/Filter/Fl/DP<</Predictor 12/Columns 2>>')).bytes], [1, 1, 2, 2]));
for (const [n, k] of [['DCT', 'jpeg'], ['DCTDecode', 'jpeg'], ['JPXDecode', 'jpx'], ['CCF', 'ccitt'], ['JBIG2Decode', 'jbig2']])
  test('filtro di immagine ' + n, async () => { const r = await decode(zlib.deflateSync('dati'), `/Filter[/Fl/${n}]/DecodeParms[null<</K -1>>]`); eq(r.image.kind, k); eq(r.image.parms.get('K'), -1); eq(latin(r.bytes), 'dati'); });
test('filtro sconosciuto', async () => { const r = await decode('abc', '/Filter/Boh'); eq(r.warnings, ['filtro-sconosciuto']); eq(r.bytes.length, 0); });
await run('Filtri');
