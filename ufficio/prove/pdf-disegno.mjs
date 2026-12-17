// Prove dell'interprete dei contenuti PDF: tracciati, colori, testo e form: node ufficio/prove/pdf-disegno.mjs
import { load, bytes, latin, makePdf, onePage, test, eq, ok, rejects, run } from './pdf-base.mjs';
import { makeCanvas, makePath, rgb } from './contesto-finto.mjs';
import { makeTtf, box } from './font-finti.mjs';
const { pdfOpen, pdfViewport, pdfRender, pdfColorSpace, pdfFunction, PdfLexer, PdfStream, PdfDict } = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']);

// Disegna la prima pagina di un PDF su un canvas finto; p(x, y) dà il colore in punti PDF (origine in basso a sinistra, pagina 200 x 200).
async function draw(content, { res = '', extra = {}, page, opts = {}, limits } = {}) {
  const doc = await pdfOpen(makePdf(onePage(content, res, extra, page)), { limits }), pg = doc.pages[0], v = pdfViewport(pg, opts.scale || 1), cv = makeCanvas(Math.ceil(v.w), Math.ceil(v.h)), c = cv.ctx;
  const r = await pdfRender(doc, pg, c, { makePath, makeCanvas, ...opts }), k = opts.scale || 1;
  c.warnings = r.warnings.map(w => w.code); c.texts = r.texts; c.p = (x, y) => rgb(c.pixel(x * k, v.h - y * k)); return c;
}
const obj = s => new PdfLexer(bytes(s)).next(), W = [255, 255, 255], K = [0, 0, 0], R = [255, 0, 0], G = [0, 255, 0], B = [0, 0, 255];
const limits = (m, [x0, y0, x1, y1]) => { const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), X = p.map(a => a[0]), Y = p.map(a => a[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };

for (const r of [0, 90, 180, 270]) test('rotazione ' + r, () => {
  const p = { box: [50, 100, 250, 500], rotate: r }, v = pdfViewport(p, 1);
  eq([v.w, v.h], r % 180 ? [400, 200] : [200, 400]); eq(limits(v.matrix, p.box), [0, 0, v.w, v.h]);
  // L'angolo in basso a sinistra gira in senso orario: in alto a sinistra, in alto a destra, in basso a destra.
  eq([50 * v.matrix[0] + 100 * v.matrix[2] + v.matrix[4], 50 * v.matrix[1] + 100 * v.matrix[3] + v.matrix[5]], { 0: [0, 400], 90: [0, 0], 180: [200, 0], 270: [400, 200] }[r]);
});
test('pagina enorme: la scala si riduce', async () => { const p = { box: [0, 0, 1e6, 1e6], rotate: 0 }, v = pdfViewport(p, 1); ok(v.w * v.h <= 16.1e6 && v.scale < 1); });

test('sfondo bianco e rettangolo', async () => { const c = await draw('1 0 0 rg 20 20 60 60 re f'); eq(c.p(50, 50), R); eq(c.p(10, 10), W); eq(c.warnings, []); eq(c.depth, 0); });
test('scala', async () => { const c = await draw('1 0 0 rg 20 20 60 60 re f', { opts: { scale: 2 } }); eq(c.canvas.width, 400); eq(c.p(79, 79), R); eq(c.p(82, 79), W); });
test('curve c, v, y', async () => { const c = await draw('0 0 m 1 2 3 4 5 6 c 7 8 9 10 v 11 12 13 14 y h S'); eq(c.strokes[0].path, [['M', 0, 0], ['C', 1, 2, 3, 4, 5, 6], ['C', 5, 6, 7, 8, 9, 10], ['C', 11, 12, 13, 14, 13, 14], ['Z']]); });
test('riempimento pari-dispari', async () => { const c = await draw('0 0 100 100 re 25 25 50 50 re f* 100 100 100 100 re 125 125 50 50 re f'); eq(c.p(50, 50), W); eq(c.p(10, 10), K); eq(c.p(150, 150), K); });
test('b, B, s e n', async () => { const c = await draw('1 0 0 RG 0 1 0 rg 10 w 20 20 60 60 re B 100 20 m 160 20 l 160 80 l b 20 120 m 60 120 l 60 160 l s 0 0 200 200 re n'); eq(c.fills.length, 2); eq(c.strokes.length, 3); eq(c.p(20, 50), R); eq(c.p(50, 50), G); eq(c.strokes[2].path.at(-1), ['Z']); });
test('ritaglio W n, annullato da Q', async () => { const c = await draw('q 0 0 50 50 re W n 0 0 100 100 re f Q 150 150 20 20 re f'); eq(c.p(25, 25), K); eq(c.p(75, 75), W); eq(c.p(160, 160), K); });
test('ritaglio W* pari-dispari', async () => { const c = await draw('0 0 100 100 re 25 25 50 50 re W* n 0 0 200 200 re f'); eq(c.p(50, 50), W); eq(c.p(10, 10), K); });
test('stile delle linee', async () => { const c = await draw('4 w 1 J 2 j 3 M [6 2] 1 d 0 0 m 50 0 l S'), s = c.strokes[0]; eq([s.width, s.cap, s.join, s.miter, s.dash, s.offset], [4, 'round', 'bevel', 3, [6, 2], 1]); });
test('tratteggio non valido', async () => { const c = await draw('[0 0] 0 d 0 0 m 50 0 l S [-1 (a)] 0 d 0 0 m 50 0 l S'); eq(c.strokes.map(s => s.dash), [[], []]); });
test('linea di spessore zero: un pixel', async () => { const c = await draw('0 w 0 50 m 100 50 l S 4 0 0 4 0 0 cm 0 w 0 20 m 20 20 l S'); eq(c.strokes.map(s => s.width), [1, .25]); });
test('rettangolo senza altezza: si vede', async () => { const c = await draw('1 0 0 rg 20 50 100 0 re f'); eq(c.strokes.length, 1); eq(c.strokes[0].color, 'rgb(255,0,0)'); });
test('cm annidati', async () => { const c = await draw('q 2 0 0 2 10 10 cm q 1 0 0 1 20 20 cm 0 0 10 10 re f Q Q 0 0 5 5 re f'); eq(c.p(60, 60), K); eq(c.p(45, 45), W); eq(c.p(2, 2), K); });
test('Q di troppo e q mai chiusi', async () => { const c = await draw('Q Q q q 0 0 10 10 re f'); eq(c.fills.length, 1); eq(c.depth, 0); });
test('mezzo milione di q', async () => { const c = await draw('q '.repeat(5e5) + '1 0 0 rg 20 20 60 60 re f'); eq(c.p(50, 50), R); ok(c.maxDepth < 2000); eq(c.depth, 0); });
test('operatore sconosciuto', async () => { const c = await draw('1 2 boh 0 0 10 10 re f'); eq(c.warnings, ['operatore-sconosciuto']); eq(c.p(5, 5), K); });
test('nomi come quelli di JavaScript', async () => { const c = await draw('1 constructor /toString cs /X cs 1 0 0 rg 20 20 60 60 re f'); eq(c.p(50, 50), R); eq(c.warnings, ['operatore-sconosciuto', 'colore-sconosciuto', 'colore-sconosciuto']); });
test('operatore sconosciuto dentro BX EX', async () => eq((await draw('BX 1 boh EX 0 0 10 10 re f')).warnings, []));
test('operatori attaccati', async () => { const c = await draw('1 0 0 rg 20 20 60 60 refq Q'); eq(c.p(50, 50), R); });
test('argomenti in meno e in più', async () => { const c = await draw('5 re 1 2 3 1 0 0 rg 9 9 20 20 60 60 re f'); eq(c.p(50, 50), R); eq(c.warnings, ['argomenti-mancanti']); eq(c.p(15, 15), W); });
test('elenchi annidati senza fine', async () => { const c = await draw('[ '.repeat(5e4) + '] '.repeat(5e4) + 'pippo 1 0 0 rg 20 20 60 60 re f'); eq(c.p(50, 50), R); ok(c.warnings.length > 0); });
test('solo rumore', async () => { const c = await draw('1 0 0 rg 20 20 60 60 re f ' + 'xyz '.repeat(5000) + '0 0 200 200 re f'); eq(c.p(50, 50), R); ok(c.warnings.includes('contenuto-illeggibile')); });
test('tetto degli operatori', async () => { const c = await draw('1 0 0 rg 20 20 60 60 re f ' + 'q Q '.repeat(100) + '0 0 200 200 re f', { limits: { ops: 50 } }); eq(c.p(50, 50), R); ok(c.warnings.includes('pagina-troppo-complessa')); });
test('contenuti spezzati e uno mancante', async () => { const c = await draw('', { page: '/MediaBox[0 0 200 200]/Contents[5 0 R 9 0 R 6 0 R]/X', extra: { 5: { s: '1 0 0 rg 20 20' }, 6: { s: '60 60 re f' } } }); eq(c.p(50, 50), R); });
test('annotazioni: avviso', async () => eq((await draw('', { page: '/MediaBox[0 0 200 200]/Annots[5 0 R]', extra: { 5: '<</Type/Annot/Subtype/Text>>' } })).warnings, ['annotazioni']));
test('solo collegamenti: nessun avviso', async () => eq((await draw('', { page: '/MediaBox[0 0 200 200]/Annots[5 0 R]', extra: { 5: '<</Type/Annot/Subtype/Link>>' } })).warnings, []));
test('si ferma con signal', async () => { const a = new AbortController(); a.abort(); await rejects(draw('0 0 1 1 re f', { opts: { signal: a.signal } }), 'interrotto'); });
test('cede il controllo', async () => { let n = 0; const t = setInterval(() => n++, 0); await draw('0 0 1 1 re f '.repeat(20000), { opts: { yieldMs: 2 } }); clearInterval(t); ok(n > 2); });

// Colori
const cs = async (s, extra = {}) => { const doc = await pdfOpen(makePdf(onePage('', '', extra))); const o = await pdfColorSpace(doc, obj(s), null); o.codes = doc.warnings.map(w => w.code); return o; };
test('Gray e RGB', async () => { eq((await cs('/DeviceGray')).rgb([.5]).map(Math.round), [128, 128, 128]); eq((await cs('/DeviceRGB')).rgb([1, .5, 0]).map(Math.round), [255, 128, 0]); eq((await cs('/DeviceRGB')).rgb([2, -1, 0]), [255, 0, 0]); });
test('CMYK', async () => { const c = await cs('/DeviceCMYK'); eq(c.n, 4); eq(c.initial, [0, 0, 0, 1]); eq(c.rgb([0, 0, 0, 1]), K); eq(c.rgb([0, 0, 0, 0]), W); eq(c.rgb([1, 1, 1, 1]), K); const y = c.rgb([0, 0, 1, 0]); ok(y[0] > 240 && y[1] > 220 && y[2] < 60); const r = c.rgb([0, 1, 1, 0]); ok(r[0] > 200 && r[1] < 60 && r[2] < 70); });
test('CalGray, CalRGB, ICCBased', async () => {
  eq((await cs('[/CalGray<</Gamma 2.2>>]')).rgb([1]), W); eq((await cs('[/CalRGB<</WhitePoint[.9505 1 1.089]/Gamma[2.2 2.2 2.2]/Matrix[.4124 .2126 .0193 .3576 .7152 .1192 .1805 .0722 .9505]>>]')).rgb([1, 0, 0]), R); eq((await cs('[/ICCBased 5 0 R]', { 5: { d: '/N 4', s: 'x' } })).n, 4); eq((await cs('[/ICCBased 5 0 R]', { 5: { d: '/N 1', s: 'x' } })).rgb([0]), K);
  const lab = await cs('[/ICCBased 5 0 R]', { 5: { d: '/N 3/Alternate[/Lab<</WhitePoint[.9642 1 .8249]>>]', s: 'x' } }); ok(lab.rgb([100, 0, 0]).every(v => v > 250));
});
test('Lab', async () => { const c = await cs('[/Lab<</WhitePoint[.9642 1 .8249]/Range[-128 127 -128 127]>>]'); ok(c.rgb([100, 0, 0]).every(v => v > 250)); eq(c.rgb([0, 0, 0]).map(Math.round), K); const r = c.rgb([54, 81, 70]); ok(r[0] > 245 && r[1] < 30 && r[2] < 30, String(r)); });
test('Indexed', async () => { const c = await cs('[/Indexed/DeviceRGB 1<FF0000 0000FF>]'); eq(c.n, 1); eq(c.rgb([1]), B); eq(c.rgb([9]), B); eq((await cs('[/Indexed/DeviceRGB 3<FF0000>]')).rgb([2]), K); });
test('Separation e DeviceN', async () => {
  const f = '<</FunctionType 2/Domain[0 1]/C0[1 1 1]/C1[0 0 1]/N 1>>'; eq((await cs(`[/Separation/Blu/DeviceRGB ${f}]`)).rgb([1]), B); eq((await cs(`[/Separation/Blu/DeviceRGB ${f}]`)).initial, [1]);
  eq((await cs('[/DeviceN[/A/B]/DeviceRGB 5 0 R]', { 5: { d: '/FunctionType 4/Domain[0 1 0 1]/Range[0 1 0 1 0 1]', s: '{0}' } })).rgb([1, 1]), [255, 255, 0]);
});
test('spazio colore per nome dalle risorse e sconosciuto', async () => {
  const c = await draw('/C cs 1 scn 20 20 60 60 re f', { res: '/ColorSpace<</C[/Separation/Z/DeviceRGB<</FunctionType 2/Domain[0 1]/C0[1 1 1]/C1[0 0 1]/N 1>>]>>' }); eq(c.p(50, 50), B);
  const d = await draw('/X cs 0 1 0 sc 20 20 60 60 re f'); eq(d.p(50, 50), G); eq(d.warnings, ['colore-sconosciuto']);
});
test('g, k, G e colore iniziale di cs', async () => { const c = await draw('1 0 0 rg /DeviceGray cs 0 0 10 10 re f .5 g 20 0 10 10 re f 0 0 0 1 k 40 0 10 10 re f'); eq([c.p(5, 5), c.p(25, 5), c.p(45, 5)], [K, [128, 128, 128], K]); });
test('separazione None: non si disegna', async () => eq((await draw('/C cs 1 scn 0 0 10 10 re f', { res: '/ColorSpace<</C[/Separation/None/DeviceGray<</FunctionType 2/Domain[0 1]/N 1>>]>>' })).p(5, 5), W));

// Funzioni
const fn = async (s, extra = {}) => pdfFunction(await pdfOpen(makePdf(onePage('', '', extra))), obj(s));
test('funzione 0', async () => { const f = await fn('5 0 R', { 5: { d: '/FunctionType 0/Domain[0 1]/Range[0 1]/Size[3]/BitsPerSample 8', s: Uint8Array.from([0, 255, 0]) } }); eq([f([0]), f([.25]), f([.5]), f([1]), f([7])], [[0], [.5], [1], [0], [0]]); });
test('funzione 0 a due ingressi, 16 bit', async () => { const f = await fn('5 0 R', { 5: { d: '/FunctionType 0/Domain[0 1 0 1]/Range[0 1]/Size[2 2]/BitsPerSample 16', s: Uint8Array.from([0, 0, 255, 255, 0, 0, 255, 255]) } }); eq(f([.5, .3]), [.5]); eq(f([1, 1]), [1]); });
test('funzione 2 e 3', async () => { const f = await fn('<</FunctionType 3/Domain[0 1]/Bounds[.5]/Encode[0 1 1 0]/Functions[<</FunctionType 2/Domain[0 1]/C0[0]/C1[1]/N 1>><</FunctionType 2/Domain[0 1]/C0[0]/C1[10]/N 2>>]>>'); eq([f([.25]), f([.5]), f([.75]), f([1])], [[.5], [10], [2.5], [0]]); });
test('funzione 4', async () => {
  const p = async (s, x, n = 1) => (await fn('5 0 R', { 5: { d: `/FunctionType 4/Domain[${'-100 100 '.repeat(x.length)}]/Range[${'-1000 1000 '.repeat(n)}]`, s } }))(x);
  eq(await p('{2 mul 1 add}', [3]), [7]); eq(await p('{dup 0 lt {neg} {10 add} ifelse}', [-4]), [4]); eq(await p('{dup 0 lt {neg} {10 add} ifelse}', [4]), [14]); eq(await p('{3 1 roll}', [1, 2, 3], 3), [3, 1, 2]);
  eq(await p('{exch sub 2 exp sqrt}', [5, 2]), [3]); eq(await p('{2 copy add 2 index}', [1, 2], 4), [1, 2, 3, 1]); eq(await p('{cvi 7 3 idiv 7 3 mod 90 sin 1 1 atan}', [2.7], 5), [2, 2, 1, 1, 45]); eq(await p('{true {1} if pop -3.5 truncate 2.5 round 3 2 bitshift}', [0], 4), [0, -3, 3, 12]);
});
test('funzione rovinata', async () => eq((await fn('5 0 R', { 5: { d: '/FunctionType 4/Domain[0 1]/Range[0 1 0 1]', s: '{boh add add }' } }))([.5]).length, 2));

// Testo: un font in cui A (65) è un quadrato 0-500 largo 600.
const F = '/Font<</F 10 0 R>>', font = { 10: '<</Type/Font/Subtype/TrueType/BaseFont/X/FirstChar 32/Widths[300]/LastChar 32/FontDescriptor 11 0 R/Encoding/WinAnsiEncoding>>', 11: '<</Type/FontDescriptor/Flags 32/MissingWidth 600/FontFile2 12 0 R>>', 12: { s: makeTtf({ glyphs: [null, { c: box(500) }], cmap: [[3, 1, 4, { 65: 1 }]] }) } };
test('sovrastampa detta anche per le scritte con font incorporato', async () => { const r = await draw('/O gs 0 0 0 1 k .5 0 0 0 k BT /F 50 Tf 10 10 Td (A) Tj ET', { res: F + '/ExtGState<</O<</OP true/op true/OPM 1>>>>', extra: font }); ok(JSON.stringify(r.warnings).includes('sovrastampa'), JSON.stringify(r.warnings)); });
const write = (s, o = {}) => draw(s, { res: F, extra: { ...font, ...o.extra }, ...o });
test('testo incorporato', async () => { const c = await write('1 0 0 rg BT /F 100 Tf 20 20 Td (A) Tj ET'); eq(c.p(45, 45), R); eq(c.p(75, 45), W); eq(c.texts, [{ text: 'A', matrix: [100, 0, 0, 100, 20, 20], width: 60 }]); });
const xs = c => c.fills.map(f => f.m[4]), ys = c => c.fills.map(f => 200 - f.m[5]);
test('Tc, Tw, Tz', async () => { eq(xs(await write('BT /F 10 Tf 2 Tc (AA) Tj ET')), [0, 8]); eq(xs(await write('BT /F 10 Tf 5 Tw (A A) Tj ET')), [0, 14]); eq(xs(await write('BT /F 10 Tf 50 Tz 2 Tc (AA) Tj ET')), [0, 4]); });
test('TL, T*, TD, apostrofo e virgolette', async () => { eq(ys(await write('BT /F 10 Tf 0 100 Td 12 TL (A) Tj T* (A) Tj (A) \' 1 2 (A) " 0 -20 TD (A) Tj T* (A) Tj ET')), [100, 88, 76, 64, 44, 24]); });
test('Ts e Tm', async () => eq(ys(await write('BT /F 10 Tf 1 0 0 1 0 50 Tm 3 Ts (A) Tj ET')), [53]));
test('TJ', async () => { const c = await write('BT /F 10 Tf [(A) -400 (A) 100 (A)] TJ ET'); eq(xs(c), [0, 10, 15]); eq(c.texts.map(t => [t.text, t.width]), [['A AA', 21]]); });
test('modi del testo', async () => {
  const n = async m => { const c = await write(`BT /F 10 Tf ${m} Tr (A) Tj ET 0 0 200 200 re f`); return [c.fills.length - 1, c.strokes.length, c.texts.length]; };
  eq([await n(0), await n(1), await n(2), await n(3)], [[1, 0, 1], [0, 1, 1], [1, 1, 1], [0, 0, 1]]);
  const c = await write('BT /F 100 Tf 7 Tr 20 20 Td (A) Tj ET 1 0 0 rg 0 0 200 200 re f'); eq(c.p(45, 45), R); eq(c.p(90, 90), W);
});
test('spessore del testo tracciato', async () => { const c = await write('2 w BT /F 100 Tf 1 Tr 20 20 Td (A) Tj ET'), s = c.strokes[0]; eq(s.width * Math.hypot(s.m[0], s.m[1]), 2); });
test('font non incorporato: lettere di sistema con la larghezza del PDF', async () => { const c = await draw('BT /F 20 Tf 10 10 Td (Ab) Tj ET', { res: F, extra: { 10: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>' } }); eq(c.said.map(s => s.text), ['A', 'b']); const s = c.said; eq(s[1].m[4] - s[0].m[4], 20 * .667); const px = parseFloat(/(\d+)px/.exec(s[0].font)[1]); eq(px * .5 * s[0].m[0], 20 * .667); ok(s[0].m[3] > 0); });
test('testo senza Tf', async () => { const c = await draw('BT (ciao) Tj ET 1 0 0 rg 20 20 60 60 re f'); eq(c.warnings, ['testo-senza-font']); eq(c.p(50, 50), R); });
test('font mancante', async () => { const c = await draw('BT /Boh 20 Tf (A) Tj ET 1 0 0 rg 20 20 60 60 re f'); ok(c.warnings.includes('risorsa-mancante')); eq(c.p(50, 50), R); });
test('testo senza corrispondenza: avviso', async () => { const c = await draw('BT /F 20 Tf <0001> Tj ET', { res: F, extra: { ...font, 10: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[13 0 R]>>', 13: '<</Subtype/CIDFontType2/FontDescriptor 11 0 R/DW 600>>', 12: { s: makeTtf({ glyphs: [null, { c: box(500) }] }) } } }); eq(c.warnings, ['testo-non-leggibile']); eq(c.fills.length, 1); });
test('scrittura verticale', async () => { const c = await draw('BT /F 10 Tf 50 100 Td <00010001> Tj ET', { res: F, extra: { ...font, 10: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-V/DescendantFonts[13 0 R]>>', 13: '<</Subtype/CIDFontType2/FontDescriptor 11 0 R/DW 1000>>' } }); eq(xs(c), [45, 45]); eq(ys(c), [91.2, 81.2]); });

// Type 3 e form
const t3 = (s, d = '') => ({ 10: `<</Type/Font/Subtype/Type3/FontMatrix[.01 0 0 .01 0 0]/FontBBox[0 0 0 0]/FirstChar 97/LastChar 97/Widths[100]/Encoding<</Differences[97/q]>>/CharProcs<</q 14 0 R>>${d}>>`, 14: { s } });
test('Type 3', async () => { const c = await draw('1 0 0 rg BT /F 50 Tf 20 20 Td (aa) Tj ET', { res: F, extra: t3('100 0 0 0 50 50 d1 0 1 0 rg 0 0 50 50 re f') }); eq([c.p(30, 30), c.p(80, 30), c.p(55, 30)], [R, R, W]); eq(c.texts[0].width, 100); });
test('Type 3 a colori', async () => eq((await draw('1 0 0 rg BT /F 50 Tf 20 20 Td (a) Tj ET', { res: F, extra: t3('100 0 d0 0 1 0 rg 0 0 50 50 re f') })).p(30, 30), G));
test('Type 3 che richiama sé stesso', async () => ok((await draw('BT /F 50 Tf (a) Tj ET', { res: F, extra: t3('100 0 d0 BT /F 1 Tf (a) Tj ET') })).warnings.includes('annidamento')));
const form = (d, s) => ({ 10: { d: '/Type/XObject/Subtype/Form' + d, s } }), X = '/XObject<</X 10 0 R>>';
test('form con Matrix e BBox', async () => { const c = await draw('1 0 0 rg /X Do 150 150 20 20 re f', { res: X, extra: form('/BBox[0 0 20 20]/Matrix[2 0 0 2 10 10]', '0 1 0 rg 0 0 100 100 re f') }); eq([c.p(20, 20), c.p(49, 49), c.p(52, 52), c.p(160, 160)], [G, G, W, R]); });
test('form: risorse proprie e q aperti', async () => { const c = await draw('/X Do 0 0 10 10 re f', { res: X, extra: form('/BBox[0 0 200 200]', 'q q 5 0 0 5 50 50 cm') }); eq(c.p(5, 5), K); eq(c.depth, 0); });
test('form con troppi Q', async () => { const c = await draw('q 2 0 0 2 0 0 cm /X Do 20 20 10 10 re f Q', { res: X, extra: form('/BBox[0 0 200 200]', 'Q Q Q') }); eq(c.p(50, 50), K); });
test('form che richiama sé stesso', async () => ok((await draw('/X Do', { res: X, extra: form('/BBox[0 0 9 9]/Resources<</XObject<</X 10 0 R>>>>', '/X Do') })).warnings.includes('annidamento')));
test('form mancante', async () => eq((await draw('/X Do')).warnings, ['risorsa-mancante']));
await run('Disegno');
