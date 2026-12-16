// Prove di sfumature, motivi, trasparenze e livelli: node ufficio/prove/pdf-effetti.mjs
import { load, makePdf, onePage, test, eq, ok, run } from './pdf-base.mjs';
import { makeCanvas, makePath, rgb } from './contesto-finto.mjs';
import { makeTtf, box } from './font-finti.mjs';
const { pdfOpen, pdfRender } = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']);
async function draw(content, res = '', extra = {}, { cat, page } = {}) {
  const o = onePage(content, res, extra, page); if (cat) o[1] = `<</Type/Catalog/Pages 2 0 R${cat}>>`;
  const doc = await pdfOpen(makePdf(o)), sheets = [], cv = makeCanvas(200, 200), c = cv.ctx, r = await pdfRender(doc, doc.pages[0], c, { makePath, makeCanvas: (w, h) => { const v = makeCanvas(w, h); sheets.push(v.ctx); return v; } });
  c.sheets = sheets; c.warnings = r.warnings.map(w => w.code); c.texts = r.texts; c.p = (x, y) => rgb(c.pixel(x, 200 - y)); eq(c.depth, 0); return c;
}
const W = [255, 255, 255], K = [0, 0, 0], R = [255, 0, 0], G = [0, 255, 0], B = [0, 0, 255], PINK = [255, 128, 128];
const near = (a, b, d = 4) => ok(a.every((v, i) => Math.abs(v - b[i]) <= d), `atteso circa ${b}, ottenuto ${a}`);
const GS = s => `/ExtGState<<${s}>>`, form = (n, s, d = '') => ({ [n]: { d: `/Type/XObject/Subtype/Form/BBox[0 0 200 200]${d}`, s } }), TG = '/Group<</S/Transparency>>';

