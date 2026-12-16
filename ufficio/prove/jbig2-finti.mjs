// Costruisce piccoli flussi JBIG2 per le prove: codificatore aritmetico, interi, regioni, simboli e testo. Non entra nella build.
// I contesti sono scritti per esteso dalla norma T.88, in modo indipendente dal lettore da provare.
const QE = '5601 1 1 1,3401 2 6 0,1801 3 9 0,0ac1 4 12 0,0521 5 29 0,0221 38 33 0,5601 7 6 1,5401 8 14 0,4801 9 14 0,3801 10 14 0,3001 11 17 0,2401 12 18 0,1c01 13 20 0,1601 29 21 0,5601 15 14 1,5401 16 14 0,5101 17 15 0,4801 18 16 0,3801 19 17 0,3401 20 18 0,3001 21 19 0,2801 22 19 0,2401 23 20 0,2201 24 21 0,1c01 25 22 0,1801 26 23 0,1601 27 24 0,1401 28 25 0,1201 29 26 0,1101 30 27 0,0ac1 31 28 0,09c1 32 29 0,08a1 33 30 0,0521 34 31 0,0441 35 32 0,02a1 36 33 0,0221 37 34 0,0141 38 35 0,0111 39 36 0,0085 40 37 0,0049 41 38 0,0025 42 39 0,0015 43 40 0,0009 44 41 0,0005 45 42 0,0001 45 43 0,5601 46 46 0'.split(',').map(r => r.split(' ').map((v, i) => parseInt(v, i ? 10 : 16)));
export class Mq {
  constructor() { this.a = 0x8000; this.c = 0; this.ct = 12; this.out = [0]; this.cx = {}; }
  bit(name, i, d) {
    const t = this.cx[name] ||= new Map(), s = t.get(i) || [0, 0]; t.set(i, s); const [q, nm, nl, sw] = QE[s[0]]; this.a -= q;
    if (d === s[1]) { if (this.a & 0x8000) { this.c += q; return; } if (this.a < q) this.a = q; else this.c += q; s[0] = nm; }
    else { if (this.a < q) this.c += q; else this.a = q; if (sw) s[1] = 1 - s[1]; s[0] = nl; }
    do { this.a = this.a << 1 & 0xFFFF; this.c *= 2; if (!--this.ct) this.byte(); } while (!(this.a & 0x8000));
  }
  byte() { const o = this.out; if (o.at(-1) !== 0xFF && this.c >= 0x8000000) { o[o.length - 1]++; this.c -= 0x8000000; if (o.at(-1) !== 0xFF) { this.push(19); return; } this.push(20); return; } this.push(o.at(-1) === 0xFF ? 20 : 19); }
  push(n) { this.out.push(Math.floor(this.c / 2 ** n)); this.c %= 2 ** n; this.ct = n === 20 ? 7 : 8; }
  end() { const t = this.c + this.a; this.c = Math.floor(this.c / 65536) * 65536 + 0xFFFF; if (this.c >= t) this.c -= 0x8000; this.c *= 2 ** this.ct; this.byte(); this.c *= 2 ** this.ct; this.byte(); if (this.out.at(-1) !== 0xFF) this.out.push(0xFF); this.out.push(0xAC); return this.out.slice(1); }
  // Un intero con segno; null è «fuori dai valori» (OOB).
  int(name, v) {
    let prev = 1; const put = d => { this.bit(name, prev, d); prev = prev < 256 ? prev * 2 + d : (prev * 2 + d & 511) | 256; }; const s = v === null || v < 0 ? 1 : 0, a = v === null ? 0 : Math.abs(v); put(s);
    const T = [[0, 2], [4, 4], [20, 6], [84, 8], [340, 12], [4436, 32]]; let k = 5; while (T[k][0] > a) k--; for (let i = 0; i < k; i++) put(1); if (k < 5) put(0); for (let i = T[k][1] - 1; i >= 0; i--) put(Math.floor((a - T[k][0]) / 2 ** i) % 2);
  }
  id(len, v) { let prev = 1; for (let i = len - 1; i >= 0; i--) { const d = v >> i & 1; this.bit('IAID', prev, d); prev = prev * 2 + d; } }
}
export const u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255], u16 = n => [n >> 8 & 255, n & 255];
// Immagini scritte con # e . ; px vale 0 fuori dai bordi.
export const pic = s => { const r = s.trim().split(/\s+/); return { w: r[0].length, h: r.length, at: (x, y) => r[y]?.[x] === '#' ? 1 : 0, text: r.join('\n') }; };
export const draw = (w, h, f) => pic(Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => f(x, y) ? '#' : '.').join('')).join('\n'));
const CTX = [[[-1, 0], [-2, 0], [-3, 0], [-4, 0], 0, [2, -1], [1, -1], [0, -1], [-1, -1], [-2, -1], 1, 2, [1, -2], [0, -2], [-1, -2], 3], [[-1, 0], [-2, 0], [-3, 0], 0, [2, -1], [1, -1], [0, -1], [-1, -1], [-2, -1], [2, -2], [1, -2], [0, -2], [-1, -2]], [[-1, 0], [-2, 0], 0, [1, -1], [0, -1], [-1, -1], [-2, -1], [1, -2], [0, -2], [-1, -2]], [[-1, 0], [-2, 0], [-3, 0], [-4, 0], 0, [1, -1], [0, -1], [-1, -1], [-2, -1], [-3, -1]]];
export const AT = [[[3, -1], [-3, -1], [2, -2], [-2, -2]], [[3, -1]], [[2, -1]], [[2, -1]]];
export const signed = l => l.flat().map(v => v & 255);
export function generic(e, p, t = 0, { at = AT[t], typical = false, name = 'GB' } = {}) {
  let ltp = 0; const same = y => { for (let x = 0; x < p.w; x++) if (p.at(x, y) !== p.at(x, y - 1)) return 0; return 1; };
  for (let y = 0; y < p.h; y++) { if (typical) { const s = same(y); e.bit(name, [0x9B25, 0x795, 0xE5, 0x195][t], s ^ ltp); ltp = s; if (s) continue; }
    for (let x = 0; x < p.w; x++) { let c = 0; CTX[t].forEach((o, i) => { const [dx, dy] = Array.isArray(o) ? o : at[o]; c |= p.at(x + dx, y + dy) << i; }); e.bit(name, c, p.at(x, y)); } }
}
// Raffinamento: p si ricava da r spostato di (dx,dy).
export function refine(e, p, r, t = 0, dx = 0, dy = 0, { at = [[-1, -1], [-1, -1]], typical = false } = {}) {
  const R = (x, y) => r.at(x - dx, y - dy); let ltp = 0;
  const flat = (x, y) => { const v = R(x, y); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (R(x + i, y + j) !== v) return -1; return v; };
  for (let y = 0; y < p.h; y++) { let s = 0; if (typical) { s = 1; for (let x = 0; x < p.w; x++) { const f = flat(x, y); if (f >= 0 && f !== p.at(x, y)) s = 0; } e.bit('GR', t ? 0x80 : 0x100, s ^ ltp); ltp = s; }
    for (let x = 0; x < p.w; x++) { if (s && flat(x, y) >= 0) continue;
      const l = t ? [p.at(x - 1, y), p.at(x + 1, y - 1), p.at(x, y - 1), p.at(x - 1, y - 1), R(x + 1, y + 1), R(x, y + 1), R(x + 1, y), R(x, y), R(x - 1, y), R(x, y - 1)] : [p.at(x - 1, y), p.at(x + 1, y - 1), p.at(x, y - 1), p.at(x + at[0][0], y + at[0][1]), R(x + 1, y + 1), R(x, y + 1), R(x - 1, y + 1), R(x + 1, y), R(x, y), R(x - 1, y), R(x + 1, y - 1), R(x, y - 1), R(x + at[1][0], y + at[1][1])];
      e.bit('GR', l.reduce((c, v, i) => c | v << i, 0), p.at(x, y)); } }
}
export const segment = (num, type, data, refs = [], { length } = {}) => [...u32(num), type, refs.length << 5, ...refs, 1, ...u32(length ?? data.length), ...data];
export const page = (w, h, flags = 0) => segment(0, 48, [...u32(w), ...u32(h), ...u32(0), ...u32(0), flags, 0, 0]);
export const region = (w, h, x = 0, y = 0, op = 0) => [...u32(w), ...u32(h), ...u32(x), ...u32(y), op];
// Dizionario di simboli: tutti della stessa altezza o di altezze crescenti.
export function symbols(list, { t = 0, refs = 0, agg = null, rt = 0, flags = 0 } = {}) {
  const e = new Mq(), len = Math.ceil(Math.log2(refs + list.length)); let h = 0, w = 0, open = false;
  list.forEach((p, i) => { if (!open || p.h !== h) { if (open) e.int('IADW', null); e.int('IADH', p.h - h); h = p.h; w = 0; open = true; } e.int('IADW', p.w - w); w = p.w;
    if (!agg) generic(e, p, t); else { e.int('IAAI', 1); e.id(len, agg[i].id); e.int('IARDX', agg[i].dx || 0); e.int('IARDY', agg[i].dy || 0); refine(e, p, agg[i].from, rt, agg[i].dx || 0, agg[i].dy || 0); } });
  if (open) e.int('IADW', null); e.int('IAEX', refs); e.int('IAEX', list.length);
  return [...u16((agg ? 2 : 0) | t << 10 | rt << 12 | flags), ...signed(AT[t]), ...(agg && !rt ? signed([[-1, -1], [-1, -1]]) : []), ...u32(list.length), ...u32(list.length), ...e.end()];
}
// Regione di testo: rows = [{t, items:[{s, id, dt, ref:{p, dx, dy}}]}], con s la posizione da cui parte il simbolo.
export function text(reg, syms, rows, { corner = 1, trans = 0, strips = 0, op = 0, refine: rf = false, rt = 0, ds = 0, def = 0 } = {}) {
  const e = new Mq(), n = 1 << strips, len = Math.ceil(Math.log2(syms.length)); let st = 0, first = 0, count = 0; e.int('IADT', 0);
  for (const r of rows) { e.int('IADT', r.t / n - st); st = r.t / n; let cur = 0; r.items.forEach((it, i) => { if (!i) { e.int('IAFS', it.s - first); first = cur = it.s; } else { e.int('IADS', it.s - cur - ds); cur = it.s; } if (n > 1) e.int('IAIT', it.dt || 0); e.id(len, it.id); let p = syms[it.id];
      if (rf) { e.int('IARI', it.ref ? 1 : 0); if (it.ref) { const q = it.ref.p, dw = q.w - p.w, dh = q.h - p.h; e.int('IARDW', dw); e.int('IARDH', dh); e.int('IARDX', it.ref.dx || 0); e.int('IARDY', it.ref.dy || 0); refine(e, q, p, rt, (dw >> 1) + (it.ref.dx || 0), (dh >> 1) + (it.ref.dy || 0)); p = q; } }
      cur += (trans ? p.h : p.w) - 1; count++; }); e.int('IADS', null); }
  return [...reg, ...u16((rf ? 2 : 0) | strips << 2 | corner << 4 | trans << 6 | op << 7 | def << 9 | (ds & 31) << 10 | rt << 15), ...(rf && !rt ? signed([[-1, -1], [-1, -1]]) : []), ...u32(count), ...e.end()];
}
