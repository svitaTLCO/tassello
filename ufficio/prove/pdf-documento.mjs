// Prove del documento PDF, della xref e della riparazione: node ufficio/prove/pdf-documento.mjs
import zlib from 'node:zlib';
import { load, bytes, latin, makePdf, makePdfX, onePage, test, eq, ok, rejects, run } from './pdf-base.mjs';
const { pdfOpen, PdfRef, PdfDict } = load(['14-pdf-core.js', '14b-pdf-filters.js']);

const tre = {
  1: '<</Type/Catalog/Pages 2 0 R>>', 2: '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 3/MediaBox[0 0 300 400]/Rotate 90/Resources<</A 1>>>>',
  3: '<</Type/Page/Parent 2 0 R/Contents 6 0 R/MediaBox[200 100 0 0]/Rotate 0>>', 4: '<</Type/Pages/Parent 2 0 R/Kids[5 0 R 9 0 R]/Count 2/CropBox[10 10 900 200]>>',
  5: '<</Type/Page/Parent 4 0 R/Contents 7 0 R>>', 6: { s: 'prima' }, 7: { s: 'seconda' }, 8: { s: 'terza pagina\nendstre' }, 9: '<</Type/Page/Parent 4 0 R/Contents 8 0 R/Rotate -90>>' };
const buono = makePdf(tre), T = latin(buono);
const codes = d => d.warnings.map(w => w.code);
const contenuto = async (d, i) => latin(await d.stream(d.pages[i].dict.get('Contents')));

test('tabella xref', async () => { const d = await pdfOpen(buono); eq(d.pages.length, 3); eq(await contenuto(d, 2), 'terza pagina\nendstre'); eq(codes(d), []); });
test('valori ereditati', async () => { const d = await pdfOpen(buono), [a, b, c] = d.pages;
  eq([a.box, a.rotate], [[0, 0, 200, 100], 0]); eq([b.box, b.rotate], [[10, 10, 300, 200], 90]); eq(c.rotate, 270); eq(b.resources.get('A'), 1); });
test('xref a flusso e oggetti compressi', async () => {
  const pack = { 1: tre[1], 2: tre[2], 3: tre[3], 4: tre[4], 5: tre[5], 9: tre[9] }, d = await pdfOpen(makePdfX({ 6: tre[6], 7: tre[7], 8: tre[8] }, pack, { deflate: zlib.deflateSync }));
  eq(d.pages.length, 3); eq(await contenuto(d, 1), 'seconda'); eq(codes(d), []);
});
test('riparazione con oggetti compressi', async () => {
  const f = latin(makePdfX({ 6: tre[6], 7: tre[7], 8: tre[8] }, { 1: tre[1], 2: tre[2], 3: tre[3], 4: tre[4], 5: tre[5], 9: tre[9] }, { deflate: zlib.deflateSync })).replace(/startxref\n\d+/, 'startxref\n3');
  const d = await pdfOpen(bytes(f)); eq(d.pages.length, 3); eq(await contenuto(d, 2), 'terza pagina\nendstre'); eq(codes(d), ['file-riparato']);
});
test('aggiornamenti incrementali', async () => {
  const a = makePdf({ 6: { s: 'nuova' } }, { prev: buono }), b = makePdf({ 7: { s: 'altra' } }, { prev: a }), d = await pdfOpen(b);
  eq([await contenuto(d, 0), await contenuto(d, 1), await contenuto(d, 2)], ['nuova', 'altra', 'terza pagina\nendstre']); eq(codes(d), []);
});
test('file ibrido', async () => {
  // La tabella non conosce l'oggetto 7: lo indica il flusso XRefStm.
  const p7 = T.indexOf('7 0 obj'), row = Buffer.from([1, p7 >> 8, p7 & 255]), cut = T.lastIndexOf('xref\n', T.lastIndexOf('trailer')), x = `60 0 obj\n<</Type/XRef/W[1 2 0]/Index[7 1]/Size 61/Length 3>>\nstream\n${latin(row)}\nendstream\nendobj\n`;
  const tail = T.slice(cut).replace(/7 1\n\d{10} 00000 n \n/, '').replace('/Root', `/XRefStm ${cut}/Root`).replace(/startxref\n\d+/, `startxref\n${cut + x.length}`);
  const d = await pdfOpen(bytes(T.slice(0, cut) + x + tail)); eq(await contenuto(d, 1), 'seconda'); eq(codes(d), []);
});
test('tabella che parte da 1 invece che da 0', async () => {
  const cut = T.lastIndexOf('xref\n', T.lastIndexOf('trailer')), pos = [...Array(9)].map((_, i) => T.indexOf(`\n${i + 1} 0 obj`) + 1);
  const x = 'xref\n1 10\n0000000000 65535 f \n' + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('') + T.slice(T.indexOf('trailer'));
  const d = await pdfOpen(bytes(T.slice(0, cut) + x)); eq(d.pages.length, 3); eq(codes(d), []);
});

