// Piccoli caratteri costruiti per le prove del motore PDF: TrueType, CFF e Type 1 con pochi glifi squadrati.
const u16 = n => [n >> 8 & 255, n & 255], u32 = n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255];
const str = s => [...Buffer.from(s, 'latin1')];
export const box = (a, b = a) => [[[0, 0, 1], [a, 0, 1], [a, b, 1], [0, b, 1]]];

// glyphs: null (vuoto), {c: contorni} con i punti [x, y, sulla curva], oppure {comp: [[gid, dx, dy, scala]]}.
// cmap: [[piattaforma, codifica, formato, {codice: gid}]]. omit: tabelle da togliere. post: nomi dei glifi.
export function makeTtf({ glyphs, adv = glyphs.map((_, i) => 500 + i), cmap = null, upm = 1000, omit = [], post = null, sfnt = [0, 1, 0, 0], glyfLast = false }) {
  const glyf = [], loca = [0];
  for (const g of glyphs) {
    if (g?.c) {
      const pts = g.c.flat(), ends = []; let n = 0; for (const c of g.c) ends.push(...u16((n += c.length) - 1));
      glyf.push(...u16(g.c.length), ...Array(8).fill(0), ...ends, 0, 0, ...pts.map(p => p[2] ? 1 : 0));
      for (const k of [0, 1]) { let last = 0; for (const p of pts) { glyf.push(...u16(p[k] - last & 65535)); last = p[k]; } }
    } else if (g?.comp) {
      glyf.push(255, 255, ...Array(8).fill(0));
      g.comp.forEach(([id, dx, dy, sc], i) => glyf.push(...u16(3 | (sc ? 8 : 0) | (i < g.comp.length - 1 ? 32 : 0)), ...u16(id), ...u16(dx & 65535), ...u16(dy & 65535), ...(sc ? u16(Math.round(sc * 16384)) : [])));
    }
    while (glyf.length % 4) glyf.push(0); loca.push(glyf.length);
  }
  const head = Array(54).fill(0); head.splice(18, 2, ...u16(upm)); head.splice(50, 2, 0, 1);
  const hhea = Array(36).fill(0); hhea.splice(34, 2, ...u16(adv.length));
  const T = { glyf, head, hhea, hmtx: adv.flatMap(a => [...u16(a), 0, 0]), loca: loca.flatMap(u32), maxp: [0, 1, 0, 0, ...u16(glyphs.length), ...Array(26).fill(0)] };
  if (cmap) {
    let at = 4 + cmap.length * 8; const heads = [], subs = [];
    for (const [p, e, f, map] of cmap) {
      const ks = Object.keys(map).map(Number).sort((a, b) => a - b); let t;
      if (f === 0) { t = Array(256).fill(0); for (const k of ks) t[k] = map[k]; t = [0, 0, 1, 6, 0, 0, ...t]; }
      else if (f === 6) { const a = ks[0], n = ks.at(-1) - a + 1; t = [0, 6, ...u16(10 + n * 2), 0, 0, ...u16(a), ...u16(n), ...Array.from({ length: n }, (_, i) => u16(map[a + i] || 0)).flat()]; }
      else if (f === 12) t = [0, 12, 0, 0, ...u32(16 + ks.length * 12), 0, 0, 0, 0, ...u32(ks.length), ...ks.flatMap(k => [...u32(k), ...u32(k), ...u32(map[k])])];
      else { const n = ks.length + 1; t = [0, 4, ...u16(16 + n * 8), 0, 0, ...u16(n * 2), 0, 0, 0, 0, 0, 0, ...ks.flatMap(u16), 255, 255, 0, 0, ...ks.flatMap(u16), 255, 255, ...ks.flatMap(k => u16(map[k] - k & 65535)), 0, 1, ...Array(n * 2).fill(0)]; }
      heads.push(...u16(p), ...u16(e), ...u32(at)); subs.push(...t); at += t.length;
    }
    T.cmap = [0, 0, ...u16(cmap.length), ...heads, ...subs];
  }
  if (post) T.post = [0, 2, 0, 0, ...Array(28).fill(0), ...u16(post.length), ...post.flatMap((_, i) => u16(258 + i)), ...post.flatMap(n => [n.length, ...str(n)])];
  if (glyfLast) { delete T.glyf; T.glyf = glyf; }
  return sfntOf(T, omit, sfnt);
}
export function sfntOf(T, omit = [], sfnt = [0, 1, 0, 0]) {
  const tags = Object.keys(T).filter(t => !omit.includes(t)), dir = [], body = []; let at = 12 + tags.length * 16;
  for (const t of tags) { const d = [...T[t]]; dir.push(...str(t.padEnd(4)), 0, 0, 0, 0, ...u32(at), ...u32(d.length)); while (d.length % 4) d.push(0); body.push(...d); at += d.length; }
  return Uint8Array.from([...sfnt, ...u16(tags.length), 0, 0, 0, 0, 0, 0, ...dir, ...body]);
}

