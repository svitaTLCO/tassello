// Prove di ciò che il lettore chiede al motore: testo senza tela, riquadri, precedenze, chiusura, permessi.
import { load, makePdf, onePage, test, eq, ok, run, rejects } from './pdf-base.mjs';
import { makeCanvas, makePath, rgb } from './contesto-finto.mjs';
const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']), { pdfOpen, pdfRender, pdfViewport, pdfPageText } = M;
const F = '/Font<</F 9 0 R>>', fx = { 9: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>' }, box = '/MediaBox[0 0 200 200]';
const open = (c, r = F, x = fx, p = box) => pdfOpen(makePdf(onePage(c, r, x, p)));
const draw = (d, o = {}, i = 0) => { const v = pdfViewport(d.pages[i], o.scale || 1), [w, h] = o.area ? o.area.slice(2) : [Math.ceil(v.w), Math.ceil(v.h)], c = makeCanvas(Math.min(w, 9000) || 1, Math.min(h, 9000) || 1); return pdfRender(d, d.pages[i], c.ctx, { makePath, makeCanvas, ...o }).then(r => Object.assign(r, { c, p: (x, y) => rgb(c.ctx.pixel(x, y)) })); };
const near = (a, b, t) => ok(Math.abs(a - b) <= t, `atteso circa ${b}, ottenuto ${a}`), bare = l => l.map(({ steps, mcid, form, lang, bold, ...t }) => t), soon = (p, ms = 4000) => Promise.race([p.then(() => 'ok', e => e.code || String(e)), new Promise(r => setTimeout(() => r('appeso'), ms))]);

test('testo senza tela: lo stesso del disegno, senza creare tele', async () => {
  const c = '/GS gs q 10 0 0 10 0 0 cm /I Do Q BT /F 12 Tf 10 150 Td (Uno) Tj 0 -20 Td [(due)-400(tre)] TJ ET /X Do 0 0 5 5 re W n BT /F 9 Tf 100 100 Td (fuori) Tj ET';
  const d = await open(c, F + '/ExtGState<</GS<</ca .5/SMask<</S/Alpha/G 11 0 R>>>>>>/XObject<</I 10 0 R/X 11 0 R>>', { ...fx, 10: { d: '/Subtype/Image/Width 1/Height 1/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'x' }, 11: { d: `/Subtype/Form/BBox[0 0 200 200]/Group<</S/Transparency>>/Resources<<${F}>>`, s: 'BT /F 12 Tf 10 50 Td (modulo) Tj ET' } });
  const was = globalThis.document; globalThis.document = { createElement() { throw Error('una tela'); } }; let r; try { r = await pdfPageText(d, 0); } finally { globalThis.document = was; }
  eq(r.texts.map(t => t.text), ['Uno', 'due tre', 'modulo', 'fuori']); eq(bare(r.texts), bare((await draw(d)).texts)); eq(r.warnings, []);
});
test('testo di più pagine dello stesso documento', async () => { const o = { ...onePage('', F, fx, box), 4: { s: 'BT /F 9 Tf 9 9 Td (a) Tj ET' }, 6: { s: 'BT /F 9 Tf 9 9 Td (b) Tj ET' } }; o[2] = '<</Type/Pages/Kids[3 0 R 5 0 R 3 0 R]/Count 3>>'; o[5] = `<</Type/Page/Parent 2 0 R${box}/Contents 6 0 R/Resources<<${F}>>>>`; const d = await pdfOpen(makePdf(o)), l = await Promise.all([0, 1, 2].map(i => pdfPageText(d, i))); eq(l.map(r => r.texts.map(t => t.text).join()), ['a', 'b', 'a']); });
test('i posti delle lettere: un inizio e una fine per lettera, fino alla larghezza', async () => {
  const d = await open('BT /F 10 Tf 10 100 Td [(AB)-500(C)] TJ ET'), [t] = (await pdfPageText(d, 0)).texts; eq(t.text, 'AB C'); eq(t.steps.length, 8); const s = [...t.steps]; near(s[0], 0, .01); near(s[1], 6.67, .01); near(s[2], 6.67, .01); near(s[3], 13.34, .01); near(s[4], 13.34, .01); near(s[5], 18.34, .01); near(s[6], 18.34, .01); near(s[7], t.width, .01);
  const e = await open('BT /F 10 Tf 2 0 0 2 10 100 Tm 50 Tz 3 Tc (AB) Tj ET'), u = (await pdfPageText(e, 0)).texts[0]; near(u.steps[3], u.width, .01); near(u.steps[2], (6.67 + 3) * .5 * 2, .01);
});
test('i posti delle lettere con legature, arabo e verticale', async () => {
  const map = (l) => ({ s: `1 begincodespacerange <00> <FF> endcodespacerange ${l.length} beginbfchar ${l.map(([c, t]) => `<${c}> <${t}>`).join(' ')} endbfchar` }), font = m => ({ 9: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/ToUnicode 8 0 R/FirstChar 1/LastChar 3/Widths[1000 1000 1000]>>', 8: map(m) });
  let [t] = (await pdfPageText(await open('BT /F 10 Tf 10 100 Td <0102> Tj ET', F, font([['01', 'FB01'], ['02', '0061']])), 0)).texts; eq(t.text, 'fia'); eq([...t.steps], [0, 5, 5, 10, 10, 20]);
  [t] = (await pdfPageText(await open('BT /F 10 Tf 10 100 Td <010203> Tj ET', F, font([['01', '062C'], ['02', '0628'], ['03', '0627']])), 0)).texts; eq(t.text, 'ابج'); eq([...t.steps], [20, 30, 10, 20, 0, 10]);
  [t] = (await pdfPageText(await open('BT /F 10 Tf 100 150 Td <00410042> Tj ET', F, { 9: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-V/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/X/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>>>]/ToUnicode 8 0 R>>', 8: { s: '1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0041> <0042> <3042> endbfrange' } }), 0)).texts; eq(t.vertical, true); eq([...t.steps], [0, 10, 10, 20]);
});
test('numero del contenuto con tag, anche annidato, da Properties e dentro un modulo', async () => {
  const d = await open('/P<</MCID 3>>BDC BT /F 9 Tf 9 9 Td (a) Tj /Span<</Lang(en)>>BDC (b) Tj EMC ET /X Do EMC BT /F 9 Tf 9 50 Td (c) Tj ET /P/M BDC BT /F 9 Tf 9 90 Td (d) Tj ET EMC', F + '/Properties<</M 10 0 R>>/XObject<</X 11 0 R>>', { ...fx, 10: '<</MCID 7>>', 11: { d: `/Subtype/Form/BBox[0 0 200 200]/Resources<<${F}>>`, s: 'BT /F 9 Tf 9 20 Td (e) Tj ET /P<</MCID 3>>BDC BT /F 9 Tf 9 30 Td (f) Tj ET EMC' } });
  eq((await pdfPageText(d, 0)).texts.map(t => [t.text, t.mcid ?? null, t.form ?? null, t.lang ?? null]), [['a', 3, null, null], ['b', 3, null, 'en'], ['e', 3, null, null], ['f', 3, 11, null], ['c', null, null, null], ['d', 7, null, null]]);
});
test('un riquadro della pagina ha gli stessi colori della pagina intera', async () => {
  const gs = '/ExtGState<</M<</BM/Multiply>>/S<</SMask<</S/Luminosity/G 12 0 R>>>>>>/Shading<</S<</ShadingType 2/ColorSpace/DeviceRGB/Coords[0 0 200 0]/Function<</FunctionType 2/Domain[0 1]/N 1/C0[1 0 0]/C1[0 0 1]>>>>>>/Pattern<</P 10 0 R>>', x = { ...fx, 10: { d: '/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 10 10]/XStep 10/YStep 10/Resources<<>>', s: '0 1 0 rg 0 0 5 5 re f' }, 12: { d: '/Subtype/Form/BBox[0 0 200 200]/Group<</S/Transparency/CS/DeviceGray>>', s: '.5 g 0 0 200 200 re f' } };
  const c = '/S sh q /M gs .5 g 20 20 100 100 re f Q /Pattern cs /P scn 120 20 60 60 re f q /S gs 0 g 50 130 100 50 re f Q 5 w 0 0 m 200 200 l S';
  for (const p of [box, box + '/Rotate 90', '/MediaBox[10 20 210 220]']) { const d = await open(c, F + gs, x, p), all = await draw(d, { scale: 2 });
    for (const [X, Y] of [[0, 0], [200, 0], [0, 200], [200, 200], [133, 71]]) { const part = await draw(d, { scale: 2, area: [X, Y, 200, 200] }); for (const [x, y] of [[3, 3], [60, 40], [100, 100], [150, 20], [196, 196], [77, 140]]) { if (X + x >= 400 || Y + y >= 400) continue; const a = part.p(x, y), b = all.p(X + x, Y + y); ok(a.every((v, i) => Math.abs(v - b[i]) <= 4), `${p} ${X + x},${Y + y}: ${a} invece di ${b}`); } } }
});
test('un riquadro a ingrandimento alto non riduce la pagina', async () => { const d = await open('1 0 0 rg 100 100 1 1 re f', F, fx, '/MediaBox[0 0 2000 2000]'), r = await draw(d, { scale: 40, area: [3990, 75950, 40, 60] }); eq(r.warnings, []); eq([r.p(5, 5), r.p(15, 15)], [[255, 255, 255], [255, 0, 0]]); await rejects(draw(d, { scale: 40, area: [0, 0, 20000, 20000] }), 'riquadro-non-valido'); await rejects(draw(d, { scale: 1, area: [0, 0, 0, 5] }), 'riquadro-non-valido'); });
test('chi ha la precedenza passa davanti a chi aspetta', async () => { const d = await open('0 0 10 10 re f '.repeat(2e4)), order = [], go = (n, o) => draw(d, o).then(() => order.push(n)); await Promise.all([go(1), go(2), go(3), pdfPageText(d, 0).then(() => order.push(4)), go(5, { first: true }), go(6, { first: true })]); eq(order, [1, 5, 6, 2, 3, 4]); });
test('chiudere il documento ferma i lavori e libera le memorie', async () => {
  const d = await open('q 10 0 0 10 0 0 cm /I Do Q BT /F 9 Tf (a) Tj ET ' + '0 0 10 10 re f '.repeat(2e5), F + '/XObject<</I 10 0 R>>', { ...fx, 10: { d: '/Subtype/Image/Width 1/Height 1/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'x' } });
  const page = d.pages[0], a = soon(draw(d)), b = soon(draw(d)), c = soon(pdfPageText(d, 0)); setTimeout(() => d.close(), 30); eq(await Promise.all([a, b, c]), ['interrotto', 'interrotto', 'interrotto']);
  eq([d.cache.size, d.ready.size, d.packs.size, d.pictures?.size || 0, d.kept?.size || 0, d.bytes.length, d.data.length], [0, 0, 0, 0, 0, 0, 0]); eq(await soon(pdfRender(d, page, makeCanvas(9, 9).ctx, { makePath, makeCanvas })), 'chiuso'); eq(await soon(pdfPageText(d, 0)), 'chiuso'); d.close();
  const e = await open(''); e.close(); eq([e.cache.size, e.data.length], [0, 0]);
});
test('annullare il testo libera la fila', async () => { const d = await open('0 0 10 10 re f '.repeat(2e5)), k = new AbortController(), a = soon(pdfPageText(d, 0, { signal: k.signal })); setTimeout(() => k.abort(), 10); eq(await a, 'interrotto'); eq(await soon(draw(await open(''))), 'ok'); eq(await soon(pdfPageText(d, 0)), 'ok'); });
// Tante pagine brevi lette una dopo l'altra: il tempo senza pause si somma da una pagina all'altra, così chi chiama non blocca la pagina web.
test('pagine brevi lette di fila: il motore cede il passo almeno ogni 12 ms di lavoro', async () => {
  const words = Array.from({ length: 300 }, (_, i) => `1 0 0 1 ${10 + i % 15 * 12} ${10 + (i / 15 | 0) * 9} Tm (w${i}) Tj`).join(' ');
  const d = await open('BT /F 6 Tf ' + words + ' ET'); let rests = 0; const r0 = d.rest.bind(d); d.rest = () => { rests++; return r0(); };
  const t0 = performance.now(); let n = 0; while (performance.now() - t0 < 300) { await pdfPageText(d, d.pages[0]); n++; } const ms = performance.now() - t0, each = ms / n;
  ok(each < 12, `una pagina dura ${each.toFixed(1)} ms: la prova non serve`); ok(rests >= ms / 24, `${rests} pause in ${ms.toFixed(0)} ms, ${n} pagine`);
});

await run('Per il lettore');
