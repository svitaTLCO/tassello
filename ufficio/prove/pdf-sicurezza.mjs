// PDF costruiti per bloccare o chiudere la scheda. Ogni caso gira in un processo suo; si misurano il tempo di CPU,
// il blocco più lungo fra due giri del ciclo degli eventi (il browser in quel tempo non risponde) e la memoria.
// node pdf-sicurezza.mjs [filtro]; TEMPI=1 stampa le misure. I limiti sono larghi: senza difese questi casi li superano di molte volte.
import zlib from 'node:zlib'; import os from 'node:os'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { load, makePdf, onePage, bytes, latin, ok, eq, test, run } from './pdf-base.mjs';
const CPU = 12e3, BLOCCO = 700, MEMORIA = 1800;
const z = s => zlib.deflateSync(Buffer.from(s, 'latin1')), zz = s => z(z(s)), F2 = '/Filter[/FlateDecode/FlateDecode]', fl = (s, d = '') => ({ d: d + F2, s: zz(s) });
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(''), page = (c, r = '', x = {}, p) => makePdf(onePage(c, r, x, p)), raw = s => bytes('%PDF-1.4\n' + s);
const u32 = v => [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255], u16 = v => [v >> 8 & 255, v & 255], FN = '/Font<</F 10 0 R>>', IM = '/XObject<</I 10 0 R>>', GO = 'q 100 0 0 100 0 0 cm /I Do Q';
// Caratteri: TrueType, CFF e Type 1 ridotti al minimo.
function ttf(glyphs) {
  const n = glyphs.length, loca = [0]; let at = 0; const g = glyphs.map(a => { const b = Buffer.from(a.length % 2 ? [...a, 0] : a); at += b.length; loca.push(at); return b; });
  const T = { cmap: Buffer.from([0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 12, 0, 0, 1, 6, 0, 0, ...Array.from({ length: 256 }, (_, i) => i === 65 ? n - 1 : 0)]), glyf: Buffer.concat(g), head: Buffer.from([0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0x5F, 0x0F, 0x3C, 0xF5, 0, 0, ...u16(1000), ...Array(30).fill(0), ...u16(1), 0, 0]), loca: Buffer.from(loca.flatMap(u32)), maxp: Buffer.from([0, 1, 0, 0, ...u16(n), ...Array(26).fill(0)]) };
  let p = 12 + 16 * 5; const h = [0, 1, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0], body = []; for (const [k, b] of Object.entries(T)) { h.push(...Buffer.from(k), ...u32(0), ...u32(p), ...u32(b.length)); const q = Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]); body.push(q); p += q.length; } return Buffer.concat([Buffer.from(h), ...body]);
}
const bigGlyph = () => { const f = []; for (let i = 0; i < 65535; i += 256) f.push(0x39, 255); return [...u16(1), 0, 0, 0, 0, 0, 0, 0, 0, ...u16(65534), 0, 0, ...f]; };
const composed = (g, n) => [0xff, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, ...Array.from({ length: n }, (_, i) => [0, i < n - 1 ? 0x22 : 2, ...u16(g), 0, 0]).flat()];
const num = v => [29, ...u32(v)], idx = l => { if (!l.length) return Buffer.from([0, 0]); const off = [1]; for (const x of l) off.push(off.at(-1) + x.length); return Buffer.concat([Buffer.from([...u16(l.length), 4, ...off.flatMap(u32)]), ...l.map(x => Buffer.from(x))]); };
function cff({ chars, gsubrs = [], strings = [], charset = null }) {
  const head = Buffer.from([1, 0, 4, 4]), name = idx([[88]]), st = idx(strings), gs = idx(gsubrs), cs = idx(chars), base = head.length + name.length + idx([[...num(0), 17, ...(charset ? [...num(0), 15] : [])]]).length + st.length + gs.length;
  return Buffer.concat([head, name, idx([[...num(base), 17, ...(charset ? [...num(base + cs.length), 15] : [])]]), st, gs, cs, Buffer.from(charset || [])]);
}
const simple = (type, file, f, t = 'A') => page(`BT /F 9 Tf (${t}) Tj ET`, FN, { 10: `<</Type/Font/Subtype/${type}/BaseFont/X/FontDescriptor<</Flags 4/${file} 11 0 R>>>>`, 11: fl(f) });
const cidCff = (b, t) => page(`BT /F 9 Tf ${t} Tj ET`, FN, { 10: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[<</Subtype/CIDFontType0/BaseFont/X/FontDescriptor<</Flags 4/FontFile3 11 0 R>>>>]>>', 11: fl(b) });
const cid = (d, c, x = {}) => page(`BT /F 9 Tf ${c} Tj ET`, FN, { 10: `<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[<</Subtype/CIDFontType2/BaseFont/X ${d}>>]>>`, ...x });
const codes = n => '<' + rep(n, i => (i + 1).toString(16).padStart(4, '0')) + '>', heavy = [...Array(2000).fill([...Array(48).fill(140), 5]).flat(), 14];
const secret = d => { let r = 55665; return Buffer.from([0, 0, 0, 0, ...Buffer.from(d, 'latin1')].map(p => { const c = (p ^ r >> 8) & 255; r = (c + r) * 52845 + 22719 & 65535; return c; })); };
const type1 = head => simple('Type1', 'FontFile', Buffer.concat([Buffer.from('%!PS\n' + head + '\neexec\n'), secret('/lenIV 4 def /CharStrings 1 dict /A 5 RD aaaaa ND end')]));
const named = n => page('BT /F 9 Tf (A) Tj ET', FN, { 10: `<</Type/Font/Subtype/Type1/BaseFont/${n}>>` }), helv = '/Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>';
// Immagini: JBIG2, JPEG, JPEG 2000.
const img = (d, s, x = {}) => page(GO, IM, { 10: { d: '/Subtype/Image' + d, s }, ...x }), seg = (n, t, refs, d) => [...u32(n), t, refs.length << 5, ...refs, 1, ...u32(d.length), ...d], reg = (w, h) => [...u32(w), ...u32(h), ...u32(0), ...u32(0), 0], jpage = seg(0, 48, [], [...u32(255), ...u32(255), ...u32(0), ...u32(0), 0, 0, 0]);
const jb = (segs, extra = 0) => img('/Width 255/Height 255/BitsPerComponent 1/ColorSpace/DeviceGray/Filter[/FlateDecode/FlateDecode/JBIG2Decode]', zz(Buffer.concat([Buffer.from(segs.flat(9)), Buffer.alloc(extra)])));
const mk = (m, d) => [255, m, ...u16(d.length + 2), ...d], dqt = mk(0xDB, [0, ...Array(64).fill(1)]), dht = (tc, th) => mk(0xC4, [tc << 4 | th, ...[1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0, 0xE0, 0xF0]), sof = (t, w, h, n) => mk(t, [8, ...u16(h), ...u16(w), n, ...Array.from({ length: n }, (_, i) => [i + 1, 0x11, 0]).flat()]), sos = (n, ss, se, a) => mk(0xDA, [n, ...Array.from({ length: n }, (_, i) => [i + 1, 0]).flat(), ss, se, a]);
const jpx = ({ w = 64, h = 64, tw = w, th = h, comps = 1, levels = 1, layers = 1, poc = [], tiles = [[0, [0]]], step = 1, rev = 1, pp = null }) => {
  const o = [255, 0x4F, ...mk(0x51, [0, 0, ...u32(w), ...u32(h), 0, 0, 0, 0, 0, 0, 0, 0, ...u32(tw), ...u32(th), 0, 0, 0, 0, 0, 0, 0, 0, ...u16(comps), ...Array(comps).fill([7, step, step]).flat()]), ...mk(0x52, [pp ? 1 : 0, 0, ...u16(layers), 0, levels, 4, 4, 0, rev, ...(pp || [])]), ...mk(0x5C, rev ? [0x40, ...Array(3 * levels + 1).fill(0x48)] : [0x41, ...u16(0x4800)]), ...poc], parts = [Buffer.from(o)];
  for (const [t, d] of tiles) parts.push(Buffer.from([255, 0x90, 0, 10, ...u16(t), ...u32(14 + d.length), 0, 1, 255, 0x93]), Buffer.from(d)); parts.push(Buffer.from([255, 0xD9])); return Buffer.concat(parts);
}, ximg = b => img('/Width 64/Height 64/Filter[/FlateDecode/FlateDecode/JPXDecode]', zz(b)), box = (t, d) => Buffer.concat([Buffer.from(u32(d.length + 8)), Buffer.from(t, 'latin1'), Buffer.from(d)]);
// Funzioni pesanti e annotazioni.
const slow = (n, d = '0 1') => fl('{' + '1.1 mul 0.9 mul '.repeat(n >> 2) + ' dup dup}', `/FunctionType 4/Domain[${d}]/Range[0 1 0 1 0 1]`), annot = (a, x = {}) => page('', '', { 3: `<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Annots ${a}>>`, ...x }), mesh = (d, t, p) => page('/S sh', '/Shading<</S 10 0 R>>', { 10: fl(d, `/ShadingType ${t}`) }, p);
const turned = '/Filter[/FlateDecode/FlateDecode/ASCIIHexDecode]';
// nome: [PDF, avviso atteso (null: nessuno in particolare), codice di errore atteso]
const CASI = {
  'contenuto: 32 milioni di stringhe in un elenco': [() => page('', '', { 4: fl('[' + '()'.repeat(32e6)) }), 'oggetto-illeggibile'],
  'contenuto: milioni di dizionari in un elenco': [() => page('', '', { 4: fl('[' + '<<>>'.repeat(8e6)) }), 'oggetto-illeggibile'],
  'stringa da 200 MB mai chiusa': [() => page('', '', { 4: fl('(' + 'a'.repeat(2e8)) })],
  'ASCIIHex da 250 MB': [() => page('', '', { 4: { d: turned, s: zz('0'.repeat(25e7)) } })],
  'ASCII85 che si gonfia': [() => page('', '', { 4: { d: '/Filter[/FlateDecode/FlateDecode/ASCII85Decode]', s: zz('z'.repeat(25e7)) } }), 'flusso-troppo-grande'],
  'predittore PNG su righe di un byte': [() => page('', '', { 4: { d: F2 + '/DecodeParms[null<</Predictor 15/Columns 1>>]', s: zz(Buffer.alloc(1e8)) } })],
  'predittore TIFF a 1 bit': [() => page('', '', { 4: { d: F2 + '/DecodeParms[null<</Predictor 2/BitsPerComponent 1/Columns 8>>]', s: zz(Buffer.alloc(1e8)) } })],
  'lo stesso flusso che si apre e si svuota, 300 volte': [() => page('', '', { 3: `<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]/Contents[${'4 0 R '.repeat(300)}]>>`, 4: { d: turned, s: zz(' '.repeat(25e7)) } })],
  'riparazione: trailer con stringhe mai chiuse': [() => raw('1 0 obj<<>>endobj ' + 'trailer<</A('.repeat(1e5)), null, 'senza-pagine'],
  'riparazione: oggetti sovrapposti che falliscono': [() => raw(rep(6e4, i => `${i + 1} 0 obj[<`) + '>' + '['.repeat(120)), null, 'senza-pagine'],
  'pagine sciolte con una catena di Parent': [() => raw(rep(2e4, i => `${i + 1} 0 obj<</Type/Page/Parent ${i} 0 R>>endobj\n`)), 'file-riparato'],
  'catena di xref a flusso che si gonfiano': [() => { const d = latin(zz(Buffer.alloc(25e7))); let s = '%PDF-1.5\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page>>endobj\n', prev = ''; for (let i = 0; i < 40; i++) { const at = s.length; s += `9 0 obj<</Type/XRef/Index[0 0]/W[1 1 1]/Root 1 0 R${prev}${F2}/Length ${d.length}>>stream\n${d}\nendstream endobj\n`; prev = '/Prev ' + at; } return bytes(s + `startxref\n${prev.slice(6)}\n%%EOF`); }, 'file-riparato'],
  '200000 pagine mancanti': [() => makePdf({ 1: '<</Type/Catalog/Pages 2 0 R>>', 2: `<</Type/Pages/Kids[${'null '.repeat(2e5)}]>>` })],
  'operatori attaccati': [() => page('', '', { 4: fl('q1'.repeat(2e6)) })],
  'TrueType: glifo composto di 2000 pezzi enormi': [() => simple('TrueType', 'FontFile2', ttf([[], bigGlyph(), composed(1, 2000)])), 'glifo-illeggibile'],
  'CFF: 2000 glifi da 96000 linee': [() => cidCff(cff({ chars: [[14], ...Array(2000).fill([32, 29])], gsubrs: [heavy] }), codes(2000))],
  'CFF: 20000 glifi con un nome da 1 MB': [() => simple('Type1', 'FontFile3', cff({ chars: Array(2e4).fill([14]), strings: [Buffer.alloc(1e6, 65)], charset: [0, ...Array(2e4 - 1).fill(u16(391)).flat()] }))],
  'CFF: contorno interrotto': [() => cidCff(cff({ chars: [[14], [239, 239, 21, 239, 139, 5, 255]] }), '<0001>'), 'glifo-illeggibile'],
  'Type 1: FontMatrix mai chiusa': [() => type1('/FontMatrix['.repeat(1e5))],
  'nome di carattere ripetitivo': [() => named('bold'.repeat(1e5) + 'x')], 'nome di carattere a trattini': [() => named('a' + '-'.repeat(4e5) + '#0Ab')],
  'W2 con 5000 intervalli interi': [() => cid(`/W2[${'0 65535 0 0 0 '.repeat(5000)}]`, '<0001>')],
  'W con 100000 intervalli': [() => cid('/W 11 0 R', codes(3e4), { 11: `[${'0 0 1 '.repeat(1e5)}]` })],
  'CMap con 1000 intervalli di codici': [() => page(`BT /F 9 Tf (${'a'.repeat(1e6)}) Tj ET`, FN, { 10: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding 11 0 R/DescendantFonts[<</Subtype/CIDFontType2/BaseFont/X>>]>>', 11: { s: '10 begincodespacerange ' + '<00000000><00000001>'.repeat(999) + ' endcodespacerange' } })],
  'scritta da 20 MB': [() => page('', helv, { 4: fl('BT /F 9 Tf (' + 'a'.repeat(2e7) + ') Tj ET') }), 'pagina-troppo-complessa'],
  'JBIG2: tabella di Huffman senza fine': [() => jb([jpage, ...u32(1), 53, 0, 1, ...u32(0x7ffffff0), 0, ...u32(0x80000000), ...u32(0x7fffffff)], 1e8), 'immagine-incompleta'],
  'JBIG2: mezzitoni larghi 0': [() => jb([jpage, seg(1, 16, [], [0, 8, 8, ...u32(255), ...Array(64).fill(0)]), seg(2, 23, [1], [...reg(255, 255), 0, ...u32(0), ...u32(0xfffffff0), ...u32(0), ...u32(0), 0, 0, 0, 0, 0, 0, 0, 0])]), 'immagine-incompleta'],
  'JBIG2: regione larga 0': [() => jb([jpage, seg(1, 38, [], [...reg(0, 0xfffffff0), 0, 3, 255, 253, 255, 2, 254, 254, 254, 0, 0, 255, 0xac])]), 'immagine-incompleta'],
  'JBIG2: motivi da 99 milioni di punti': [() => jb([jpage, seg(1, 16, [], [0, 200, 200, ...u32(2400), ...Array(64).fill(0)])])],
  'CCITT: una colonna e 100 milioni di righe': [() => img('/Width 1/Height 100000000/BitsPerComponent 1/ColorSpace/DeviceGray/Filter[/FlateDecode/FlateDecode/CCITTFaxDecode]/DecodeParms[null null<</K -1/Columns 1>>]', zz(Buffer.alloc(13e6, 255))), 'immagine-troppo-grande'],
  'JPEG progressivo con 300 passate': [() => { const s = [...sos(1, 1, 63, 0x10), ...Array(40).fill([0x7f, 255, 0]).flat()]; return img('/Width 100/Height 100/BitsPerComponent 8/ColorSpace/DeviceCMYK/Filter[/FlateDecode/FlateDecode/DCTDecode]', zz(Buffer.from([255, 0xD8, ...dqt, ...dht(0, 0), ...mk(0xC4, [0x10, 1, ...Array(15).fill(0), 0xE0]), ...sof(0xC2, 2000, 2000, 4), ...sos(4, 0, 0, 0), ...Array(80).fill(0x55), ...Array(300).fill(s).flat(), 255, 0xD9]))); }, 'immagine-incompleta'],
  'JPEG 2000: 65535 quadri vuoti': [() => ximg(jpx({ w: 9999, h: 9999, tw: 39, th: 39, comps: 64, levels: 32, step: 255, tiles: Array.from({ length: 65535 }, (_, i) => [i, [0]]) }))],
  'JPEG 2000: 64 componenti grandi': [() => ximg(jpx({ w: 9999, h: 9999, comps: 64, levels: 0, tiles: [[0, Array(64).fill(0)]] })), 'immagine-troppo-grande'],
  'JPEG 2000: un quadro grande': [() => ximg(jpx({ w: 5000, h: 5000, levels: 1, rev: 0 }))],
  'JPEG 2000: due milioni di precinti': [() => ximg(jpx({ w: 1380, h: 1380, levels: 0, pp: [0] }))],
  'JPEG 2000: ordini ripetuti': [() => { const s = [255, 0x5F, ...u16(2 + 7 * 1000), ...Array(1000).fill([0, 0, ...u16(400), 33, 255, 0]).flat()]; return ximg(jpx({ w: 256, h: 256, levels: 0, layers: 400, pp: [0x22], poc: [...s, ...s, ...s], tiles: [[0, Array(4096 * 400 + 10).fill(0)]] })); }],
  'JPEG 2000: tavolozza con 2000 canali': [() => ximg(Buffer.concat([box('jp2h', Buffer.concat([box('pclr', [0, 2, 1, 7, 0, 255]), box('cmap', Array(2000).fill([0, 0, 1, 0]).flat())])), box('jp2c', jpx({ w: 4000, h: 4000, levels: 0 }))]))],
  'immagine larghissima con maschera altissima': [() => img('/Width 1000000/Height 16/BitsPerComponent 8/ColorSpace/DeviceGray/SMask 11 0 R' + F2, zz(Buffer.alloc(16e6)), { 11: { d: '/Subtype/Image/Width 16/Height 1000000/BitsPerComponent 8/ColorSpace/DeviceGray' + F2, s: zz(Buffer.alloc(16e6)) } })],
  'sfumatura con una funzione lenta': [() => page('/S sh', '/Shading<</S<</ShadingType 1/ColorSpace/DeviceRGB/Domain[0 4000 0 4000]/Function 10 0 R>>>>', { 10: slow(19000, '0 4000 0 4000') }, '/MediaBox[0 0 4000 4000]')],
  'quattro inchiostri con una funzione lenta': [() => page(GO, '/XObject<</I 11 0 R>>', { 10: slow(19000, '0 1 0 1 0 1 0 1'), 11: { d: '/Subtype/Image/Width 200/Height 200/BitsPerComponent 8/ColorSpace[/DeviceN[/A/B/C/D]/DeviceRGB 10 0 R]', s: Buffer.alloc(160000, 7) } })],
  'curva di trasferimento lenta, 2000 volte': [() => page('/G gs '.repeat(2000), '/ExtGState<</G<</TR 10 0 R>>>>', { 10: slow(19000) })],
  '100 maschere grandi una dentro l’altra': [() => page(rep(100, i => `q 1 0 0 1 .${String(i + 1).padStart(3, '0')} 0 cm /G gs `), '/ExtGState<</G<</SMask<</S/Alpha/G 10 0 R>>>>>>', { 10: { d: '/Subtype/Form/BBox[0 0 9 9]', s: ' ' } }, '/MediaBox[0 0 4000 4000]'), 'maschera-saltata'],
  'maglia con una riga infinita': [() => mesh(Buffer.alloc(2e8, 85), '5/ColorSpace/DeviceGray/BitsPerCoordinate 2/BitsPerComponent 2/VerticesPerRow 2000000000/Decode[0 200 0 200 0 1]'), 'sfumatura-saltata'],
  'sottolineature ondulate lunghissime': [() => annot(`[<</Subtype/Squiggly/Rect[0 0 200 200]/C[1 0 0]/QuadPoints[${'0 1 9999 1 0 0 9999 0 '.repeat(1e4)}]>>]`)],
  'tratto a penna ripetuto 5000 volte': [() => annot(`[<</Subtype/Ink/Rect[0 0 200 200]/InkList[${'10 0 R '.repeat(5000)}]>>]`, { 10: `[${'1 2 '.repeat(1e5)}]` })],
  '300 campi con testi enormi': [() => annot(`[${'10 0 R '.repeat(300)}]`, { 10: `<</Subtype/Widget/FT/Tx/Ff 4096/Rect[0 0 200 200]/DA(/F 0 Tf)/V(${'a '.repeat(32000)})>>` })],
  'un milione di annotazioni': [() => annot(`[${'10 0 R '.repeat(1e6)}]`, { 10: '<</Subtype/Zzz>>' })],
  'estremità di linea con un nome di Object': [() => annot('[<</Subtype/Line/Rect[0 0 200 200]/L[0 0 99 99]/LE[/constructor/None]>>]')],
  'funzione con un milione di uscite': [() => page('/S sh', '/Shading<</S<</ShadingType 2/ColorSpace/DeviceGray/Coords[0 0 200 0]/Function 10 0 R>>>>', { 10: `<</FunctionType 2/N 1/Domain[0 1]/Range[${'0 1 '.repeat(5e5)}]>>` })],
};
// Difetti di immagini, maschere, sfumature e sagome: la lettura del testo non li incontra nemmeno.
const SOLO_DISEGNO = /^testo: (TrueType: glifo composto|JBIG2|CCITT|JPEG|100 maschere|maglia)/, mine = process.env.PDF_CASO;
if (mine) {
  const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']), grad = { addColorStop() {} }, nil = () => {}; let side = 0;
  class Path { moveTo() {} lineTo() {} bezierCurveTo() {} rect() {} closePath() {} addPath() {} }
  // Una tela finta: conta solo, così si misura il motore e non chi disegna.
  const makeCanvas = (w, h) => { side = Math.max(side, w, h); const c = { width: w, height: h }, x = { canvas: c, measureText: t => ({ width: 50 * t.length }), createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({}), createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), getImageData: (a, b, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) }; for (const k of 'save restore setTransform setLineDash clip fill stroke fillRect clearRect fillText strokeText drawImage putImageData'.split(' ')) x[k] = nil; c.getContext = () => x; return c; };
  const cpu = () => process.cpuUsage().user / 1000, b = CASI[mine][0](); let block = 0, last = cpu(), on = true, code = '', warnings = []; const tick = () => { const t = cpu(); block = Math.max(block, t - last); last = t; if (on) setImmediate(tick); }; setImmediate(tick); const from = cpu();
  try { const d = await M.pdfOpen(b); for (const p of d.pages.slice(0, 3)) if (process.env.PDF_TESTO) await M.pdfPageText(d, p); else { const v = M.pdfViewport(p, 1); await M.pdfRender(d, p, makeCanvas(Math.ceil(v.w), Math.ceil(v.h)).getContext('2d'), { makePath: () => new Path(), makeCanvas }); } warnings = d.warnings.map(w => w.code); } catch (e) { code = e.code || String(e); }
  await new Promise(r => setImmediate(r)); on = false;
  console.log(JSON.stringify({ code, warnings: [...new Set(warnings)], cpu: Math.round(cpu() - from), block: Math.round(block), side, rss: Math.round(process.resourceUsage().maxRSS / 1024) })); process.exit(0);
} else {
  const names = Object.keys(CASI).flatMap(n => [n, 'testo: ' + n]).filter(n => !process.argv[2] || n.includes(process.argv[2])), queue = [...names], done = {}, one = n => new Promise(yes => { const k = spawn(process.execPath, ['--max-old-space-size=3000', fileURLToPath(import.meta.url)], { env: { ...process.env, PDF_CASO: n.replace(/^testo: /, ''), ...(n.startsWith('testo: ') ? { PDF_TESTO: '1' } : {}) }, stdio: ['ignore', 'pipe', 'ignore'] }); let out = ''; const timer = setTimeout(() => k.kill('SIGKILL'), 60000); k.stdout.on('data', d => { out += d; }); k.on('close', () => { clearTimeout(timer); yes(out ? JSON.parse(out) : null); }); });
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, os.cpus().length >> 1)) }, async () => { for (let n; (n = queue.shift());) done[n] = await one(n); }));
  for (const n of names) test(n, () => { const text = n.startsWith('testo: '), r = done[n], [, warn, code] = CASI[n.replace(/^testo: /, '')]; if (process.env.TEMPI) console.log(n, JSON.stringify(r)); ok(r, 'bloccato o chiuso'); eq(r.code, code || ''); ok(r.cpu < CPU, `CPU ${r.cpu} ms`); ok(r.block < BLOCCO, `bloccato per ${r.block} ms`); ok(r.rss < MEMORIA, `memoria ${r.rss} MB`); ok(r.side <= 16384, `foglio di lato ${r.side}`); if (warn && (!text || !SOLO_DISEGNO.test(n))) ok(r.warnings.includes(warn), `avvisi: ${r.warnings}`); });
  await run('Sicurezza');
}
