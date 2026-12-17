// Un canvas finto per le prove del motore PDF: registra i disegni e sa dire il colore di un punto qualsiasi,
// ricalcolandolo da tutto ciò che è stato disegnato (forme, ritagli, trasparenze, fusioni, immagini). Non entra nella build.
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const inv = m => { const d = m[0] * m[3] - m[1] * m[2]; return d ? [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d] : null; };
const finite = a => a.every(Number.isFinite);

export class Path {
  constructor() { this.subs = []; this.log = []; }
  moveTo(x, y) { this.log.push(['M', x, y]); this.subs.push({ p: [[x, y]], closed: false }); }
  last() { if (!this.subs.length) this.subs.push({ p: [[0, 0]], closed: false }); const s = this.subs.at(-1); if (s.closed) { this.subs.push({ p: [s.p[0]], closed: false }); return this.subs.at(-1); } return s; }
  lineTo(x, y) { this.log.push(['L', x, y]); this.last().p.push([x, y]); }
  bezierCurveTo(a, b, c, d, e, f) { this.log.push(['C', a, b, c, d, e, f]); const s = this.last(), [x, y] = s.p.at(-1); for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; s.p.push([u * u * u * x + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * e, u * u * u * y + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * f]); } }
  rect(x, y, w, h) { this.log.push(['R', x, y, w, h]); this.subs.push({ p: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }); }
  addPath(p, m) { const t = m ? [m.a, m.b, m.c, m.d, m.e, m.f] : [1, 0, 0, 1, 0, 0]; if (!finite(t)) throw Error('addPath non finito'); for (const q of p.subs) this.subs.push({ p: q.p.map(([x, y]) => at(t, x, y)), closed: q.closed }); this.log.push(['P', ...t]); }
  closePath() { this.log.push(['Z']); if (this.subs.length) this.subs.at(-1).closed = true; }
  has(x, y, rule) { let n = 0; for (const { p } of this.subs) for (let i = 0; i < p.length; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length]; if (ay <= y !== by <= y && x < ax + (y - ay) / (by - ay) * (bx - ax)) n += rule === 'evenodd' || by > ay ? 1 : -1; } return rule === 'evenodd' ? n % 2 === 1 : n !== 0; }
  near(x, y, r, cap = 'butt') { for (const { p, closed } of this.subs) for (let i = 0; i + (closed ? 0 : 1) < p.length; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = ((x - ax) * dx + (y - ay) * dy) / l; if (!l) continue; if (t < 0 || t > 1) { if (closed || cap === 'butt' || !l) continue; const e = t < 0 ? i === 0 : i === p.length - 2; if (!e) continue; const along = (t < 0 ? -t : t - 1) * Math.sqrt(l), off = Math.hypot(x - ax - t * dx, y - ay - t * dy); if (cap === 'round' ? Math.hypot(along, off) <= r : along <= r && off <= r) return true; continue; } if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= r) return true; } return false; }
}
const color = s => { if (Array.isArray(s)) return s; const m = /^rgba?\(([^)]+)\)$/.exec(s); if (m) { const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; } const h = /^#(..)(..)(..)$/.exec(s); if (h) return [...h.slice(1).map(x => parseInt(x, 16)), 1]; throw Error('colore non previsto: ' + s); };
class Gradient {
  constructor(g) { if (!finite(g)) throw Error('sfumatura non finita'); this.g = g; this.stops = []; }
  addColorStop(t, c) { if (!(t >= 0 && t <= 1)) throw Error('fermata fuori da 0-1: ' + t); this.stops.push([t, color(c)]); }
  at(x, y) {
    const g = this.g; let t;
    if (g.length === 4) { const dx = g[2] - g[0], dy = g[3] - g[1], l = dx * dx + dy * dy; if (!l) return [0, 0, 0, 0]; t = ((x - g[0]) * dx + (y - g[1]) * dy) / l; }
    else { const [x0, y0, r0, x1, y1, r1] = g, dx = x1 - x0, dy = y1 - y0, dr = r1 - r0, a = dx * dx + dy * dy - dr * dr, b = (x - x0) * dx + (y - y0) * dy + r0 * dr, c = (x - x0) ** 2 + (y - y0) ** 2 - r0 * r0;
      const ts = Math.abs(a) < 1e-9 ? [c / (2 * b)] : b * b - a * c < 0 ? [] : [(b + Math.sqrt(b * b - a * c)) / a, (b - Math.sqrt(b * b - a * c)) / a]; t = ts.sort((p, q) => q - p).find(t => r0 + t * dr >= 0); if (t === undefined) return [0, 0, 0, 0]; }
    const s = this.stops; if (!s.length) return [0, 0, 0, 0]; if (t <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const [a, p] = s[i - 1], [b, q] = s[i], k = b > a ? (t - a) / (b - a) : 1; return p.map((v, j) => v + (q[j] - v) * k); } return s.at(-1)[1];
  }
}
const CLEAR = [0, 0, 0, 0], BL = { multiply: (b, s) => b * s, screen: (b, s) => b + s - b * s, darken: Math.min, lighten: Math.max, difference: (b, s) => Math.abs(b - s), exclusion: (b, s) => b + s - 2 * b * s, overlay: (b, s) => b <= .5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s), 'hard-light': (b, s) => s <= .5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s) };
// Compone un colore sopra un altro, come fa il canvas.
function over(dst, src, op) {
  const [as, ad] = [src[3], dst[3]];
  if (op === 'copy') return src; if (op === 'destination-in') return [dst[0], dst[1], dst[2], ad * as]; if (op === 'destination-out') return [dst[0], dst[1], dst[2], ad * (1 - as)]; if (op === 'source-in') return [src[0], src[1], src[2], as * ad];
  if (op === 'lighter') { const a = Math.min(1, as + ad); return a ? [0, 1, 2].map(i => Math.min(255, (src[i] * as + dst[i] * ad) / a)).concat(a) : CLEAR; }
  if (op === 'destination-over') return over(src, dst, 'source-over');
  const f = BL[op], a = as + ad * (1 - as); if (!a) return CLEAR;
  return [0, 1, 2].map(i => { const s = src[i] / 255, d = dst[i] / 255, m = f ? (1 - ad) * s + ad * f(d, s) : s; return (as * m + ad * d * (1 - as)) / a * 255; }).concat(a);
}