// Charstring: numeri e operatori ('rmoveto'…) in byte, per CFF (tipo 2) e Type 1.
const OPS = { hstem: 1, vstem: 3, vmoveto: 4, rlineto: 5, hlineto: 6, vlineto: 7, rrcurveto: 8, closepath: 9, callsubr: 10, return: 11, hsbw: 13, endchar: 14, hintmask: 19, rmoveto: 21, hmoveto: 22, callgsubr: 29, vhcurveto: 30, hvcurveto: 31,
  seac: [12, 6], sbw: [12, 7], div: [12, 12], callothersubr: [12, 16], pop: [12, 17], setcurrentpoint: [12, 33], flex: [12, 35] };
const num = n => n >= -107 && n <= 107 ? [n + 139] : n >= 108 && n <= 1131 ? [247 + (n - 108 >> 8), n - 108 & 255] : n <= -108 && n >= -1131 ? [251 + (-n - 108 >> 8), -n - 108 & 255] : null;
export const cs = (text, type1 = false) => text.trim().split(/\s+/).flatMap(w => w[0] === '#' ? [parseInt(w.slice(1), 16)] : /^-?\d+$/.test(w) ? num(+w) || (type1 ? [255, ...u32(+w)] : [28, ...u16(+w & 65535)]) : OPS[w]);