const xr = T.lastIndexOf('xref\n', T.lastIndexOf('trailer'));
const rovine = {
  startxrefErrato: t => t.replace(/startxref\n\d+/, 'startxref\n12'), startxrefMancante: t => t.replace(/startxref[^]*$/, ''),
  posizioniSpostate: t => t.replace(/(\d{10}) 00000 n/g, (m, p) => String(+p + 7).padStart(10, '0') + ' 00000 n'),
  xrefMancante: t => t.slice(0, xr), rumoreInTesta: t => 'x'.repeat(200) + '\n' + t, lengthErrata: t => t.replace(/\/Length \d+/g, '/Length 3'),
  lengthTroppoGrande: t => t.replace(/\/Length \d+/g, '/Length 99999'), senzaTrailer: t => t.replace(/trailer[^]*?>>/, ''), troncato: t => t.slice(0, t.indexOf('9 0 obj') + 80),
  tagliatoNellaXref: t => t.slice(0, xr + 40), coda: t => t + '\0'.repeat(3000) };
for (const [nome, rovina] of Object.entries(rovine)) test('riparazione: ' + nome, async () => {
  const d = await pdfOpen(bytes(rovina(T))); eq(d.pages.length, 3); ok((await contenuto(d, 2)).includes('terza'));
});
test('senza intestazione', async () => eq((await pdfOpen(bytes(T.slice(T.indexOf('1 0 obj'))))).pages.length, 3));
test('la riparazione tiene l’ultima definizione', async () => {
  const d = await pdfOpen(bytes(latin(makePdf({ 6: { s: 'nuova' } }, { prev: buono })).replace(/startxref\n\d+\n%%EOF\n$/, ''))); eq(d.pages.length, 3);
  const e = await pdfOpen(bytes(latin(makePdf({ 6: { s: 'nuova' } }, { prev: buono })).replace(/(\d{10}) 00000 n/g, '0000000005 00000 n'))); eq(await contenuto(e, 0), 'nuova'); eq(codes(e), ['file-riparato']);
});
test('Prev circolare', async () => { const t = latin(makePdf(onePage('x'))), at = /startxref\n(\d+)/.exec(t)[1]; eq((await pdfOpen(bytes(t.replace('/Root', `/Prev ${at}/Root`)))).pages.length, 1); });
test('Kids circolare', async () => { const o = onePage('x'); o[2] = '<</Type/Pages/Kids[3 0 R 2 0 R]/Count 2>>'; eq((await pdfOpen(makePdf(o))).pages.length, 1); });
test('Length che richiama sé stessa', async () => { const o = { ...tre, 6: '<</Length 6 0 R>>\nstream\nprima\nendstream' }, d = await pdfOpen(makePdf(o)); eq(await contenuto(d, 0), 'prima'); });
test('Length indiretta', async () => { const o = { ...tre, 6: '<</Length 10 0 R>>\nstream\nendstream!\nendstream', 10: '10' }, d = await pdfOpen(makePdf(o)); eq(await contenuto(d, 0), 'endstream!'); });
test('albero delle pagine rotto', async () => { const o = { ...tre, 2: '<</Type/Pages>>' }, d = await pdfOpen(makePdf(o)); eq(d.pages.length, 3); ok(codes(d).includes('file-riparato')); });
test('catalogo sbagliato nel trailer', async () => eq((await pdfOpen(makePdf(tre, { trailer: '/Root 6 0 R' }))).pages.length, 3));
test('oggetto mancante è null', async () => { const d = await pdfOpen(buono); eq(await d.get(new PdfRef(999, 0)), null); eq(await d.key(new PdfDict(), 'A', 'B'), null); });
test('riferimenti in cerchio', async () => { const d = await pdfOpen(makePdf({ ...tre, 10: '11 0 R', 11: '10 0 R' })); eq(await d.get(new PdfRef(10, 0)), null); });
test('MediaBox mancante', async () => eq((await pdfOpen(makePdf(onePage('x', '', {}, '')))).pages[0].box, [0, 0, 612, 792]));
test('filtro indiretto', async () => { const d = await pdfOpen(makePdf({ ...tre, 6: { d: '/Filter 10 0 R', s: zlib.deflateSync('prima') }, 10: '/FlateDecode' })); eq(await contenuto(d, 0), 'prima'); });
test('non è un PDF', () => rejects(pdfOpen(bytes('ciao')), 'non-pdf'));
test('vuoto', () => rejects(pdfOpen(bytes('')), 'non-pdf'));
test('senza pagine', () => rejects(pdfOpen(makePdf({ 1: '<</Type/Catalog/Pages 2 0 R>>', 2: '<</Type/Pages/Kids[]/Count 0>>' })), 'senza-pagine'));
test('file ibrido: la voce libera della tabella non copre XRefStm', async () => {
  const p7 = T.indexOf('7 0 obj'), row = Buffer.from([1, p7 >> 8, p7 & 255]), cut = T.lastIndexOf('xref\n', T.lastIndexOf('trailer')), x = `60 0 obj\n<</Type/XRef/W[1 2 0]/Index[7 1]/Size 61/Length 3>>\nstream\n${latin(row)}\nendstream\nendobj\n`;
  const tail = T.slice(cut).replace(new RegExp(String(p7).padStart(10, '0') + ' 00000 n'), '0000000000 00000 f').replace('/Root', `/XRefStm ${cut}/Root`).replace(/startxref\n\d+/, `startxref\n${cut + x.length}`);
  const d = await pdfOpen(bytes(T.slice(0, cut) + x + tail)); eq(await contenuto(d, 1), 'seconda'); eq(codes(d), []);
});
test('Rotate non multiplo di 90', async () => eq((await pdfOpen(makePdf(onePage('x', '', {}, '/MediaBox[0 0 9 9]/Rotate 45')))).pages[0].rotate, 0));
test('pagina mancante: resta vuota al suo posto, con avviso', async () => { const d = await pdfOpen(makePdf({ ...tre, 5: 'null' })); eq(d.pages.length, 3); eq(d.pages[1].box, [10, 10, 300, 200]); ok(codes(d).includes('pagina-mancante')); });
test('albero delle pagine circolare: avviso', async () => { const d = await pdfOpen(makePdf({ ...tre, 4: '<</Type/Pages/Kids[5 0 R 2 0 R 9 0 R]>>' })); eq(d.pages.length, 3); eq(codes(d), ['pagine-circolari']); });
test('endstream storpiato: il flusso finisce a endobj', async () => { const d = await pdfOpen(bytes(T.replace(/\/Length 7>>(\s*stream\s)seconda\nendstream/, '/Length 9>>$1seconda\nendsteam'))); eq(await contenuto(d, 1), 'seconda'); });
test('tetto dei byte decompressi per documento', async () => { const o = onePage('x'), big = zlib.deflateSync(Buffer.alloc(5e5)); for (const k of [10, 11, 12]) o[k] = { d: '/Filter/FlateDecode', s: big }; const d = await pdfOpen(makePdf(o), { limits: { total: 1e6 } }), n = []; for (const k of [10, 11, 12]) n.push((await d.stream(new PdfRef(k, 0))).length); eq(n.slice(0, 2), [5e5, 5e5]); ok(n[2] < 1e5); ok(codes(d).includes('flusso-troppo-grande')); });
test('più di 200.000 pagine: avviso, e si aprono le prime', async () => { const o = { ...tre, 2: `<</Type/Pages/Count 200001/Kids[${'5 0 R '.repeat(200001)}]>>` }, d = await pdfOpen(makePdf(o)); eq(d.pages.length, 200000); ok(codes(d).includes('troppe-pagine')); });
test('compressione sconosciuta: lo si dice, non «non è un PDF»', async () => { let e; try { await pdfOpen(bytes('%PDF-2.0\n1 0 obj\n<</Type/XRef/W[1 2 1]/Size 5/Filter/BrotliDecode/Length 4/Root 2 0 R>>\nstream\nabcd\nendstream\nendobj\nstartxref\n9\n%%EOF')); } catch (x) { e = x; } eq(e?.code, 'compressione-sconosciuta'); ok(/BrotliDecode/.test(e.message)); });
test('modulo XFA dinamico: avviso', async () => { const o = onePage('x'); o[1] = '<</Type/Catalog/Pages 2 0 R/NeedsRendering true/AcroForm<</XFA[(a) 10 0 R]/Fields[]>>>>'; eq(codes(await pdfOpen(makePdf(o))), ['modulo-xfa']); });
await run('Documento');
