// Prove dei filtri dei flussi PDF: node ufficio/prove/pdf-filtri.mjs
import zlib from 'node:zlib';
import { load, bytes, latin, test, eq, ok, run } from './pdf-base.mjs';
const { PdfLexer, PdfStream, pdfDecode, pdfInflate, pdfLzwSink, pdfA85Sink, pdfHexSink, pdfRunSink, pdfPredictor, PDF_LIMITS } = load(['14-pdf-core.js', '14b-pdf-filters.js']);

const dict = s => new PdfLexer(bytes(`<<${s}>>`)).next();
async function decode(data, d = '/Filter/FlateDecode', limits = PDF_LIMITS) {
  const warnings = [], r = await pdfDecode(new PdfStream(dict(d), bytes(data)), c => warnings.push(c), { limits });
  return { ...r, warnings };
}
let testo = ''; for (let i = 0; i < 3000; i++) testo += `riga ${i * 7919 % 10007} del testo\n`;

test('Flate', async () => { const r = await decode(zlib.deflateSync(testo)); eq(latin(r.bytes) === testo, true); eq(r.warnings, []); eq(r.image, null); });
test('nessun filtro', async () => eq(latin((await decode('abc', '')).bytes), 'abc'));
for (const [nome, opt] of [['fisso', { strategy: zlib.constants.Z_FIXED }], ['dinamico', { level: 9 }], ['senza compressione', { level: 0 }]])
  test('decompressore nostro: ' + nome, async () => { const r = await pdfInflate(bytes(zlib.deflateSync(testo, opt))); eq(r.ok, true); ok(latin(r.bytes) === testo); });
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

test('ASCII85', async () => { eq(latin((await pdfA85Sink(bytes('87cURD]i,"Ebo80~>'))).bytes()), 'Hello World!'); eq([...(await pdfA85Sink(bytes('z 5sb~>'))).bytes()], [0, 0, 0, 0, 65, 66]); });
test('ASCIIHex', async () => eq(latin((await pdfHexSink(bytes('48 65 6C6c 6F7>xx'))).bytes()), 'Hellop'));
test('RunLength', async () => eq(latin((await pdfRunSink(bytes([2, 97, 98, 99, 254, 120, 128, 1, 2]))).bytes()), 'abcxxx'));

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
test('LZW, esempio della specifica', async () => eq([...(await pdfLzwSink(bytes([0x80, 0x0B, 0x60, 0x50, 0x22, 0x0C, 0x0C, 0x85, 0x01]))).bytes()], [45, 45, 45, 45, 45, 65, 45, 45, 45, 66]));

const parms = (p, c, b, w) => ({ Predictor: p, Colors: c, BitsPerComponent: b, Columns: w });
test('decompressore nostro: dati a caso di ogni genere, interi e troncati', async () => { let s = 5; const rnd = n => (s = s * 48271 % 2147483647) % n; for (let i = 0; i < 120; i++) { const kind = i % 4, raw = Buffer.from(Array.from({ length: rnd(6000) }, (_, k) => kind === 0 ? rnd(256) : kind === 1 ? rnd(4) : kind === 2 ? Math.floor(256 * (rnd(1000) / 1000) ** 9) : k >> 5)), z = zlib.deflateSync(raw, { level: i % 10, strategy: i % 5, memLevel: 1 + i % 9 }), r = await pdfInflate(bytes(z)); eq(r.ok, true); ok(Buffer.compare(Buffer.from(r.bytes), raw) === 0, `giro ${i}`); const cut = await pdfInflate(bytes(z.subarray(0, z.length >> 1))); ok(Buffer.compare(Buffer.from(cut.bytes), raw.subarray(0, cut.bytes.length)) === 0, `troncato ${i}`); } });
test('predittori PNG contro la definizione', async () => { let s = 9; const rnd = n => (s = s * 48271 % 2147483647) % n; for (const [bpp, w] of [[1, 7], [3, 5], [4, 9], [6, 2]]) { const row = bpp * w, rows = 12, b = [], want = []; for (let y = 0; y < rows; y++) { const t = y < 5 ? y : rnd(5); b.push(t); for (let i = 0; i < row; i++) { const v = rnd(256), a = i >= bpp ? want[y * row + i - bpp] : 0, u = y ? want[(y - 1) * row + i] : 0, c = y && i >= bpp ? want[(y - 1) * row + i - bpp] : 0, q = a + u - c, [x, z, k] = [a, u, c].map(n => Math.abs(q - n)); b.push(v); want.push(v + [0, a, u, a + u >> 1, x <= z && x <= k ? a : z <= k ? u : c][t] & 255); } } eq([...await pdfPredictor(bytes(b), parms(15, bpp, 8, w))], want); if (b[0] === 0) for (const t of [3, 4]) { b[0] = t; const first = []; for (let i = 0; i < row; i++) { const a = i >= bpp ? first[i - bpp] : 0; first.push(b[i + 1] + (t === 3 ? a >> 1 : a) & 255); } eq([...await pdfPredictor(bytes(b.slice(0, row + 1)), parms(15, bpp, 8, w))], first); } } });
test('predittore TIFF a 8 bit', async () => eq([...await pdfPredictor(bytes([1, 2, 3, 1, 1, 1, 5, 5, 5, 250, 251, 252]), parms(2, 3, 8, 2))], [1, 2, 3, 2, 3, 4, 5, 5, 5, 255, 0, 1]));
test('predittore TIFF a 16 bit', async () => eq([...await pdfPredictor(bytes([0, 255, 0, 1]), parms(2, 1, 16, 2))], [0, 255, 1, 0]));
test('predittore TIFF a 1 bit', async () => eq([...await pdfPredictor(bytes([0b11000000]), parms(2, 1, 1, 8))], [0b10000000]));
test('predittori PNG', async () => eq([...await pdfPredictor(bytes([0, 1, 2, 3, 1, 1, 1, 1, 2, 1, 1, 1, 3, 10, 10, 10, 4, 1, 1, 1]), parms(15, 1, 8, 3))],
  [1, 2, 3, 1, 2, 3, 2, 3, 4, 11, 17, 20, 12, 18, 21]));
