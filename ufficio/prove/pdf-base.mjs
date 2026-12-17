// Attrezzi comuni alle prove del motore PDF: caricano i sorgenti, costruiscono PDF in memoria e confrontano i risultati.
// Non entrano nella build.
import fs from 'node:fs';

// Unisce i sorgenti indicati, come fa la build, e restituisce tutti i loro nomi di primo livello.
export function load(names) {
  const src = names.map(n => fs.readFileSync(new URL('../src/' + n, import.meta.url), 'utf8')).join('\n');
  const ids = [...src.matchAll(/^(?:async\s+)?function\*?\s+([\w$]+)|^(?:const|let|class)\s+([\w$]+)/gm)].map(m => m[1] || m[2]);
  return new Function(src + `\nreturn {${[...new Set(ids)].join(',')}};`)();
}

export const bytes = s => typeof s === 'string' ? Uint8Array.from(Buffer.from(s, 'latin1')) : Uint8Array.from(s);
export const latin = b => Buffer.from(b).toString('latin1');

const queue = [];
export const test = (name, fn) => queue.push([name, fn]);
const show = v => JSON.stringify(v, (k, x) => x instanceof Uint8Array ? [...x] : x instanceof Map ? [...x] : typeof x === 'number' && !Number.isFinite(x) ? String(x) : x)?.slice(0, 600);
const round = v => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, round) : v;
export function eq(got, want) { if (show(round(got)) !== show(round(want))) throw Error(`atteso ${show(want)}, ottenuto ${show(got)}`); }
export function ok(v, note = 'condizione falsa') { if (!v) throw Error(note); }
export function throws(fn, re) { try { fn(); } catch (e) { if (!re.test(e.message)) throw Error('errore diverso: ' + e.message); return; } throw Error('nessun errore'); }
export async function rejects(p, code) { try { await p; } catch (e) { if (e.code !== code) throw Error(`errore diverso: ${e.code} ${e.message}`); return; } throw Error('nessun errore'); }

// Esegue le prove raccolte; una prova fallita dà codice di uscita 1.
export async function run(title) {
  // SOLO=parte-del-nome esegue solo le prove che lo contengono.
  let fail = 0; const list = process.env.SOLO ? queue.filter(([name]) => name.includes(process.env.SOLO)) : queue;
  for (const [name, fn] of list) {
    let timer;
    try { await Promise.race([(async () => fn())(), new Promise((_, no) => { timer = setTimeout(() => no(Error('tempo scaduto')), 20000); })]); }
    catch (e) { fail++; console.log(`NO  ${name}: ${e.message}${process.env.TRACCIA ? '\n' + e.stack : ''}`); }
    clearTimeout(timer);
  }
  console.log(`${title}: ${list.length - fail} prove riuscite su ${list.length}`);
  process.exit(fail ? 1 : 0);
}

// Un PDF dagli oggetti indicati: {numero: 'testo'} oppure {numero: {d: 'voci del dizionario', s: dati}}.
// opt: trailer (voci del trailer), head (intestazione), prev (byte di un PDF da aggiornare).
export function makePdf(objs, { trailer = '/Root 1 0 R', head = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', prev = null } = {}) {
  const parts = [prev ? Buffer.from(prev) : Buffer.from(head, 'latin1')], at = {};
  let pos = parts[0].length;
  const add = b => { b = Buffer.isBuffer(b) || b instanceof Uint8Array ? Buffer.from(b) : Buffer.from(b, 'latin1'); parts.push(b); pos += b.length; };
  if (prev) add('\n');
  for (const [n, o] of Object.entries(objs)) {
    at[n] = pos; add(`${n} 0 obj\n`);
    if (typeof o === 'string') add(o);
    else { const s = typeof o.s === 'string' ? Buffer.from(o.s, 'latin1') : Buffer.from(o.s); add(`<<${o.d || ''}/Length ${s.length}>>\nstream\n`); add(s); add('\nendstream'); }
    add('\nendobj\n');
  }
  const start = pos, nums = Object.keys(at).map(Number).sort((a, b) => a - b), size = nums.at(-1) + 1;
  let x = 'xref\n' + (prev ? '' : '0 1\n0000000000 65535 f \n');
  for (const n of nums) x += `${n} 1\n${String(at[n]).padStart(10, '0')} 00000 n \n`;
  const last = prev ? /startxref\s+(\d+)\s+%%EOF\s*$/.exec(latin(prev))[1] : null;
  add(`${x}trailer\n<</Size ${size}${trailer}${last ? '/Prev ' + last : ''}>>\nstartxref\n${start}\n%%EOF\n`);
  return Uint8Array.from(Buffer.concat(parts));
}

// Le voci comuni di un PDF con una pagina sola: il contenuto e le risorse indicate.
export const onePage = (content, res = '', extra = {}, page = '/MediaBox[0 0 200 200]') => ({
  1: '<</Type/Catalog/Pages 2 0 R>>', 2: '<</Type/Pages/Kids[3 0 R]/Count 1>>',
  3: `<</Type/Page/Parent 2 0 R${page}/Contents 4 0 R/Resources<<${res}>>>>`, 4: { s: content }, ...extra });

// Lo stesso con la xref a flusso e, in pack, gli oggetti da mettere in un flusso di oggetti compressi (numero 50).
export function makePdfX(objs, pack, { trailer = '/Root 1 0 R', deflate, cipher = x => x } = {}) {
  const inner = Object.entries(pack), heads = []; let body = '';
  for (const [n, o] of inner) { heads.push(n, body.length); body += o + ' '; }
  const head = heads.join(' ') + ' ', all = { ...objs, 50: { d: `/Type/ObjStm/N ${inner.length}/First ${head.length}/Filter/FlateDecode`, s: cipher(deflate(Buffer.from(head + body, 'latin1')), 50) } };
  const base = Buffer.from(makePdf(all)), text = latin(base), cut = text.lastIndexOf('xref\n', text.lastIndexOf('trailer')), file = base.subarray(0, cut), rows = [], size = 52;
  for (let n = 0; n < size; n++) {
    const k = inner.findIndex(([m]) => +m === n), m = new RegExp(`(?:^|\\n)${n} 0 obj\\n`).exec(text);
    rows.push(...(k >= 0 ? [2, 0, 0, 50, k] : n === 51 ? [1, cut >> 16, cut >> 8 & 255, cut & 255, 0] : m ? (p => [1, p >> 16, p >> 8 & 255, p & 255, 0])(m.index + (m[0][0] === '\n' ? 1 : 0)) : [0, 0, 0, 0, 0]));
  }
  const data = deflate(Buffer.from(rows));
  return bytes(latin(file) + `51 0 obj\n<</Type/XRef/W[1 3 1]/Size ${size}${trailer}/Filter/FlateDecode/Length ${data.length}>>\nstream\n${latin(data)}\nendstream\nendobj\nstartxref\n${cut}\n%%EOF\n`);
}
