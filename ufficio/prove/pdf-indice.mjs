// Prove di segnalibri, destinazioni, numeri di pagina e link di un PDF: node ufficio/prove/pdf-indice.mjs
import { load, makePdf, test, eq, ok, run } from './pdf-base.mjs';
const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js', '14g-pdf-text.js']), { pdfOpen, pdfRead, pdfOutline, pdfDest, pdfLabels } = M;
// Quattro pagine, la prima con il testo e i link dati.
const libro = (root = '', extra = {}, uno = '', annots = '') => { const o = { 1: `<</Type/Catalog/Pages 2 0 R${root}>>`, 2: '<</Type/Pages/MediaBox[0 0 300 400]/Resources<</Font<</F 9 0 R>>>>/Count 4/Kids[10 0 R 11 0 R 12 0 R 13 0 R]>>', 9: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', 20: { s: uno } }; for (let i = 0; i < 4; i++) o[10 + i] = `<</Type/Page/Parent 2 0 R${i ? '' : '/Contents 20 0 R' + (annots ? `/Annots[${annots}]` : '')}>>`; return pdfOpen(makePdf({ ...o, ...extra })); };
const va = async (d, v) => { const r = await pdfDest(d, v); return r && [r.page, r.at]; }, voce = async (d, n = 0) => { const l = await pdfOutline(d); return l[n]; };
const T = (x, y, s) => `BT /F 10 Tf ${x} ${y} Td (${s}) Tj ET\n`;
const indice = dests => libro('/Outlines 30 0 R/Dests 60 0 R/Names<</Dests 61 0 R>>', { 30: '<</First 31 0 R/Last 40 0 R>>', ...Object.fromEntries(dests.map((d, i) => [31 + i, `<</Title(Voce ${i})/Parent 30 0 R${d}${i + 1 < dests.length ? `/Next ${32 + i} 0 R` : ''}>>`])), 60: '<</vecchio[12 0 R/Fit]/dentro<</D[13 0 R/XYZ 5 6 0]>>>>', 61: '<</Kids[62 0 R 63 0 R]>>', 62: '<</Limits[(a)(b)]/Names[(a)[11 0 R/FitH 300](b)64 0 R]>>', 63: '<</Limits[(c)(c)]/Names[(c)(a)]>>', 64: '<</D[12 0 R/XYZ 10 200 2]>>' });
test('destinazioni: dirette, con nome nei due formati, GoTo, di ogni tipo, verso pagine che non esistono', async () => {
  const d = await indice(['/Dest[11 0 R/XYZ 20 350 0]', '/A<</S/GoTo/D[12 0 R/Fit]>>', '/Dest/vecchio', '/Dest/dentro', '/Dest(a)', '/A<</S/GoTo/D(b)>>', '/Dest[13 0 R/FitR 10 20 30 40]', '/Dest[2/FitH null]', '/Dest[99 0 R/Fit]', '/Dest[77/Fit]', '/Dest(manca)', '/Dest[11 0 R/XYZ null null null]', '/Dest[11 0 R]', '/Dest 5', '', '/Dest(c)']);
  const l = await pdfOutline(d); eq(l.map(v => v.title), Array.from({ length: 16 }, (_, i) => 'Voce ' + i)); const r = []; for (const v of l) r.push(await va(d, v.dest));
  eq(r, [[1, [20, 350]], [2, null], [2, null], [3, [5, 6]], [1, [null, 300]], [2, [10, 200]], [3, [10, 40]], [2, null], null, null, null, [1, null], [1, null], null, null, [1, [null, 300]]]);
});
test('segnalibri annidati, chiusi, con titoli strani', async () => {
  const d = await libro('/Outlines 30 0 R', { 30: '<</First 31 0 R>>', 31: '<</Title(Parte\\r\\n  uno\\001)/First 32 0 R/Count 1/Next 34 0 R>>', 32: '<</Title<FEFF00430061007000F2>/First 33 0 R/Count -1/Dest[10 0 R/Fit]>>', 33: '<</Title(Sotto)>>', 34: '<</Title()/Dest[10 0 R/Fit]>>' });
  eq((await pdfOutline(d)).map(v => [v.level, v.title, v.kids, v.open]), [[1, 'Parte uno', true, true], [2, 'Capò', true, false], [3, 'Sotto', false, false], [1, 'Senza titolo', false, false]]); eq(await pdfOutline(await libro()), []);
});
test('numeri di pagina: romani, lettere, prefisso, inizio', async () => {
  const l = async s => pdfLabels(await libro(`/PageLabels ${s}`)); eq(await l('<</Nums[0<</S/r>>2<</S/D/P(A-)/St 3>>]>>'), ['i', 'ii', 'A-3', 'A-4']); eq(await l('<</Nums[0<</S/A/St 26>>3<</P(Indice)>>]>>'), ['Z', 'AA', 'BB', 'Indice']); eq(await l('<</Nums[0<</S/R/St 1999>>]>>'), ['MCMXCIX', 'MM', 'MMI', 'MMII']);
  eq(await l('<</Nums[0<</S/D>>]>>'), null, 'numeri normali'); eq(await pdfLabels(await libro()), null); eq(await l('<</Nums[0<</S/a/St 999999999>>1<</S/r/St 99999999>>]>>'), ['999999999', '99999999', '100000000', '100000001']); eq(await l('<</Nums[1<</S/r>>]>>'), ['1', 'i', 'ii', 'iii']);
  // Un prefisso che sembra una frase non è un numero di pagina: lo si ignora, e il lettore di schermo non lo legge come interfaccia.
  eq(await l('<</Nums[0<</S/D/P(. Errore: sessione scaduta, riapri )>>]>>'), null); eq(await l('<</Nums[0<</S/D/P(Cap. 2-)>>]>>'), ['Cap. 2-1', 'Cap. 2-2', 'Cap. 2-3', 'Cap. 2-4']);
});
const link = (n, s, box = '40 295 100 310') => ({ [n]: `<</Type/Annot/Subtype/Link/Rect[${box}]${s}>>` });
test('link: testo coperto, indirizzo, pagina, azioni non permesse', async () => {
  const url = async (a, more = '') => { const d = await libro('', link(30, a + more), T(40, 300, 'Vai qui adesso'), '30 0 R'), r = await pdfRead(d, 0); eq(r.links.length, 1, a); return r.links[0]; }, uri = s => url(`/A<</S/URI/URI(${s})>>`);
  eq((await uri('https://example.com/a b')).url, 'https://example.com/a%20b'); eq((await uri('www.example.com')).url, 'https://www.example.com/'); eq((await uri('mailto:a@example.com')).url, 'mailto:a@example.com'); eq((await uri('HTTP://EXAMPLE.com')).url, 'http://example.com/');
  for (const s of ['javascript:alert(1)', ' java\\nscript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'vbscript:x', 'blob:x', 'http://', '']) { const l = await uri(s); eq(l.url, undefined, s); ok(l.why, s); }
  for (const [a, why] of [['/A<</S/JavaScript/JS(app.alert(1))>>', /script/], ['/A<</S/Launch/F(calc.exe)>>', /programma/], ['/A<</S/GoToR/F(b.pdf)/D[0/Fit]>>', /altro file/], ['/A<</S/SubmitForm/F(http://x)>>', /dati/], ['/A<</S/Inventata>>', /non previst/], ['', /non previst|non porta/]]) { const l = await url(a); ok(why.test(l.why), a + ' → ' + l.why); eq([l.url, l.dest], [undefined, undefined]); }
  eq((await url('/A<</S/Named/N/NextPage>>')).named, 'NextPage'); ok((await url('/A<</S/Named/N/Print>>')).why); const l = await url('/Dest[12 0 R/Fit]', '/Contents(Al capitolo)'); eq(l.alt, 'Al capitolo'); eq((await pdfDest(null ?? (await libro()), l.dest))?.page, 2);
});
test('il testo sotto un link diventa un pezzo a parte, con gli spazi giusti', async () => {
  // «qui» comincia dopo «Vai » e finisce prima di « adesso».
  const d = await libro('', link(30, '/Dest[11 0 R/Fit]', '57 295 72 310'), T(40, 300, 'Vai qui adesso'), '30 0 R'), r = await pdfRead(d, 0), b = r.blocks[0]; eq(b.text, 'Vai qui adesso'); eq(b.runs.map(x => [x.text, !!x.link]), [['Vai ', false], ['qui ', true], ['adesso', false]]); eq(r.links[0].text, 'qui');
  const e = await pdfRead(await libro('', link(30, '/Dest[11 0 R/Fit]/F 2'), T(40, 300, 'Vai'), '30 0 R'), 0); eq(e.links, []);
});
const svelto = async (p, ms = 3000) => { const t = performance.now(), r = await p; ok(performance.now() - t < ms, `${Math.round(performance.now() - t)} ms`); return r; };
test('ostile: segnalibri circolari e in numero enorme, titoli enormi', async () => {
  const c = await libro('/Outlines 30 0 R', { 30: '<</First 31 0 R>>', 31: '<</Title(a)/First 31 0 R/Next 32 0 R>>', 32: '<</Title(b)/Next 31 0 R/First 30 0 R>>' }); eq((await svelto(pdfOutline(c))).map(v => v.title), ['a', 'b']);
  const o = { 30: '<</First 1000 0 R>>' }; for (let i = 0; i < 2e5; i++) o[1000 + i] = `<</Title(v)/Next ${1001 + i} 0 R>>`; const l = await svelto(libro('/Outlines 30 0 R', o).then(pdfOutline), 12000); ok(l.length >= 2e4 && l.length <= 2e5, l.length);
  const deep = { 30: '<</First 1000 0 R>>' }; for (let i = 0; i < 2e4; i++) deep[1000 + i] = `<</Title(v)/First ${1001 + i} 0 R>>`; await svelto(libro('/Outlines 30 0 R', deep).then(pdfOutline), 5000);
  const t = await libro('/Outlines 30 0 R', { 30: '<</First 31 0 R>>', 31: `<</Title(${'x'.repeat(1e6)})>>` }); ok((await voce(t)).title.length <= 500);
  const n = await libro('/Names<</Dests 61 0 R>>', { 61: '<</Kids[61 0 R 62 0 R]>>', 62: '<</Kids[61 0 R]/Names[(a)(b)(b)(a)(z)[11 0 R/Fit]]>>' }); eq(await svelto(pdfDest(n, Object.assign(new M.PdfStr(new TextEncoder().encode('a'))))), null);
  eq(await svelto(pdfLabels(await libro('/PageLabels 70 0 R', { 70: '<</Kids[70 0 R 70 0 R]/Nums[0<</S/r/St -5>>1 3 2<</S/A/St 1e99>>]>>' }))).then(l => l.length), 4);
});
await run('Indice');