test('ultima riga PNG incompleta', async () => eq([...await pdfPredictor(bytes([0, 1, 2, 3, 2, 1]), parms(12, 1, 8, 3))].slice(0, 4), [1, 2, 3, 2]));
test('due filtri in catena', async () => {
  const hex = zlib.deflateSync('ciao').toString('hex') + '>'; eq(latin((await decode(hex, '/Filter[/AHx/Fl]/DecodeParms[null null]')).bytes), 'ciao');
});
test('predittore dentro la catena', async () => eq([...(await decode(zlib.deflateSync(Buffer.from([2, 1, 1, 2, 1, 1])), '/Filter/Fl/DP<</Predictor 12/Columns 2>>')).bytes], [1, 1, 2, 2]));
for (const [n, k] of [['DCT', 'jpeg'], ['DCTDecode', 'jpeg'], ['JPXDecode', 'jpx'], ['CCF', 'ccitt'], ['JBIG2Decode', 'jbig2']])
  test('filtro di immagine ' + n, async () => { const r = await decode(zlib.deflateSync('dati'), `/Filter[/Fl/${n}]/DecodeParms[null<</K -1>>]`); eq(r.image.kind, k); eq(r.image.parms.get('K'), -1); eq(latin(r.bytes), 'dati'); });
test('filtro sconosciuto', async () => { const r = await decode('abc', '/Filter/Boh'); eq(r.warnings, ['filtro-sconosciuto']); eq(r.bytes.length, 0); });
// Brotli (BrotliDecode, PDF 2.0): lo decomprime il browser dove sa farlo. Qui un decompressore finto, fatto con zlib, fa la parte del browser.
const finto = () => { const Vero = globalThis.DecompressionStream; globalThis.DecompressionStream = class { constructor(f) { if (f !== 'brotli') return new Vero(f); const parts = []; const ts = new TransformStream({ transform(c) { parts.push(Buffer.from(c)); }, flush(ctl) { try { ctl.enqueue(new Uint8Array(zlib.brotliDecompressSync(Buffer.concat(parts)))); } catch (e) { ctl.error(e); } } }); return ts; } }; return () => { globalThis.DecompressionStream = Vero; }; };
test('Brotli dove il browser lo sa decomprimere, anche con predittore', async () => {
  const torna = finto(); try { const r = await decode(zlib.brotliCompressSync(Buffer.from(testo, 'latin1')), '/Filter/BrotliDecode'); eq(latin(r.bytes) === testo, true); eq(r.warnings, []);
    const righe = Buffer.from([2, 1, 1, 1, 2, 0, 0, 0]), p = await decode(zlib.brotliCompressSync(righe), '/Filter/BrotliDecode/DecodeParms<</Predictor 12/Columns 3>>'); eq([...p.bytes], [1, 1, 1, 1, 1, 1]);
    const t = await decode(zlib.brotliCompressSync(Buffer.alloc(5000, 65)), '/Filter/BrotliDecode', { ...PDF_LIMITS, stream: 1000 }); eq(t.bytes.length, 1000); eq(t.warnings, ['flusso-troppo-grande']);
    // Un flusso minuscolo che si gonfia a dismisura si ferma presto, come Flate (al massimo circa 1.100 volte, più un mega).
    const z = zlib.brotliCompressSync(Buffer.alloc(64e6)), b = await decode(z, '/Filter/BrotliDecode'); ok(z.length < 2000 && b.bytes.length <= z.length * 1100 + (1 << 20), `${z.length} → ${b.bytes.length}`); eq(b.warnings, ['flusso-troppo-grande']); } finally { torna(); }
});
test('Brotli dove il browser non lo sa fare: avviso, niente errore', async () => { const r = await decode(zlib.brotliCompressSync(Buffer.from('abc')), '/Filter/BrotliDecode'); eq(r.bytes.length, 0); eq(r.warnings, ['filtro-sconosciuto']); });

await run('Filtri');
