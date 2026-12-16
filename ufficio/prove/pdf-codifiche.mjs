// Prove di codifiche, mappe e larghezze dei caratteri PDF: node ufficio/prove/pdf-codifiche.mjs
import { load, bytes, latin, makePdf, onePage, test, eq, ok, run } from './pdf-base.mjs';
import { makeTtf, makeCff, makeType1, box } from './font-finti.mjs';
const { pdfOpen, pdfFont, PdfStr, pdfGlyphText } = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js']);

// Apre un PDF con il font all'oggetto 10 e gli altri oggetti indicati, e restituisce il font letto.
async function font(dict, extra = {}) { const doc = await pdfOpen(makePdf(onePage('', '', { 10: `<</Type/Font${dict}>>`, ...extra }))); const f = await pdfFont(doc, await doc.object(10)); f.codes = doc.warnings.map(w => w.code); return f; }
const dec = (f, s) => f.decode(new PdfStr(typeof s === 'string' ? bytes(s) : Uint8Array.from(s)));
const text = (f, s) => dec(f, s).map(g => g.text).join(''), gids = (f, s) => dec(f, s).map(g => g.gid), widths = (f, s) => dec(f, s).map(g => g.width);
const file2 = (o, d = '') => ({ 11: `<</Type/FontDescriptor/FontName/X/FontFile2 12 0 R${d}>>`, 12: { s: makeTtf(o) } });
const file3 = (b, d = '') => ({ 11: `<</Type/FontDescriptor/FontName/X/FontFile3 12 0 R${d}>>`, 12: { d: '/Subtype/Type1C', s: b } });
const DESC = '/FontDescriptor 11 0 R';

test('nomi dei glifi', () => eq(['A', 'egrave', 'uni00E8', 'u1F600', 'uni00410042', 'f_i', 'A.alt', 'fi', 'Euro', 'alpha', 'afii10017', 'afii10071', 'Gcommaaccent', 'Scaron', 'oneoldstyle', 'Asmall', 'twosuperior', 'arrowright', 'lessequal', 'quoteright', 'hyphen', 'boh'].map(pdfGlyphText),
  ['A', 'è', 'è', '😀', 'AB', 'fi', 'A', 'fi', '€', 'α', 'А', 'ё', 'Ģ', 'Š', '1', 'a', '²', '→', '≤', '’', '-', '']));
test('WinAnsi', async () => eq(text(await font('/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding'), [0x41, 0xE8, 0x80, 0x92, 0x96, 0x95, 0xA0]), 'Aè€’–• '));
test('MacRoman', async () => eq(text(await font('/Subtype/Type1/BaseFont/Helvetica/Encoding/MacRomanEncoding'), [0x41, 0x8F, 0xD5, 0xDE]), 'Aè’fi'));
test('Standard con Differences', async () => { const f = await font('/Subtype/Type1/BaseFont/Helvetica/Encoding<</Differences[65/egrave/agrave 200/uni20AC]>>'); eq(text(f, [65, 66, 67, 200, 0x27]), 'èàC€’'); eq(widths(f, [65, 66]), [556, 556]); });
test('Symbol e ZapfDingbats', async () => { eq(text(await font('/Subtype/Type1/BaseFont/Symbol'), [0x61, 0x62, 0xA3, 0xB7, 0x57]), 'αβ≤•Ω'); eq(text(await font('/Subtype/Type1/BaseFont/ZapfDingbats'), [0x34, 0x6C, 0x6E, 0xD5]), '✔●■→'); });

test('font standard: larghezze', async () => {
  const w = async n => widths(await font(`/Subtype/Type1/BaseFont/${n}/Encoding/WinAnsiEncoding`), 'A i~');
  eq(await w('Helvetica'), [667, 278, 222, 584]); eq(await w('Helvetica-BoldOblique'), [722, 278, 278, 584]); eq(await w('Times-Roman'), [722, 250, 278, 541]); eq(await w('Times-Bold'), [722, 250, 278, 520]);
  eq(await w('Times-Italic'), [611, 250, 278, 541]); eq(await w('Times-BoldItalic'), [667, 250, 278, 570]); eq(await w('Courier'), [600, 600, 600, 600]); eq(await w('ArialMT'), [667, 278, 222, 584]);
  eq(widths(await font('/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding'), [0xC8, 0x97, 0x92]), [667, 1000, 222]);
});
test('font standard: nessun avviso; altri font non incorporati: avviso', async () => {
  const a = await font('/Subtype/Type1/BaseFont/Times-Bold'); eq(a.codes, []); eq(a.face, null); ok(/Times/.test(a.css.family) && a.css.weight === 700);
  const b = await font('/Subtype/TrueType/BaseFont/ABCDEF+Garamond-Italic/Encoding/WinAnsiEncoding'); eq(b.codes, ['font-sostituito']); ok(b.css.family.startsWith('"Garamond') && b.css.style === 'italic');
});
test('Widths e MissingWidth', async () => eq(widths(await font(`/Subtype/Type1/BaseFont/X/FirstChar 65/LastChar 66/Widths[100 200]${DESC}`, { 11: '<</MissingWidth 333/Flags 32>>' }), 'ABC'), [100, 200, 333]));
test('spazio', async () => { const f = await font('/Subtype/Type1/BaseFont/Helvetica'); eq(dec(f, ' a').map(g => g.space), [true, false]); });

