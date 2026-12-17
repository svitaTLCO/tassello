// Prove dei contorni dei caratteri incorporati: node ufficio/prove/pdf-contorni.mjs
import { load, bytes, test, eq, ok, throws, run } from './pdf-base.mjs';
import { makeTtf, makeCff, makeType1, sfntOf, box } from './font-finti.mjs';
const { pdfFontFile } = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js']);
// Estremi del contorno: [x minima, y minima, x massima, y massima].
const lim = g => { const x = [], y = []; for (const [, ...p] of g) for (let i = 0; i < p.length; i += 2) { x.push(p[i]); y.push(p[i + 1]); } return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
const kinds = g => g.map(c => c[0]).join('');

const base = { glyphs: [null, { c: box(100) }, { comp: [[1, 50, 60], [1, 200, 0, .5]] }, { c: [[[0, 0, 1], [100, 100, 0], [200, 0, 1]]] }], cmap: [[3, 1, 4, { 65: 1, 232: 2 }], [1, 0, 0, { 66: 2 }], [3, 0, 4, { 0xF041: 3 }], [0, 3, 12, { 0x1F600: 3 }], [1, 1, 6, { 70: 1, 72: 3 }]] };
test('TrueType: glifo semplice', () => { const f = pdfFontFile(makeTtf(base)); eq(f.kind, 'truetype'); eq(f.glyphCount, 4); eq(f.matrix, [.001, 0, 0, .001, 0, 0]); eq(lim(f.glyph(1)), [0, 0, 100, 100]); eq(kinds(f.glyph(1)), 'MLLLZ'); eq(f.adv(1), 501); eq(f.glyph(0), []); });
test('TrueType: curva quadratica', () => eq(pdfFontFile(makeTtf(base)).glyph(3)[1], ['C', 200 / 3, 200 / 3, 400 / 3, 200 / 3, 200, 0]));
test('TrueType: glifo composto', () => eq(lim(pdfFontFile(makeTtf(base)).glyph(2)), [50, 0, 250, 160]));
test('TrueType: cmap 0, 4, 6 e 12', () => { const f = pdfFontFile(makeTtf(base)); eq([f.cmap(3, 1)(65), f.cmap(3, 1)(232), f.cmap(3, 1)(66), f.cmap(1, 0)(66), f.cmap(3, 0)(0xF041), f.cmap(0, 3)(0x1F600), f.cmap(1, 1)(72), f.cmap(1, 1)(71)], [1, 2, 0, 2, 3, 3, 3, 0]); eq(f.cmap(3, 10), null); });
test('TrueType senza cmap, name, OS/2, hmtx', () => { const f = pdfFontFile(makeTtf({ ...base, cmap: null, omit: ['hmtx', 'hhea'] })); eq(f.cmap(3, 1), null); eq(lim(f.glyph(1)), [0, 0, 100, 100]); eq(f.adv(1), null); });
test('TrueType: nomi della tabella post', () => { const f = pdfFontFile(makeTtf({ ...base, post: ['.notdef', 'A', 'egrave', 'strano'] })); eq(f.byName('egrave'), 2); eq(f.byName('boh'), -1); });
test('TrueType con intestazione «true»', () => eq(pdfFontFile(makeTtf({ ...base, sfnt: [116, 114, 117, 101] })).glyphCount, 4));
test('glifo composto che richiama sé stesso', () => ok(Array.isArray(pdfFontFile(makeTtf({ glyphs: [null, { comp: [[1, 1, 1], [1, 2, 2], [1, 3, 3]] }] })).glyph(1))));
test('tabella troncata: glifo vuoto', () => { const f = pdfFontFile(makeTtf({ ...base, glyfLast: true }).slice(0, -24)); eq(lim(f.glyph(1)), [0, 0, 100, 100]); eq(f.glyph(3), []); });
test('file che non è un carattere', () => throws(() => pdfFontFile(bytes('niente di utile qui dentro')), /carattere/));

const quad = '100 0 rmoveto 100 hlineto 100 vlineto -100 hlineto endchar';
const cffA = { glyphs: [{ id: 0, cs: 'endchar' }, { id: 34, cs: quad }, { id: 391, cs: '50 0 hmoveto 0 callsubr endchar' }, { id: 35, cs: '7 1 2 hstem 3 4 vstem hintmask #80 0 0 rmoveto 10 20 30 40 50 60 rrcurveto endchar' }], strings: ['strano'], enc: { 66: 1, 200: 2 }, subrs: Array(108).fill('return'), widths: [600, 500] };
cffA.subrs[107] = '10 20 rlineto return';
test('CFF nudo: nomi, codifica e larghezze', () => { const f = pdfFontFile(makeCff(cffA)); eq(f.kind, 'cff'); eq(f.glyphCount, 4); eq([f.byName('A'), f.byName('strano'), f.byName('B'), f.byName('C')], [1, 2, 3, -1]); eq([f.builtin.get(66), f.builtin.get(200)], [1, 2]); eq(lim(f.glyph(1)), [100, 0, 200, 100]); eq([f.adv(1), f.adv(2), f.adv(3)], [600, 550, 507]); });
test('CFF: sottoprogrammi e hintmask', () => { const f = pdfFontFile(makeCff(cffA)); eq(f.glyph(2).slice(0, 2), [['M', 0, 0], ['L', 10, 20]]); eq(f.glyph(3)[1], ['C', 10, 20, 40, 60, 90, 120]); });
test('CFF senza elenco dei nomi ma con codifica propria: i nomi non contano', () => { const c = { glyphs: [{ id: 0, cs: 'endchar' }, { id: 1, cs: 'endchar' }], rawEnc: [0, 1, 65], noNames: true }; eq([pdfFontFile(makeCff(c)).vague, pdfFontFile(makeCff({ ...c, noNames: false })).vague], [true, false]); });
test('CFF: codifica standard', () => eq(pdfFontFile(makeCff({ ...cffA, enc: null })).builtin.get(65), 1));
test('CFF: codifica a intervalli con aggiunte', () => eq([...pdfFontFile(makeCff({ ...cffA, rawEnc: [129, 1, 70, 2, 1, 99, 0, 34] })).builtin], [[70, 1], [71, 2], [72, 3], [99, 1]]));
test('CFF: matrice propria', () => eq(pdfFontFile(makeCff({ ...cffA, matrix: [.0005, 0, 0, .0005, 0, 0] })).matrix, [.0005, 0, 0, .0005, 0, 0]));
test('CFF: numeri di troppo prima di uno spostamento', () => { const f = pdfFontFile(makeCff({ glyphs: [{ id: 0, cs: 'endchar' }, { id: 34, cs: '36 100 0 rmoveto 50 hlineto 50 vlineto 36 100 200 rmoveto 50 hlineto 50 vlineto 9 10 hmoveto 9 20 vmoveto endchar' }] })); eq(f.glyph(1).filter(c => c[0] === 'M'), [['M', 100, 0], ['M', 250, 250], ['M', 310, 300], ['M', 310, 320]]); });
test('CFF: accento con endchar', () => { const f = pdfFontFile(makeCff({ glyphs: [{ id: 0, cs: 'endchar' }, { id: 34, cs: quad }, { id: 124, cs: quad }, { id: 200, cs: '300 400 65 193 endchar' }] })); eq(lim(f.glyph(3)), [100, 0, 500, 500]); });
test('CFF CID con FDSelect', () => {
  const f = pdfFontFile(makeCff({ glyphs: [{ id: 0, cs: 'endchar' }, { id: 500, cs: quad }, { id: 900, cs: quad }], fds: [{}, { matrix: [.002, 0, 0, .002, 0, 0] }], sel: [0, 0, 1] }));
  eq([f.byCid(500), f.byCid(900), f.byCid(1)], [1, 2, 0]); eq(f.cid, true); eq(lim(f.glyph(1)), [100, 0, 200, 100]); eq(lim(f.glyph(2)), [200, 0, 400, 200]);
});
test('CFF dentro OpenType', () => { const f = pdfFontFile(sfntOf({ 'CFF ': makeCff(cffA), maxp: [0, 0, 80, 0, 0, 4] }, [], [79, 84, 84, 79])); eq(f.byName('A'), 1); eq(lim(f.glyph(1)), [100, 0, 200, 100]); });
test('CFF che richiama sé stesso', () => ok(Array.isArray(pdfFontFile(makeCff({ glyphs: [{ id: 0, cs: 'endchar' }, { id: 34, cs: '0 0 rmoveto -107 callsubr' }], subrs: ['-107 callsubr -107 callsubr -107 callsubr -107 callsubr'] })).glyph(1))));
test('CFF: charstring troncata', () => eq(pdfFontFile(makeCff({ glyphs: [{ id: 0, cs: 'endchar' }, { id: 34, cs: '10 10 rmoveto 50 hlineto #1c' }] })).glyph(1).length >= 2, true));

const t1 = { glyphs: { '.notdef': '0 250 hsbw endchar', A: '20 600 hsbw 100 0 rmoveto 100 hlineto 100 vlineto -100 hlineto closepath endchar', acute: '0 300 hsbw 10 hmoveto 50 hlineto 50 vlineto closepath endchar',
  Aacute: '20 600 hsbw 0 300 400 65 194 seac', f: '0 500 hsbw 0 100 rmoveto 1 callsubr 50 0 rmoveto 2 callsubr 10 -5 rmoveto 2 callsubr 10 0 rmoveto 2 callsubr 10 0 rmoveto 2 callsubr 10 0 rmoveto 2 callsubr 10 5 rmoveto 2 callsubr 10 0 rmoveto 2 callsubr 50 160 100 0 callsubr 30 vlineto closepath endchar',
  h: '0 500 hsbw 4 1 3 callothersubr pop callsubr 10 hmoveto 1000 2 div hlineto closepath endchar' },
  subrs: ['3 0 callothersubr pop pop setcurrentpoint return', '0 1 callothersubr return', '0 2 callothersubr return', 'return', '10 20 hstem return'] };
for (const [nome, o] of Object.entries({ binario: {}, esadecimale: { hex: true }, pfb: { pfb: true }, 'lenIV 0': { lenIV: 0 }, 'lenIV -1': { lenIV: -1 }, 'con -|': { rd: '-|' } })) test('Type 1 ' + nome, () => {
  const f = pdfFontFile(makeType1({ ...t1, ...o })); eq(f.kind, 'type1'); const g = n => f.glyph(f.byName(n));
  eq(lim(g('A')), [120, 0, 220, 100]); eq(f.adv(f.byName('A')), 600); eq(f.builtin.get(65), f.byName('A'));
});
test('Type 1: seac', () => eq(lim(pdfFontFile(makeType1(t1)).glyph(3)), [120, 0, 380, 450]));
test('Type 1: flex', () => { const g = pdfFontFile(makeType1(t1)).glyph(4); eq(kinds(g), 'MCCLZ'); eq(g[1], ['C', 60, 95, 70, 95, 80, 95]); eq(g[2], ['C', 90, 95, 100, 100, 110, 100]); });
test('Type 1: hint replacement e div', () => eq(lim(pdfFontFile(makeType1(t1)).glyph(5)), [10, 0, 510, 0]));
test('Type 1: codifica propria', () => { const f = pdfFontFile(makeType1({ ...t1, enc: '256 array\n0 1 255 {1 index exch /.notdef put} for\ndup 33 /A put\ndup 8#101 /f put\nreadonly def' })); eq([f.builtin.get(33), f.builtin.get(65)], [1, 4]); });
await run('Contorni');
