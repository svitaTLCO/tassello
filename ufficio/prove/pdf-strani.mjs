// Apre i PDF strani o rovinati di pdf-strani/genera.mjs e confronta pagine, misure, testo, colori e avvisi: node ufficio/prove/pdf-strani.mjs
// NOME=parte-del-nome esegue solo i casi che lo contengono.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { load, test, eq, ok, run } from './pdf-base.mjs';
import { makeCanvas, makePath, rgb } from './contesto-finto.mjs';
const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-strani-')); process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
execFileSync(process.execPath, [fileURLToPath(new URL('pdf-strani/genera.mjs', import.meta.url)), dir]);
const { tolleranza, casi } = JSON.parse(fs.readFileSync(path.join(dir, 'elenco.json'), 'utf8'));
// Questi avvisi dicono che il file è stato riparato senza perdere niente: non contano come perdita.
const NOTE = /^(file-riparato|font-sostituito|annotazioni|profilo-illeggibile)$/;
// Qui il motore avvisa e lo studio no: una lettera senza testo noto e un pezzo di pagina mancante si dicono sempre.
// Per ogni caso conta l'avviso giusto, non uno qualsiasi.
const DICE = { 'q-mezzo-milione.pdf': 'annidamento',
  'xref-flusso-rovinato.pdf': 'file-riparato',
  'xref-flusso-w-assurdo.pdf': 'file-riparato',
  'oggetti-mancanti.pdf': 'risorsa-mancante',
  'troncato-senza-trailer.pdf': 'file-riparato',
  'pagine-circolari.pdf': 'pagine-circolari',
  'pagina-mancante.pdf': 'file-riparato,pagina-mancante',
  'flate-troncato.pdf': 'flusso-troncato',
  'predittore-righe-mancanti.pdf': 'immagine-incompleta',
  'ccitt-troncato.pdf': 'immagine-incompleta',
  'jpeg-troncato.pdf': 'immagine-incompleta',
  'immagine-dati-corti.pdf': 'immagine-incompleta',
  'tt-tabelle-mancanti.pdf': 'font-incompleto',
  'tt-composto-circolare.pdf': 'glifo-illeggibile',
  'font-file-vuoto.pdf': 'font-illeggibile',
  'cid-senza-tounicode.pdf': 'testo-non-leggibile',
  'type3-ricorsivo.pdf': 'annidamento',
  'operatore-sconosciuto.pdf': 'operatore-sconosciuto',
  'argomenti-mancanti.pdf': 'argomenti-mancanti',
  'form-ricorsivo.pdf': 'annidamento',
  'spazio-colore-ignoto.pdf': 'colore-sconosciuto',
  'sfumatura-senza-funzione.pdf': 'sfumatura-saltata',
  'font-mai-impostato.pdf': 'testo-senza-font',
  'bomba-flate.pdf': 'flusso-troppo-grande',
  'immagine-smisurata.pdf': 'immagine-troppo-grande',
  'pagina-smisurata.pdf': 'pagina-ridotta',
  'array-annidati.pdf': 'oggetto-illeggibile,operatore-sconosciuto',
  'cid-mappa-corta.pdf': 'testo-non-leggibile',
  'contenuti-spezzati.pdf': 'contenuto-mancante',
};
for (const k of casi) {
  if (process.env.NOME && !k.file.includes(process.env.NOME)) continue;
  test(`${k.file}: ${k.difetto}`, async () => {
    const want = k.atteso, b = new Uint8Array(fs.readFileSync(path.join(dir, k.file))); let doc;
    try { doc = await M.pdfOpen(b); } catch (e) { if (want.esito !== 'password') throw e; eq(e.code, 'password'); doc = await M.pdfOpen(b, { password: want.password }); }
    eq(['pagine', doc.pages.length], ['pagine', want.pagine]); if (want.dimensioni) eq([doc.pages[0].box[2] - doc.pages[0].box[0], doc.pages[0].box[3] - doc.pages[0].box[1]], want.dimensioni);
    const seen = new Map(), draw = async n => { const pg = doc.pages[n - 1], v = M.pdfViewport(pg, 1), c = makeCanvas(Math.ceil(v.w), Math.ceil(v.h)).ctx; c.r = await M.pdfRender(doc, pg, c, { makePath, makeCanvas }); c.h = v.h; return c; };
    // I JPEG li apre il browser: qui si controlla solo che ci arrivino. I colori si guardano nella pagina di prova.
    const jpeg = /^jpeg/.test(k.file); globalThis.createImageBitmap = async () => ({ width: 2, height: 2, at: () => [1, 2, 3, 1], close() {} });
    const read = async n => { const strip = l => l.map(({ steps, mcid, form, lang, bold, ...t }) => t), a = (await M.pdfPageText(doc, n - 1)).texts, b = seen.get(n).r.texts; eq(strip(a), strip(b)); for (const t of a) if (t.steps) { eq(t.steps.length, 2 * t.text.length); const e = Math.max(...t.steps); ok(Math.abs(e - t.width) < .1, `larghezza ${t.width}, ultima lettera ${e}`); } };
    for (const n of new Set([1, ...(want.pixel || []).map(p => p.pagina)])) seen.set(n, await draw(n));
    for (const n of seen.keys()) await read(n);
    if (!jpeg && k.tappa === 1) for (const p of want.pixel || []) { const c = seen.get(p.pagina), got = rgb(c.pixel(p.x, c.h - p.y)); ok(got.every((v, i) => Math.abs(v - p.colore[i]) <= Math.max(tolleranza, 3)), `punto ${p.x},${p.y} di pagina ${p.pagina}: atteso ${p.colore}, ottenuto ${got} [${doc.warnings.map(w => w.code)}]`); }
    if (want.testo) eq(seen.get(1).r.texts.map(t => t.text).join(''), want.testo);
    const all = doc.warnings.map(w => w.code), lost = all.filter(c => !NOTE.test(c)); if (DICE[k.file]) eq([...new Set(all)], DICE[k.file].split(',')); else if (k.tappa === 1) eq([want.avviso, lost], [false, []]);
  });
}
await run('Strani');
