// File costruiti per bloccare il programma: ognuno deve finire in fretta, con un avviso o un errore chiaro: node ufficio/prove/pdf-ostili.mjs
// Ogni caso gira in un processo a parte con tempo e memoria limitati: un ciclo infinito fermerebbe anche la prova.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { load, makePdf, onePage, bytes, test, eq, ok, run } from './pdf-base.mjs';
import { makeCanvas, makePath } from './contesto-finto.mjs';

const SEC = 3, u32 = v => [v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255], z = s => zlib.deflateSync(Buffer.from(s, 'latin1')), page = (c, r = '', x = {}) => makePdf(onePage(c, r, x));
const jb = segs => ({ d: '/Subtype/Image/Width 255/Height 255/BitsPerComponent 1/ColorSpace/DeviceGray/Filter/JBIG2Decode', s: Uint8Array.from(segs.flat(9)) }), seg = (n, t, refs, d) => [...u32(n), t, refs.length << 5, ...refs, 1, ...u32(d.length), ...d], IMG = '/XObject<</I 10 0 R>>';
const jpage = seg(0, 48, [], [...u32(255), ...u32(255), ...u32(0), ...u32(0), 0, 0, 0]), region = [...u32(255), ...u32(255), ...u32(0), ...u32(0), 0];
const fn3 = n => { const o = {}; for (let i = 0; i < n; i++) o[10 + i] = `<</FunctionType 3/Domain[0 1]/Bounds[.2 .4 .6]/Encode[0 1 0 1 0 1 0 1]/Functions[${`${11 + i} 0 R `.repeat(4)}]>>`; o[10 + n] = '<</FunctionType 2/Domain[0 1]/N 1>>'; return o; };
const SHADE = '/Shading<</S<</ShadingType 2/ColorSpace/DeviceGray/Coords[0 0 200 0]/Function 10 0 R>>>>';
const CASI = {
  'JBIG2: griglia di mezzitoni smisurata': [() => page('/I Do', IMG, { 10: jb([jpage, seg(1, 16, [], [1, 255, 255, ...u32(0), ...Array(33).fill(255)]), seg(2, 23, [1], [...region, 0, ...u32(5000), ...u32(5000), ...u32(0), ...u32(0), 0, 0, 0, 0])]) }), 'immagine-incompleta'],
  'JBIG2: molte regioni grandi con pochi dati': [() => page('/I Do', IMG, { 10: jb([jpage, ...Array.from({ length: 60 }, (_, i) => seg(i + 1, 38, [], [...u32(9999), ...u32(9999), ...u32(0), ...u32(0), 0, 0, 3, 255, 253, 255, 2, 254, 254, 254, 0, 0]))]) }), 'immagine-incompleta'],
  'JBIG2: motivi senza misure': [() => page('/I Do', IMG, { 10: jb([jpage, seg(1, 16, [], [1, 0, 0, ...u32(0x7fffffff), 0])]) }), 'immagine-incompleta'],
  'xref con /W frazionario': [() => { const h = '%PDF-1.5\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page>>endobj\n'; return bytes(`${h}9 0 obj<</Type/XRef/Size 9/W[1 1.5 1]/Root 1 0 R/Length 20>>stream\n${'a'.repeat(20)}\nendstream endobj\nstartxref\n${h.length}\n%%EOF`); }, 'file-riparato'],
  'xref con decine di milioni di voci': [() => { const d = zlib.deflateSync(Buffer.alloc(9e7)).toString('latin1'), h = '%PDF-1.5\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page>>endobj\n'; return bytes(`${h}9 0 obj<</Type/XRef/Size 30000000/W[1 1 1]/Root 1 0 R/Filter/FlateDecode/Length ${d.length}>>stream\n${d}\nendstream endobj\nstartxref\n${h.length}\n%%EOF`); }, 'file-riparato'],
  'posizione negativa in un flusso di oggetti': [() => page('/F gs 0 0 1 1 re f'), null, 'negativa'],
  'stesso oggetto ripetuto in un flusso di oggetti': [() => page(''), null, 'ripetuto'],
  'predittore TIFF con Columns enorme': [() => page('', '', { 4: { d: '/Filter/FlateDecode/DecodeParms<</Predictor 2/BitsPerComponent 4/Columns 1000000000000>>', s: z('0 0 1 1 re f') } }), null],
  'predittore PNG con Columns enorme': [() => page('', '', { 4: { d: '/Filter/FlateDecode/DecodeParms<</Predictor 12/Columns 1000000000000>>', s: z('\x000 0 1 1 re f') } }), null],
  'Type 1 a blocchi con lunghezza negativa': [() => page('BT /F 9 Tf (A) Tj ET', '/Font<</F<</Type/Font/Subtype/Type1/BaseFont/X/FontDescriptor<</Flags 32/FontFile 10 0 R>>>>>>', { 10: { s: Uint8Array.from([128, 1, 250, 255, 255, 255, 0, 0]) } }), 'font-illeggibile'],
  'CMap con intervallo vuoto': [() => page('BT /F 9 Tf <0041> Tj ET', '/Font<</F<</Subtype/Type0/BaseFont/X/Encoding 10 0 R/DescendantFonts[<</Subtype/CIDFontType2/BaseFont/X>>]>>>>', { 10: { s: '1 begincodespacerange <> <> endcodespacerange' } }), 'testo-non-leggibile'],
  'funzione che contiene sé stessa': [() => page('/S sh', SHADE, { 10: '<</FunctionType 3/Domain[0 1]/Bounds[]/Encode[0 1]/Functions[10 0 R]>>' }), 'funzione-sconosciuta'],
  'funzioni a ventaglio': [() => page('/S sh', SHADE, fn3(40)), 'funzione-sconosciuta'],
  'elenchi di funzioni a ventaglio': [() => page('/S sh', SHADE, { ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [10 + i, `[${`${11 + i} 0 R `.repeat(5)}]`])), 24: '<</FunctionType 2/Domain[0 1]/N 1>>' }), 'funzione-sconosciuta'],
  'funzione a campioni con 30 ingressi': [() => page(`/C cs ${'0 '.repeat(30)}scn 0 0 9 9 re f`, '/ColorSpace<</C[/DeviceN[' + '/A'.repeat(30) + ']/DeviceGray 10 0 R]>>', { 10: { d: `/FunctionType 0/Domain[${'0 1 '.repeat(30)}]/Range[0 1]/Size[${'2 '.repeat(30)}]/BitsPerSample 8`, s: 'aaaa' } }), 'funzione-sconosciuta'],
  'spazio colore che contiene sé stesso': [() => page('/C cs 1 sc 0 0 9 9 re f', '/ColorSpace<</C 10 0 R>>', { 10: '[/Indexed 10 0 R 1 <000000ffffff>]' }), 'colore-sconosciuto'],
  'immagine in linea piena di EI': [() => page('', '', { 4: { d: '/Filter/FlateDecode', s: z('BI /W 1/H 1/BPC 8/CS/G/F/AHx ID ' + 'EI('.repeat(3e5) + ')'.repeat(3e5) + ' zz') } }), null],
  'riparazione con 60000 flussi senza fine': [() => bytes('%PDF-1.4\n' + Array.from({ length: 6e4 }, (_, i) => `${i + 1} 0 obj<<>>stream\n`).join('')), null, 'errore'],
  'riparazione con 60000 stringhe mai chiuse': [() => bytes('%PDF-1.4\n' + Array.from({ length: 6e4 }, (_, i) => `${i + 1} 0 obj(`).join('')), null, 'errore'],
  'nome di glifo lunghissimo': [() => page('BT /F 9 Tf (A) Tj ET', '/Font<</F<</Subtype/Type1/BaseFont/Garamond/Encoding<</Differences[65/' + 'small'.repeat(2e5) + ']>>>>>>'), null],
  'StmF con un nome di Object': [() => page(''), null, 'cifra'],
};
const workerData = process.env.PDF_CASO;
if (workerData) {
  const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']), [make, , how] = CASI[workerData], t = () => process.cpuUsage().user / 1000; let b = make(); // tempo di CPU: non dipende da quanto è occupato il computer
  const from = t(); let code = '', warnings = [];
  try {
    if (how === 'negativa' || how === 'ripetuto') {
      const d = await M.pdfOpen(page('')), s = how === 'negativa' ? '10 -1000000000000000 5' : Array.from({ length: 3e4 }, (_, i) => `${i + 10} 0 `).join('') + '[' + '1 '.repeat(3e4) + ']', first = how === 'negativa' ? 22 : s.indexOf('[');
      d.xref.set(70, { pos: 0 }); d.parseAt = () => ({ num: 70, gen: 0, value: new M.PdfStream(new M.PdfDict(new Map([['N', how === 'negativa' ? 1 : 3e4], ['First', first]])), bytes(s), 70, 0) }); await d.pack(70); warnings = d.warnings.map(w => w.code);
    } else {
      if (how === 'cifra') b = bytes(Buffer.from(b).toString('latin1').replace('/Root 1 0 R', '/Root 1 0 R/Encrypt<</Filter/Standard/V 4/R 4/P -4/O(a)/U(a)/CF<<>>/StmF/constructor/StrF/toString>>'));
      const d = await M.pdfOpen(b); for (const p of d.pages) { const c = makeCanvas(200, 200).ctx; await M.pdfRender(d, p, c, { makePath, makeCanvas }); } warnings = d.warnings.map(w => w.code);
    }
  } catch (e) { code = e.code || String(e); }
  console.log(JSON.stringify({ code, warnings, ms: Math.round(t() - from) }));
} else {
  for (const [name, [, want, how]] of Object.entries(CASI)) test(name, async () => {
    const r = await new Promise((yes, no) => { const k = spawn(process.execPath, ['--max-old-space-size=1500', fileURLToPath(import.meta.url)], { env: { ...process.env, PDF_CASO: name }, stdio: ['ignore', 'pipe', 'ignore'] }); let out = ''; const timer = setTimeout(() => { k.kill('SIGKILL'); no(Error('bloccato')); }, 15000); k.stdout.on('data', d => { out += d; }); k.on('close', () => { clearTimeout(timer); try { yes(JSON.parse(out)); } catch { no(Error('memoria finita')); } }); });
    if (process.env.TEMPI) console.log(`${r.ms} ms  ${name}  ${r.code} ${[...new Set(r.warnings)]}`); ok(r.ms < SEC * 1000, `troppo lento: ${r.ms} ms`); if (how === 'errore') ok(/^(senza-pagine|non-pdf)$/.test(r.code), 'codice ' + r.code); else if (how === 'cifra') ok(/^(password|cifratura-non-disponibile)$/.test(r.code), 'codice ' + r.code); else eq(r.code, ''); if (want) ok(r.warnings.includes(want), `manca ${want}: ${r.warnings}`);
  });
  await run('Ostili');
}