class Ctx {
  constructor(canvas) { this.canvas = canvas; this.ops = []; this.fills = []; this.strokes = []; this.said = []; this.images = []; this.rects = []; this.stack = []; this.maxDepth = 0; this.s = { m: [1, 0, 0, 1, 0, 0], clips: [], fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, dash: [], lineDashOffset: 0, globalAlpha: 1, globalCompositeOperation: 'source-over', font: '10px sans-serif', imageSmoothingEnabled: true }; }
  get depth() { return this.stack.length; }
  save() { this.stack.push({ ...this.s }); this.maxDepth = Math.max(this.maxDepth, this.stack.length); }
  restore() { if (!this.stack.length) throw Error('restore senza save'); this.s = this.stack.pop(); }
  setTransform(...m) { if (m.length !== 6 || !finite(m)) throw Error('trasformazione non valida: ' + m); this.s.m = m; }
  setLineDash(d) { if (!finite(d) || d.some(x => x < 0)) throw Error('tratteggio non valido'); this.s.dash = [...d]; }
  beginPath() { this.cur = new Path(); }
  put(o) { this.ops.push({ alpha: this.s.globalAlpha, op: this.s.globalCompositeOperation, clips: this.s.clips, ...o }); }
  paint(style, inv) { return (x, y) => { if (style instanceof Gradient || style?.canvas) { const [u, v] = at(inv, x, y); return style.at(u, v); } return color(style); }; }
  clip(p, rule) { if (!(p instanceof Path)) throw Error('clip senza tracciato'); const i = inv(this.s.m); this.s.clips = [...this.s.clips, (x, y) => !!i && p.has(...at(i, x, y), rule)]; }
  shape(p, has, style) { const i = inv(this.s.m); if (i) this.put({ has: (x, y) => has(...at(i, x, y)), color: this.paint(style, i) }); }
  fill(p, rule = 'nonzero') { if (!(p instanceof Path)) throw Error('fill senza tracciato'); const s = this.s; this.fills.push({ path: p.log, rule, m: s.m, color: s.fillStyle, alpha: s.globalAlpha, op: s.globalCompositeOperation }); this.shape(p, (x, y) => p.has(x, y, rule), s.fillStyle); }
  stroke(p) { if (!(p instanceof Path)) throw Error('stroke senza tracciato'); const s = this.s; this.strokes.push({ path: p.log, m: s.m, color: s.strokeStyle, width: s.lineWidth, dash: s.dash, offset: s.lineDashOffset, cap: s.lineCap, join: s.lineJoin, miter: s.miterLimit }); const r = s.lineWidth / 2; this.shape(p, (x, y) => p.near(x, y, r, s.lineCap), s.strokeStyle); }
  fillRect(x, y, w, h) { if (!finite([x, y, w, h])) throw Error('fillRect non finito'); this.rects.push({ r: [x, y, w, h], color: this.s.fillStyle }); const p = new Path(); p.rect(x, y, w, h); this.shape(p, (u, v) => p.has(u, v), this.s.fillStyle); }
  clearRect(x, y, w, h) { const p = new Path(); p.rect(x, y, w, h); const i = inv(this.s.m); this.ops.push({ alpha: 1, op: 'destination-out', clips: this.s.clips, has: (u, v) => p.has(...at(i, u, v)), color: () => [0, 0, 0, 1] }); }
  measureText(t) { return { width: [...t].length * parseFloat(/([\d.]+)px/.exec(this.s.font)[1]) * .5 }; }
  text(t, x, y, kind) { const s = this.s, w = this.measureText(t).width, h = w && w / [...t].length * 1.4, p = new Path(); p.rect(x, y - h, w, h); this.said.push({ text: t, m: s.m, x, y, font: s.font, color: kind === 'fill' ? s.fillStyle : s.strokeStyle, kind }); this.shape(p, (u, v) => p.has(u, v), kind === 'fill' ? s.fillStyle : s.strokeStyle); }
  fillText(t, x, y) { this.text(t, x, y, 'fill'); }
  strokeText(t, x, y) { this.text(t, x, y, 'stroke'); }
  drawImage(img, ...a) {
    if (!img || !(img.width > 0 && img.height > 0)) throw Error('immagine vuota'); if (!finite(a)) throw Error('drawImage non finito');
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length === 8 ? a : a.length === 4 ? [0, 0, img.width, img.height, ...a] : [0, 0, img.width, img.height, a[0], a[1], img.width, img.height], i = inv(this.s.m);
    // L'immagine com'è adesso: i disegni successivi sulla sorgente non contano.
    const ops = img.ctx?.ops.slice(), px = ops ? (x, y) => img.ctx.pixelOf(ops, x, y) : (x, y) => img.at(x, y);
    this.images.push({ img, m: this.s.m, args: a, smooth: this.s.imageSmoothingEnabled, quality: this.s.imageSmoothingQuality }); if (!i) return;
    const uv = (x, y) => { const [u, v] = at(i, x, y); return [(u - dx) / dw * sw + sx, (v - dy) / dh * sh + sy]; };
    this.put({ has: (x, y) => { const [u, v] = uv(x, y); return u >= sx && v >= sy && u < sx + sw && v < sy + sh; }, color: (x, y) => px(...uv(x, y)) });
  }
  createLinearGradient(...g) { return new Gradient(g); }
  createRadialGradient(...g) { if (g[2] < 0 || g[5] < 0) throw Error('raggio negativo'); return new Gradient(g); }
  createPattern(c, rep) { const ops = c.ctx.ops.slice(); return { canvas: c, rep, at: (x, y) => c.ctx.pixelOf(ops, ((x % c.width) + c.width) % c.width, ((y % c.height) + c.height) % c.height) }; }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  putImageData(d, x, y) { const c = d.data.slice(), { width: w, height: h } = d; this.ops.push({ alpha: 1, op: 'copy', clips: [], has: (u, v) => u >= x && v >= y && u < x + w && v < y + h, color: (u, v) => { const p = (Math.floor(v - y) * w + Math.floor(u - x)) * 4; return [c[p], c[p + 1], c[p + 2], c[p + 3] / 255]; } }); }
  getImageData(x, y, w, h) { const d = this.createImageData(w, h); for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p += 4) { const c = this.pixel(x + i + .5, y + j + .5); d.data[p] = c[0]; d.data[p + 1] = c[1]; d.data[p + 2] = c[2]; d.data[p + 3] = c[3] * 255; } return d; }
  pixelOf(ops, x, y) { let c = CLEAR; for (const o of ops) { const keep = !o.clips.every(f => f(x, y)); if (keep) continue; const hit = o.has(x, y); if (!hit) { if (/^(destination-in|source-in)$/.test(o.op)) c = CLEAR; continue; } const s = o.color(x, y); c = over(c, [s[0], s[1], s[2], s[3] * o.alpha], o.op); } return c; }
  pixel(x, y) { return this.pixelOf(this.ops, x, y); }
}
for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'globalAlpha', 'globalCompositeOperation', 'font', 'imageSmoothingEnabled', 'imageSmoothingQuality']) Object.defineProperty(Ctx.prototype, k, { get() { return this.s[k]; }, set(v) { if (typeof v === 'number' && !Number.isFinite(v)) throw Error(k + ' non valido'); this.s[k] = v; } });

export function makeCanvas(w, h) { if (!(w >= 1 && h >= 1 && Number.isInteger(w) && Number.isInteger(h))) throw Error(`misure del canvas non valide: ${w} x ${h}`); const c = { width: w, height: h, getContext: () => c.ctx }; c.ctx = new Ctx(c); return c; }
export const makePath = () => new Path();
// Il colore di un punto in byte interi, per i confronti.
export const rgb = p => p.slice(0, 3).map(v => Math.round(v));