const G = [null, { c: box(100) }, { c: box(200) }, { c: box(300) }];
test('TrueType con WinAnsi e cmap (3,1)', async () => { const f = await font(`/Subtype/TrueType/BaseFont/X/Encoding/WinAnsiEncoding${DESC}`, file2({ glyphs: G, cmap: [[3, 1, 4, { 65: 1, 0x20AC: 2 }]] }, '/Flags 32')); eq(gids(f, [65, 0x80, 66]), [1, 2, 0]); eq(widths(f, [65]), [501]); eq(f.codes, []); });
test('TrueType con WinAnsi e solo cmap (1,0)', async () => eq(gids(await font(`/Subtype/TrueType/Encoding/WinAnsiEncoding${DESC}`, file2({ glyphs: G, cmap: [[1, 0, 0, { 65: 1, 0x8F: 2 }]] }, '/Flags 32')), [65, 0xE8]), [1, 2]));
test('TrueType simbolico, cmap (3,0) a F000', async () => eq(gids(await font(`/Subtype/TrueType${DESC}`, file2({ glyphs: G, cmap: [[3, 0, 4, { 0xF041: 3 }]] }, '/Flags 4')), [65]), [3]));
test('TrueType simbolico, cmap (1,0)', async () => eq(gids(await font(`/Subtype/TrueType${DESC}`, file2({ glyphs: G, cmap: [[1, 0, 0, { 1: 2, 65: 3 }]] }, '/Flags 4')), [1, 65]), [2, 3]));
test('TrueType detto simbolico ma con solo cmap (3,1)', async () => eq(gids(await font(`/Subtype/TrueType/Encoding/WinAnsiEncoding${DESC}`, file2({ glyphs: G, cmap: [[3, 1, 4, { 65: 1 }]] }, '/Flags 4')), [65]), [1]));
test('TrueType senza cmap: il codice è il glifo', async () => eq(gids(await font(`/Subtype/TrueType${DESC}`, file2({ glyphs: G }, '/Flags 4')), [2, 9]), [2, 0]));
test('TrueType: Differences con i nomi di post', async () => eq(gids(await font(`/Subtype/TrueType/Encoding<</Differences[1/strano/A]>>${DESC}`, file2({ glyphs: G, post: ['.notdef', 'A', 'strano', 'B'] }, '/Flags 32')), [1, 2]), [2, 1]));

const quad = '100 0 rmoveto 100 hlineto 100 vlineto -100 hlineto endchar', CFF = { glyphs: [{ id: 0, cs: 'endchar' }, { id: 34, cs: quad }, { id: 35, cs: quad }], enc: { 1: 1, 2: 2 }, widths: [600, 500] };
test('CFF con la codifica del font', async () => { const f = await font(`/Subtype/Type1${DESC}`, file3(makeCff(CFF))); eq(gids(f, [1, 2]), [1, 2]); eq(text(f, [1, 2]), 'AB'); eq(widths(f, [1]), [600]); });
test('CFF con Differences e WinAnsi', async () => { const f = await font(`/Subtype/Type1/Encoding<</BaseEncoding/WinAnsiEncoding/Differences[7/B]>>${DESC}`, file3(makeCff(CFF))); eq(gids(f, [65, 7]), [1, 2]); });
test('Type 1 incorporato', async () => { const b = makeType1({ glyphs: { '.notdef': '0 250 hsbw endchar', B: '0 700 hsbw endchar' } }), f = await font(`/Subtype/Type1${DESC}`, { 11: '<</FontFile 12 0 R>>', 12: { s: b } }); eq(gids(f, 'B'), [1]); eq(widths(f, 'B'), [700]); });
test('font rovinato', async () => { const f = await font(`/Subtype/TrueType/BaseFont/X/Encoding/WinAnsiEncoding${DESC}`, { 11: '<</FontFile2 12 0 R/Flags 34>>', 12: { s: 'rumore'.repeat(50) } }); eq(f.face, null); ok(f.css); eq(dec(f, 'A')[0].text, 'A'); eq(f.codes, ['font-illeggibile']); });