// glyphs: [{id: SID o CID, cs: 'charstring'}], il primo è .notdef. enc: {codice: gid}. fds: [{subrs, matrix}] con sel per glifo (caratteri CID).
export function makeCff({ glyphs, strings = [], enc = null, subrs = [], gsubrs = [], matrix = null, fds = null, sel = [], widths = null, rawEnc = null, std = 0, noNames = false }) {
  const index = l => { if (!l.length) return [0, 0]; let o = 1; const off = [o]; for (const x of l) off.push(o += x.length); return [...u16(l.length), 4, ...off.flatMap(u32), ...l.flat()]; };
  const int = n => [29, ...u32(n)], real = x => { const h = [...String(x)].map(c => c === '.' ? 10 : c === '-' ? 14 : +c); h.push(15); if (h.length % 2) h.push(15); const b = [30]; for (let i = 0; i < h.length; i += 2) b.push(h[i] * 16 + h[i + 1]); return b; };
  const mat = m => m ? [...m.flatMap(real), 12, 7] : [], priv = s => { const d = [...(widths ? [...int(widths[0]), 20, ...int(widths[1]), 21] : [])], at = d.length + 6; return [...d, ...int(at), 19, ...index(s.map(x => cs(x)))]; };
  const CS = index(glyphs.map(g => cs(g.cs))), charset = [0, ...glyphs.slice(1).flatMap(g => u16(g.id))];
  const E = rawEnc || (enc ? (() => { const by = []; for (const [c, g] of Object.entries(enc)) by[g] = +c; const l = Array.from({ length: by.length - 1 }, (_, i) => by[i + 1] ?? 0); return [0, l.length, ...l]; })() : []);
  const build = o => {
    const top = [...(fds ? [...int(391), ...int(391), ...int(0), 12, 30] : []), ...mat(matrix), ...(noNames ? [] : [...int(std || o.charset), 15]), ...(std ? [...int(std), 16] : enc || rawEnc ? [...int(o.enc), 16] : []), ...int(o.cs), 17,
      ...(fds ? [...int(o.fda), 12, 36, ...int(o.fds), 12, 37] : [...int(o.privLen), ...int(o.priv), 18])];
    const out = [1, 0, 4, 4, ...index([str('Finto')]), ...index([top]), ...index(strings.map(str)), ...index(gsubrs.map(x => cs(x)))], n = {};
    const put = (k, b) => { n[k] = out.length; out.push(...b); };
    put('charset', charset); put('enc', E); put('cs', CS);
    if (fds) { put('fds', [3, ...u16(sel.length), ...sel.flatMap((f, i) => [...u16(i), f]), ...u16(glyphs.length)]); const d = fds.map(f => { const p = priv(f.subrs || []), at = out.length; out.push(...p); return [...mat(f.matrix), ...int(p.length), ...int(at), 18]; }); put('fda', index(d)); }
    else { const p = priv(subrs); n.privLen = p.length - index(subrs.map(x => cs(x))).length; put('priv', p); }
    return [out, n];
  };
  let o = { charset: 0, enc: 0, cs: 0, priv: 0, privLen: 0, fda: 0, fds: 0 }; o = build(o)[1]; return Uint8Array.from(build({ privLen: 0, priv: 0, fda: 0, fds: 0, ...o })[0]);
}

const crypt = (b, r, skip) => { const o = []; for (const x of [...Array(skip).fill(0), ...b]) { const c = x ^ r >> 8; o.push(c); r = (c + r) * 52845 + 22719 & 65535; } return o; };
// glyphs: {nome: 'charstring'}. hex: parte cifrata in esadecimale. pfb: con i segmenti dei file .pfb.
export function makeType1({ glyphs, subrs = [], enc = 'StandardEncoding def', lenIV = 4, hex = false, pfb = false, matrix = '0.001 0 0 0.001 0 0', rd = 'RD', twice = false }) {
  const head = str(`%!PS-AdobeFont-1.0: Finto\n/FontMatrix [${matrix}] readonly def\n/Encoding ${enc}\ncurrentfile eexec\n`), e = x => lenIV < 0 ? cs(x, true) : crypt(cs(x, true), 4330, lenIV);
  let p = [...str(`dup /Private 8 dict dup begin\n${lenIV === 4 ? '' : `/lenIV ${lenIV} def\n`}/Subrs ${subrs.length} array\n`)];
  for (let k = 0; k < (twice ? 2 : 1); k++) subrs.forEach((s, i) => { if (twice) s = k ? 'return' : s; const b = e(s); p.push(...str(`dup ${i} ${b.length} ${rd} `), ...b, ...str(' NP\n')); });
  p.push(...str(`ND\n2 index /CharStrings ${Object.keys(glyphs).length} dict dup begin\n`));
  for (const [n, s] of Object.entries(glyphs)) { const b = e(s); p.push(...str(`/${n} ${b.length} ${rd} `), ...b, ...str(' ND\n')); }
  p.push(...str('end\nend\nmark currentfile closefile\n')); p = crypt(p, 55665, 4); const body = hex ? str(Buffer.from(p).toString('hex').replace(/(.{64})/g, '$1\n')) : p, tail = str('\n' + '0'.repeat(64) + '\ncleartomark\n');
  const le = n => u32(n).reverse(); return Uint8Array.from(pfb ? [128, 1, ...le(head.length), ...head, 128, 2, ...le(p.length), ...p, 128, 1, ...le(tail.length), ...tail, 128, 3] : [...head, ...body, ...tail]);
}