// ---------- Stato grafico ----------
test('ca e CA', async () => { const c = await draw('/A gs 1 0 0 rg 1 0 0 RG 10 w 20 20 60 60 re f 100 100 m 180 100 l S', GS('/A<</ca .5/CA .25>>')); eq(c.p(50, 50), PINK); eq(c.p(140, 100), [255, 191, 191]); });
test('spessore, estremi e tratteggio da gs', async () => { const s = (await draw('/A gs 0 0 m 9 9 l S', GS('/A<</LW 7/LC 1/LJ 2/ML 4/D[[3 1] 2]>>'))).strokes[0]; eq([s.width, s.cap, s.join, s.miter, s.dash, s.offset], [7, 'round', 'bevel', 4, [3, 1], 2]); });
test('font da gs', async () => eq((await draw('/A gs BT (A) Tj ET', GS('/A<</Font[10 0 R 30]>>'), { 10: '<</Type/Font/Subtype/Type1/BaseFont/Courier>>' })).texts[0].width, 18));
test('i 16 metodi di fusione', async () => { const N = ['Normal', 'Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'ColorDodge', 'ColorBurn', 'HardLight', 'SoftLight', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity'], c = await draw(N.map(n => `/${n} gs 0 0 1 1 re f`).join(' '), GS(N.map(n => `/${n}<</BM/${n}>>`).join(''))); eq(c.sheets[0].fills.map(f => f.op), ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']); });
test('fusione in elenco e sconosciuta', async () => { const c = await draw('/A gs 0 0 1 1 re f /B gs 0 0 1 1 re f', GS('/A<</BM[/Boh/Screen]>>/B<</BM/Boh>>')); eq(c.sheets[0].fills.map(f => f.op), ['screen', 'source-over']); eq(c.warnings, ['fusione-sconosciuta']); });
test('sovrastampa: avviso', async () => eq((await draw('/A gs 0 0 1 1 re f', GS('/A<</OP true/op true/OPM 1>>'))).warnings, ['sovrastampa']));
test('stato mancante', async () => eq((await draw('/A gs 0 0 1 1 re f')).warnings, ['risorsa-mancante']));

// ---------- Gruppi ----------
const two = '1 0 0 rg 20 20 60 60 re f 50 50 60 60 re f';
test('ca applicata una volta sola al gruppo', async () => { const c = await draw('/A gs /X Do', GS('/A<</ca .5>>') + '/XObject<</X 10 0 R>>', form(10, two, TG)); eq([c.p(30, 30), c.p(65, 65), c.p(100, 100)], [PINK, PINK, PINK]); const d = await draw('/A gs /X Do', GS('/A<</ca .5>>') + '/XObject<</X 10 0 R>>', form(10, two)); eq(d.p(65, 65), [255, 64, 64]); });
test('gruppo con fusione: si fonde tutto insieme', async () => { const c = await draw('0 1 0 rg 0 0 200 200 re f /A gs /X Do', GS('/A<</BM/Multiply>>') + '/XObject<</X 10 0 R>>', form(10, two, TG)); eq([c.p(65, 65), c.p(150, 150)], [K, G]); });
test('gruppo isolato: le fusioni interne non vedono lo sfondo', async () => { const g = i => draw('0 1 0 rg 0 0 200 200 re f /X Do', '/XObject<</X 10 0 R>>', form(10, '/M gs 1 0 0 rg 20 20 60 60 re f', `/Group<</S/Transparency/I ${i}>>/Resources<<${GS('/M<</BM/Multiply>>')}>>`)); eq((await g(true)).p(50, 50), R); eq((await g(false)).p(50, 50), K); });
test('la pagina è un gruppo isolato: le fusioni non vedono il foglio bianco', async () => {
  const d = await draw('/A gs 1 0 0 rg 0 0 50 50 re f 0 1 0 rg 25 0 50 50 re f', GS('/A<</BM/Difference>>')); eq([d.p(10, 10), d.p(40, 10), d.p(60, 10), d.p(150, 150)], [R, [255, 255, 0], G, W]);
  eq((await draw('/X Do', '/XObject<</X 10 0 R>>', form(10, '/A gs 1 0 0 rg 0 0 50 50 re f', `/Resources<<${GS('/A<</BM/Screen>>')}>>`))).p(10, 10), R);
});
test('q aperti e ritagli dentro un gruppo', async () => { const c = await draw('/A gs /X Do 0 0 200 200 re f', GS('/A<</ca .5>>') + '/XObject<</X 10 0 R>>', form(10, 'q q 0 0 5 5 re W n 2 0 0 2 0 0 cm', TG)); eq(c.p(150, 150), [128, 128, 128]); });
test('gruppo fuori dalla pagina', async () => eq((await draw('1 0 0 1 900 900 cm /A gs /X Do', GS('/A<</ca .5>>') + '/XObject<</X 10 0 R>>', form(10, two, TG))).warnings, []));

// ---------- Maschere ----------
const M = (g, d = '') => ({ ...form(10, g, '/Group<</S/Transparency/CS/DeviceGray>>'), 11: `<</SMask<</S/Luminosity/G 10 0 R${d}>>>>`, 12: '<</SMask/None>>' }), MR = '/ExtGState<</M 11 0 R/N 12 0 R>>';
test('maschera di luminosità', async () => { const c = await draw('/M gs 1 0 0 rg 0 0 200 100 re f', MR, M('1 g 0 0 100 200 re f .5 g 100 0 50 200 re f')); eq(c.p(50, 50), R); near(c.p(125, 50), PINK); eq([c.p(175, 50), c.p(50, 150)], [W, W]); });
test('maschera con BC: lo sfondo conta', async () => { const c = await draw('/M gs 1 0 0 rg 0 0 200 200 re f', MR, M('0 g 0 0 100 200 re f', '/BC[1]')); eq([c.p(50, 50), c.p(150, 50)], [W, R]); });
test('maschera con funzione TR', async () => { const c = await draw('/M gs 1 0 0 rg 0 0 200 200 re f', MR, M('1 g 0 0 100 200 re f', '/TR<</FunctionType 2/Domain[0 1]/C0[1]/C1[0]/N 1>>')); eq([c.p(50, 50), c.p(150, 50)], [W, R]); });
test('maschera alfa', async () => { const c = await draw('/M gs 1 0 0 rg 0 0 200 200 re f', MR, { ...M('0 g 0 0 100 200 re f'), 11: '<</SMask<</S/Alpha/G 10 0 R>>>>' }); eq([c.p(50, 50), c.p(150, 50)], [R, W]); });
test('maschera: None e Q la tolgono, il ritaglio resta', async () => {
  const m = M('1 g 0 0 100 200 re f'); eq((await draw('/M gs 1 0 0 rg 0 0 200 50 re f /N gs 0 100 200 50 re f', MR, m)).p(150, 125), R);
  const c = await draw('q /M gs 1 0 0 rg 0 0 200 50 re f 0 0 60 200 re W n 0 1 0 rg 0 100 200 50 re f Q 0 0 1 rg 0 160 200 20 re f', MR, m); eq([c.p(80, 25), c.p(150, 25), c.p(50, 125), c.p(80, 125), c.p(150, 170)], [R, W, G, W, B]);
});
test('maschera su un gruppo, con la matrice del momento', async () => { const c = await draw('q .5 0 0 .5 0 0 cm /M gs Q q 1 0 0 1 0 0 cm .5 0 0 .5 0 0 cm /M gs 2 0 0 2 0 0 cm /X Do Q', MR + '/XObject<</X 13 0 R>>', { ...M('1 g 0 0 100 200 re f'), ...form(13, two, TG) }); eq([c.p(30, 30), c.p(65, 65)], [R, W]); });
test('maschera che richiama sé stessa', async () => { const c = await draw('/M gs 1 0 0 rg 0 0 50 50 re f', MR, { ...M('/M gs 1 g 0 0 100 200 re f'), 10: { d: `/Subtype/Form/BBox[0 0 200 200]/Group<</S/Transparency>>/Resources<<${MR}>>`, s: '/M gs 1 g 0 0 100 200 re f' } }); ok(c.warnings.includes('annidamento')); });

// ---------- Sfumature ----------
const F2 = '/Function<</FunctionType 2/Domain[0 1]/C0[1 0 0]/C1[0 0 1]/N 1>>', SH = s => `/Shading<</S<</ColorSpace/DeviceRGB${s}>>>>`;
test('assiale, senza e con Extend', async () => {
  const a = await draw('/S sh', SH(`/ShadingType 2/Coords[50 0 150 0]${F2}`)); near(a.p(51, 100), [252, 0, 3]); near(a.p(100, 100), [128, 0, 128]); eq([a.p(20, 100), a.p(180, 100)], [W, W]);
  const b = await draw('/S sh', SH(`/ShadingType 2/Coords[50 0 150 0]/Extend[true true]${F2}`)); eq([b.p(20, 100), b.p(180, 100)], [R, B]);
});
test('assiale dentro il ritaglio e con la matrice corrente', async () => { const c = await draw('0 0 200 50 re W n 2 0 0 2 0 0 cm /S sh', SH(`/ShadingType 2/Coords[0 0 100 0]${F2}`)); near(c.p(100, 20), [128, 0, 128]); eq(c.p(100, 100), W); });
test('funzione a tratti: tre colori', async () => { const c = await draw('/S sh', SH('/ShadingType 2/Coords[0 0 200 0]/Function<</FunctionType 3/Domain[0 1]/Bounds[.5]/Encode[0 1 0 1]/Functions[<</FunctionType 2/Domain[0 1]/C0[1 0 0]/C1[0 1 0]/N 1>><</FunctionType 2/Domain[0 1]/C0[0 1 0]/C1[0 0 1]/N 1>>]>>')); near(c.p(50, 9), [128, 128, 0]); near(c.p(100, 9), G, 5); near(c.p(150, 9), [0, 128, 128]); });
test('salto netto fra due colori', async () => { const c = await draw('/S sh', SH('/ShadingType 2/Coords[0 0 200 0]/Function<</FunctionType 3/Domain[0 1]/Bounds[.5]/Encode[0 1 0 1]/Functions[<</FunctionType 2/Domain[0 1]/C0[1 0 0]/C1[1 0 0]/N 1>><</FunctionType 2/Domain[0 1]/C0[0 0 1]/C1[0 0 1]/N 1>>]>>')); eq([c.p(97, 9), c.p(103, 9)], [R, B]); });
test('radiale', async () => { const c = await draw('/S sh', SH(`/ShadingType 3/Coords[100 100 0 100 100 50]${F2}`)); near(c.p(101, 100), [250, 0, 5], 8); near(c.p(125, 100), [128, 0, 128], 5); eq(c.p(170, 100), W); });
test('sfumatura senza funzione, sconosciuta o mancante', async () => { eq((await draw('/S sh', SH('/ShadingType 2/Coords[0 0 1 0]'))).warnings, ['sfumatura-saltata']); eq((await draw('/S sh', SH('/ShadingType 9'))).warnings, ['sfumatura-saltata']); eq((await draw('/S sh')).warnings, ['risorsa-mancante']); });
test('di funzione (tipo 1)', async () => { const c = await draw('/S sh', SH('/ShadingType 1/Domain[0 1 0 1]/Matrix[200 0 0 100 0 0]/Function 10 0 R'), { 10: { d: '/FunctionType 4/Domain[0 1 0 1]/Range[0 1 0 1 0 1]', s: '{0}' } }); near(c.p(100, 50), [128, 128, 0], 6); near(c.p(190, 10), [242, 26, 0], 6); eq(c.p(100, 150), W); });
const mesh = (type, d, s) => [`/Shading<</S 10 0 R>>`, { 10: { d: `/ShadingType ${type}/ColorSpace/DeviceRGB/BitsPerCoordinate 8/BitsPerComponent 8/Decode[0 255 0 255 0 1 0 1 0 1]${d}`, s: Uint8Array.from(s) } }];
test('triangoli liberi (tipo 4)', async () => { const c = await draw('/S sh', ...mesh(4, '/BitsPerFlag 8', [0, 0, 0, ...R, 0, 100, 0, ...R, 0, 0, 100, ...R, 1, 100, 100, ...R])); eq([c.p(20, 20), c.p(80, 80), c.p(150, 50)], [R, R, W]); });
test('griglia di triangoli (tipo 5)', async () => { const c = await draw('/S sh', ...mesh(5, '/VerticesPerRow 2', [0, 0, ...R, 200, 0, ...B, 0, 200, ...R, 200, 200, ...B])); near(c.p(100, 100), [128, 0, 128]); near(c.p(190, 60), [13, 0, 242], 6); });
const edge = [[0, 0], [0, 60], [0, 120], [0, 180], [60, 180], [120, 180], [180, 180], [180, 120], [180, 60], [180, 0], [120, 0], [60, 0]].flat();
test('superfici (tipi 6 e 7)', async () => {
  const c = await draw('/S sh', ...mesh(6, '/BitsPerFlag 8', [0, ...edge, ...R, ...R, ...B, ...B])); near(c.p(90, 90), [128, 0, 128], 6); near(c.p(5, 90), [248, 0, 7], 8); eq(c.p(190, 90), W);
  const d = await draw('/S sh', ...mesh(7, '/BitsPerFlag 8', [0, ...edge, 60, 60, 60, 120, 120, 120, 120, 60, ...R, ...R, ...B, ...B])); near(d.p(90, 90), [128, 0, 128], 6);
});
test('maglia con funzione', async () => { const c = await draw('/S sh', '/Shading<</S 10 0 R>>', { 10: { d: `/ShadingType 5/VerticesPerRow 2/ColorSpace/DeviceRGB/BitsPerCoordinate 8/BitsPerComponent 8/Decode[0 255 0 255 0 1]${F2}`, s: Uint8Array.from([0, 0, 0, 200, 0, 255, 0, 200, 0, 200, 200, 255]) } }); near(c.p(100, 100), [128, 0, 128], 5); });

// ---------- Motivi ----------
const PS = (d = '') => `/Pattern<</P<</PatternType 2/Shading<</ShadingType 2/ColorSpace/DeviceRGB/Coords[0 0 200 0]${F2}>>${d}>>>>`, USE = '/Pattern cs /P scn ';
test('sfumatura come riempimento, tratto e testo', async () => {
  const c = await draw(USE + '20 20 160 60 re f', PS()); near(c.p(100, 50), [128, 0, 128]); eq(c.p(100, 100), W);
  const d = await draw('/Pattern CS /P SCN 20 w 0 100 m 200 100 l S', PS()); near(d.p(100, 100), [128, 0, 128]); eq(d.p(100, 130), W);
  const t = await draw(USE + 'BT /F 100 Tf 60 20 Td (A) Tj ET', PS() + '/Font<</F 10 0 R>>', { 10: '<</Type/Font/Subtype/TrueType/FirstChar 65/Widths[600]/LastChar 65/FontDescriptor 11 0 R/Encoding/WinAnsiEncoding>>', 11: '<</Flags 32/FontFile2 12 0 R>>', 12: { s: makeTtf({ glyphs: [null, { c: box(1000) }], cmap: [[3, 1, 4, { 65: 1 }]] }) } }); near(t.p(100, 50), [128, 0, 128]); eq(t.p(40, 50), W);
});
test('sfumatura con matrice, sfondo e trasparenza', async () => { const c = await draw('/A gs 5 0 0 5 0 0 cm ' + USE + '0 0 40 40 re f', GS('/A<</ca .5>>') + PS('/Matrix[.5 0 0 1 0 0]').replace('/Coords', '/Background[0 1 0]/Coords')); near(c.p(50, 50), [191, 128, 191]); eq(c.p(150, 50), [128, 255, 128]); });
const tile = (s, d = '') => ({ 10: { d: `/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 20 20]/XStep 20/YStep 20/Resources<<>>${d}`, s } }), PT = '/Pattern<</P 10 0 R>>', CELL = '1 0 0 rg 0 0 10 10 re f 0 0 1 rg 10 10 10 10 re f';
test('motivo colorato', async () => { const c = await draw(USE + '0 0 200 100 re f', PT, tile(CELL)); eq([c.p(5, 5), c.p(15, 15), c.p(15, 5), c.p(185, 85), c.p(5, 125)], [R, B, W, R, W].map((v, i) => i === 3 ? R : v)); });
test('motivo con poche caselle e con la matrice', async () => { const c = await draw(USE + '0 0 200 200 re f', PT, tile(CELL, '/Matrix[10 0 0 10 0 0]')); eq([c.p(50, 50), c.p(150, 150), c.p(150, 50)], [R, B, W]); });
test('motivo: la matrice parte dalla pagina, non dal cm', async () => eq((await draw('1 0 0 1 10 0 cm ' + USE + '0 0 100 100 re f', PT, tile(CELL))).p(25, 5), R));
test('motivo non colorato', async () => { const c = await draw('/C cs 0 1 0 /P scn 0 0 200 100 re f', PT + '/ColorSpace<</C[/Pattern/DeviceRGB]>>', tile('1 0 0 rg 0 0 10 10 re f', '/PaintType 2')); eq([c.p(5, 5), c.p(15, 5)], [G, W]); });
test('motivo con passo zero e vuoto', async () => { eq((await draw(USE + '0 0 100 100 re f', PT, tile(CELL, '/XStep 0/YStep 0'))).p(25, 25), R); const c = await draw(USE + '0 0 100 100 re f', PT, tile(CELL, '/BBox[0 0 0 0]')); eq(c.warnings, ['motivo-saltato']); });
test('motivo con casella più grande del passo', async () => { const c = await draw(USE + '0 0 100 100 re f', PT, tile('1 0 0 rg 25 5 5 5 re f', '/BBox[0 0 40 20]')); eq([c.p(7, 7), c.p(27, 7), c.p(17, 7)], [R, R, W]); });
test('motivo su tratto e maschera', async () => { const c = await draw('/Pattern CS /P SCN 20 w 0 110 m 200 110 l S ' + USE + 'q 100 0 0 50 0 0 cm /I Do Q', PT + '/XObject<</I 11 0 R>>', { ...tile(CELL), 11: { d: '/Subtype/Image/Width 2/Height 1/ImageMask true', s: Uint8Array.from([0x40]) } }); eq([c.p(5, 105), c.p(15, 115), c.p(5, 125)], [R, B, W]); eq([c.p(5, 5), c.p(65, 5)], [R, W]); });
test('motivo che richiama sé stesso o manca', async () => { ok((await draw(USE + '0 0 100 100 re f', PT, tile('', `/Resources<<${PT}>>`).constructor === Object ? { 10: { d: `/PatternType 1/PaintType 1/BBox[0 0 20 20]/XStep 20/YStep 20/Resources<<${PT}>>`, s: USE + '0 0 10 10 re f' } } : {})).warnings.includes('annidamento')); eq((await draw(USE + '0 0 100 100 re f')).p(50, 50), W); });

// ---------- Livelli ----------
const OC = { cat: '/OCProperties<</OCGs[20 0 R 21 0 R]/D<</OFF[20 0 R]>>>>' }, OG = { 20: '<</Type/OCG/Name(spento)>>', 21: '<</Type/OCG/Name(acceso)>>', 22: '<</Type/OCMD/OCGs[20 0 R 21 0 R]/P/AllOn>>' }, PR = '/Properties<</A 20 0 R/B 21 0 R/C 22 0 R>>';
test('livelli spenti', async () => {
  const c = await draw('/OC /A BDC 1 0 0 rg 0 0 50 50 re f /Span BMC 50 0 50 50 re f EMC EMC /OC /B BDC 0 1 0 rg 0 100 50 50 re f EMC /OC /C BDC 100 100 50 50 re f EMC 0 0 1 rg 150 150 50 50 re f', PR, OG, OC); eq([c.p(25, 25), c.p(75, 25), c.p(25, 125), c.p(125, 125), c.p(175, 175)], [W, W, G, W, B]);
  eq((await draw('/X Do', '/XObject<</X 10 0 R>>', { ...OG, ...form(10, two, '/OC 20 0 R') }, OC)).p(30, 30), W);
  eq((await draw('/OC /A BDC BT /F 9 Tf (A) Tj ET EMC', PR + '/Font<</F<</Subtype/Type1/BaseFont/Courier>>>>', OG, OC)).texts, []);
});
test('EMC di troppo', async () => eq((await draw('EMC EMC 1 0 0 rg 0 0 50 50 re f')).p(25, 25), R));

// ---------- Avvisi ----------
const pages = (n, res, content) => { const o = onePage('', ''); o[2] = `<</Type/Pages/Kids[${Array.from({ length: n }, (_, i) => `${100 + i} 0 R`).join(' ')}]/Count ${n}/MediaBox[0 0 50 50]>>`; for (let i = 0; i < n; i++) o[100 + i] = `<</Type/Page/Parent 2 0 R/Contents 4 0 R/Resources<<${res}>>>>`; o[4] = { s: content }; return o; };
const codes = async (d, i) => (await pdfRender(d, d.pages[i], makeCanvas(50, 50).ctx, { makePath, makeCanvas })).warnings.map(w => w.code).sort();
test('gli avvisi di font e colori valgono per ogni pagina che li usa', async () => {
  const d = await pdfOpen(makePdf({ ...pages(2, '/Font<</F 10 0 R/G 11 0 R/H 12 0 R>>/ColorSpace<</C[/Separation/X/DeviceGray 13 0 R]>>', 'BT /F 9 Tf (A) Tj /G 9 Tf <0041> Tj /H 9 Tf (AB) Tj ET /C cs 1 scn 0 0 9 9 re f'), 10: '<</Type/Font/Subtype/TrueType/BaseFont/Garamond>>', 11: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/90ms-RKSJ-H/DescendantFonts[<</Subtype/CIDFontType0/BaseFont/X>>]>>', 12: '<</Type/Font/Subtype/TrueType/BaseFont/Y/FirstChar 65/Widths[500 500]/FontDescriptor 14 0 R/Encoding/WinAnsiEncoding>>', 13: '<</FunctionType 9>>', 14: '<</Flags 32/FontFile2 15 0 R>>', 15: { s: makeTtf({ glyphs: [null, { comp: [[1, 1, 1]] }, { c: box(500) }], cmap: [[3, 1, 4, { 65: 1, 66: 2 }]] }) } }));
  const a = await codes(d, 0), b = await codes(d, 1); for (const c of ['font-sostituito', 'mappa-non-supportata', 'funzione-sconosciuta', 'glifo-illeggibile']) ok(a.includes(c), 'manca ' + c + ': ' + a); eq(b, a);
});
test('il tetto degli avvisi vale per pagina e si vede', async () => {
  const d = await pdfOpen(makePdf(pages(600, '', '/Manca gs'))); for (let i = 0; i < 599; i++) await codes(d, i); eq(await codes(d, 599), ['risorsa-mancante']);
  const e = await pdfOpen(makePdf(pages(1, '', Array.from({ length: 300 }, (_, i) => `/M${i} gs`).join(' ')))), w = await codes(e, 0); eq([w.length, w.filter(c => c === 'troppi-avvisi').length], [201, 1]);
});
test('d1 fuori da un glifo non ferma i colori', async () => eq((await draw('9 0 0 0 9 9 d1 0 1 0 rg 0 0 50 50 re f')).p(10, 10), G));
test('gruppo knockout: avviso', async () => ok((await draw('/X Do', '/XObject<</X 10 0 R>>', form(10, two, '/Group<</S/Transparency/K true>>'))).warnings.includes('gruppo-knockout')));
await run('Effetti');