const t0 = (d, enc = '/Identity-H', top = '') => `/Subtype/Type0/BaseFont/X/Encoding${enc}/DescendantFonts[13 0 R]${top}`, cid = (d, sub = 'CIDFontType2') => ({ 13: `<</Type/Font/Subtype/${sub}/BaseFont/X${DESC}${d}>>` });
test('Identity-H con CIDToGIDMap e larghezze W', async () => {
  const f = await font(t0(), { ...file2({ glyphs: G }), ...cid('/CIDToGIDMap 14 0 R/DW 900/W[1[111 222] 5 7 333]'), 14: { s: Uint8Array.from([0, 0, 0, 3, 0, 1]) } });
  eq(gids(f, [0, 1, 0, 2, 0, 0]), [3, 1, 0]); eq(widths(f, [0, 1, 0, 2, 0, 6, 0, 9]), [111, 222, 333, 900]); eq(dec(f, [0, 32])[0].space, false);
});
test('CID con CFF CID', async () => { const b = makeCff({ glyphs: [{ id: 0, cs: 'endchar' }, { id: 500, cs: quad }], fds: [{}], sel: [0, 0] }), f = await font(t0(), { ...file3(b), ...cid('', 'CIDFontType0') }); eq(gids(f, [1, 244]), [1]); eq(widths(f, [1, 244]), [1000]); });
test('CID con CFF semplice: il CID è il glifo', async () => eq(gids(await font(t0(), { ...file3(makeCff(CFF)), ...cid('', 'CIDFontType0') }), [0, 2]), [2]));
test('codice a un byte e mezzo in coda', async () => eq(dec(await font(t0(), { ...file2({ glyphs: G }), ...cid('') }), [0, 1, 0]).length, 2));
test('CMap incorporata a lunghezza mista', async () => {
  const map = '1 begincodespacerange <00> <7F> endcodespacerange 1 begincodespacerange <8000> <FFFF> endcodespacerange 1 begincidchar <41> 2 endcidchar 1 begincidrange <8001> <8003> 1 endcidrange';
  const f = await font(t0('', ' 15 0 R'), { ...file2({ glyphs: G }), ...cid(''), 15: { d: '/Type/CMap', s: map } }); eq(gids(f, [0x41, 0x80, 3, 0x41]), [2, 3, 2]);
});
test('ToUnicode', async () => {
  const map = '/CIDInit /ProcSet findresource begin 3 beginbfchar <0001> <0041> <0002> <00660069> <0003> <D83DDE00> endbfchar 2 beginbfrange <0010> <0012> <0061> <0020> <0021> [<0078> <0079>] endbfrange';
  const f = await font(t0('', '/Identity-H', '/ToUnicode 15 0 R'), { ...file2({ glyphs: G }), ...cid(''), 15: { s: map } }); eq(text(f, [0, 1, 0, 2, 0, 3, 0, 0x11, 0, 0x21]), 'Afi😀by');
});
test('ToUnicode a un byte su un font semplice', async () => eq(text(await font('/Subtype/Type1/BaseFont/Helvetica/ToUnicode 15 0 R', { 15: { s: '1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <41> <0042> endbfchar' } }), 'AC'), 'BC'));
test('ToUnicode rovinata', async () => eq(text(await font('/Subtype/Type1/BaseFont/Helvetica/ToUnicode 15 0 R', { 15: { s: 'beginbfchar <41> endbfchar [[[ beginbfrange <00> <FFFFFFFF> <00> endbfrange' } }), 'A').length > 0, true));
test('mappa CJK predefinita', async () => { const f = await font(t0('', '/90ms-RKSJ-H'), { ...file2({ glyphs: G }), ...cid('') }); eq(f.codes, ['mappa-non-supportata']); });
test('scrittura verticale', async () => eq((await font(t0('', '/Identity-V'), { ...file2({ glyphs: G }), ...cid('') })).vertical, true));
test('Type 3', async () => { const f = await font('/Subtype/Type3/FontMatrix[.01 0 0 .01 0 0]/FirstChar 97/Widths[50]/Encoding<</Differences[97/quadro]>>/CharProcs<</quadro 16 0 R>>', { 16: { s: '0 0 d0' } }); ok(f.type3.procs.has('quadro')); const g = dec(f, 'a')[0]; eq([g.name, g.width], ['quadro', 500]); });
test('dizionario vuoto', async () => eq(text(await font(''), 'A'), 'A'));
await run('Codifiche');
