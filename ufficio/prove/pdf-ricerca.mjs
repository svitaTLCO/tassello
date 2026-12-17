// Prove della ricerca nel testo di un PDF, senza interfaccia: node ufficio/prove/pdf-ricerca.mjs
import { load, makePdf, onePage, test, eq, ok, run } from './pdf-base.mjs';
const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js', '14g-pdf-text.js']), { pdfOpen, pdfSearcher } = M;
const FONT = { 9: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>' }, T = (x, y, s, size = 10) => `BT /F ${size} Tf ${x} ${y} Td (${s.replace(/[\\()]/g, c => '\\' + c)}) Tj ET\n`;
const doc = (c, extra = {}, res = '/Font<</F 9 0 R>>', more = '') => pdfOpen(makePdf(onePage(c, res, { ...FONT, ...extra }, '/MediaBox[0 0 595 842]' + more)));
const cerca = async (d, q, o) => (await pdfSearcher(d).find(q, o)).hits.map(h => h.before + '[' + h.hit + ']' + h.after);
// Testo qualsiasi con ActualText.
const U = s => 'FEFF' + [...s].flatMap(c => [...c]).join('').split('').map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join(''), dice = s => doc(`/Span <</ActualText <${U(s)}>>> BDC ${T(50, 700, 'x')} EMC`);
test('parola spezzata a fine riga e parola divisa in due scritte', async () => {
  const d = await doc(T(50, 700, 'Questa riga arriva quasi fino al bordo e la pa-') + T(50, 688, 'rola divisa continua qui, con altro testo.') + T(50, 650, 'Nuo') + T(50 + 17.8, 650, 'vo paragrafo')); eq(await cerca(d, 'parola divisa'), ['Questa riga arriva quasi fino al bordo e la [parola divisa] continua qui, con altro testo.']); eq(await cerca(d, 'nuovo'), ['[Nuovo] paragrafo']);
});
test('legature, accenti composti, virgolette e spazi speciali', async () => {
  eq(await cerca(await dice('un ﬁore e un ﬃcus'), 'fiore'), ['un [ﬁore] e un ﬃcus']); eq(await cerca(await dice('un ﬁore e un ﬃcus dopo'), 'ficus'), ['un ﬁore e un [ﬃcus] dopo']);
  eq(await cerca(await dice('perché no'), 'perché'), ['[perché] no']); eq(await cerca(await dice('perché no'), 'perché'), ['[perché] no']); eq(await cerca(await dice('l’albero “vecchio”'), 'l\'albero "vecchio"'), ['[l’albero “vecchio”]']); eq(await cerca(await dice('dieci euro'), '  dieci   euro '), ['[dieci euro]']);
});
test('arabo ed ebraico, anche con le forme di presentazione', async () => { eq(await cerca(await dice('مرحبا بالعالم'), 'بالعالم'), ['مرحبا [بالعالم]']); eq(await cerca(await dice('ﻣﺮﺣﺒﺎ'), 'مرحبا'), ['[ﻣﺮﺣﺒﺎ]']); eq(await cerca(await dice('שלום עולם'), 'עולם'), ['שלום [עולם]']); });
test('maiuscole, parola intera, segni cercati alla lettera', async () => {
  const d = await doc(T(50, 700, 'Casa casale CASA (a.*b) casa')); eq((await cerca(d, 'casa')).length, 4); eq((await cerca(d, 'casa', { match: true })).length, 2); eq((await cerca(d, 'casa', { whole: true })).length, 3); eq((await cerca(d, 'casa', { whole: true, match: true })).length, 1); eq((await cerca(d, '.*')).length, 1); eq((await cerca(d, '(a.*b)')).length, 1); eq(await cerca(d, 'zzz'), []); eq(await cerca(d, '   '), []);
  eq((await cerca(await dice('İstanbul è grande, STRASSE'), 'grande')), ['İstanbul è [grande], STRASSE']);
});
test('si trovano anche celle, testo alternativo, campi e note', async () => {
  const d = await doc(T(50, 720, 'Articolo') + T(300, 720, 'Prezzo') + T(50, 705, 'Penna') + T(300, 705, '1,50') + T(50, 690, 'Gomma') + T(300, 690, '0,80'), { 30: '<</Type/Annot/Subtype/Text/Rect[10 10 20 20]/Contents(da rivedere)/T(Anna)>>', 31: '<</Type/Annot/Subtype/Widget/FT/Tx/Rect[50 100 150 120]/T(citta)/V(Torino)>>' }, undefined, '/Annots[30 0 R 31 0 R]');
  eq(await cerca(d, '1,50'), ['[1,50]']); eq(await cerca(d, 'penna 1,50'), []); eq(await cerca(d, 'rivedere'), ['da [rivedere]']); eq(await cerca(d, 'torino'), ['[Torino]']);
});
const molte = (n, f) => { const o = { 1: '<</Type/Catalog/Pages 2 0 R>>', ...FONT, 2: `<</Type/Pages/MediaBox[0 0 595 842]/Resources<</Font<</F 9 0 R>>>>/Count ${n}/Kids[${Array.from({ length: n }, (_, i) => `${10 + 2 * i} 0 R`).join(' ')}]>>` }; for (let i = 0; i < n; i++) { o[10 + 2 * i] = `<</Type/Page/Parent 2 0 R/Contents ${11 + 2 * i} 0 R>>`; o[11 + 2 * i] = { s: f(i) }; } return makePdf(o); };
test('300 pagine: i risultati arrivano strada facendo, dalla pagina in cui si è, e si può smettere', async () => {
  const d = await pdfOpen(molte(300, i => T(50, 700, `Pagina ${i + 1} con la parola comune`))), s = pdfSearcher(d), visti = []; const r = await s.find('comune', { from: 100, onPage: (i, hits) => visti.push([i, hits.length]) }); eq([r.hits.length, r.more, r.blind], [300, false, 0]); eq(visti.slice(0, 2), [[100, 1], [101, 1]]); eq(visti.at(-1), [99, 1]); eq(r.hits.map(h => h.page), Array.from({ length: 300 }, (_, i) => i));
  const stop = new AbortController(); let n = 0; const p = pdfSearcher(d).find('comune', { signal: stop.signal, onPage: () => { if (++n === 5) stop.abort(); } }); eq(await p.then(() => 'finita', e => e.code), 'interrotto'); eq(n, 5);
  // La seconda ricerca non rilegge le pagine.
  const t = performance.now(); eq((await s.find('pagina 30')).hits.length, 2); ok(performance.now() - t < 60, 'la seconda ricerca è lenta');
});
test('le pagine in cui non si può cercare si contano', async () => { const d = await doc('q 595 0 0 842 0 0 cm /I Do Q', { 30: { d: '/Type/XObject/Subtype/Image/Width 2/Height 2/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'abcd' } }, '/XObject<</I 30 0 R>>'); const r = await pdfSearcher(d).find('a'); eq([r.hits.length, r.blind], [0, 1]); });
test('ostile: 5 milioni di «a» cercando «aaaa»', async () => {
  const s = pdfSearcher({ pages: [0], pause() { return performance.now() - this.t < 12 ? undefined : new Promise(r => setImmediate(() => { this.t = performance.now(); r(); })); }, t: performance.now() }); s.pages[0] = { text: 'a'.repeat(5e6), at: [0], blind: false };
  let worst = 0, last = performance.now(), on = true; const tick = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; if (on) setImmediate(tick); }; setImmediate(tick); const r = await s.find('aaaa'); on = false; eq([r.hits.length, r.more], [10000, true]); ok(worst < 100, `ferma per ${worst | 0} ms`);
  s.pages[0] = { text: 'ﬁ'.repeat(5e5), at: [0], blind: false }; worst = 0; on = true; last = performance.now(); setImmediate(tick); await s.find('zz'); on = false; ok(worst < 300, `legature: ferma per ${worst | 0} ms`);
});
await test('la ricerca usa il testo già letto dalla vista e ripiega ogni pagina una volta sola', async () => {
  const d = await doc(T(50, 700, 'Testo vero della pagina')), vero = await M.pdfRead(d, 0), finto = { ...vero, blocks: JSON.parse(JSON.stringify(vero.blocks).replaceAll('vero', 'già letto')) };
  const s = pdfSearcher(d, { readOf: i => i === 0 ? finto : null }); eq((await s.find('già letto')).hits.length, 1, 'non usa il testo della vista');
  await s.find('pagina'); const f = s.pages[0].folds; ok(f && f[0], 'il testo ripiegato non resta'); const was = f[0]; await s.find('testo'); ok(s.pages[0].folds[0] === was, 'ripiega di nuovo');
  eq(await s.text(0), s.pages[0].text);
});
run('Ricerca');
