// I decodificatori delle immagini contro libjpeg-turbo, OpenJPEG e jbig2dec: campioni.json ha i dati compressi e i punti attesi.
import fs from 'node:fs'; import zlib from 'node:zlib';
import { load, test, ok, eq, run } from './pdf-base.mjs';
const M = load(['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js']);
const all = JSON.parse(fs.readFileSync(new URL('./campioni.json', import.meta.url))), un = s => new Uint8Array(Buffer.from(s, 'base64'));
for (const [name, k] of Object.entries(all)) test(name, async () => {
  const data = un(k.dati), want = new Uint8Array(zlib.inflateSync(un(k.attesi))), said = [], warn = c => said.push(c); let got, max = 0;
  if (name.startsWith('jpeg')) { const r = await M.pdfJpeg(data, { warn }); ok(r, 'non letto'); eq([r.w, r.h, r.n], [k.w, k.h, k.n]); got = r.data; max = 2; }
  else if (name.startsWith('jpx')) { const r = await M.pdfJpx(data, { warn }); ok(r, 'non letto'); eq([r.w, r.h, r.n], [k.w, k.h, k.n]); got = r.data; max = /97/.test(name) ? 1 : 0; }
  else { const r = name.startsWith('jbig2') ? await M.pdfJbig2(data, k.comuni ? un(k.comuni) : null, k.h, warn) : { w: k.w, h: k.h, bytes: await M.pdfCcitt(data, { K: k.k, Columns: k.w, BlackIs1: !k.inverso }, k.h, warn) };
    ok(r, 'non letto'); eq([r.w, r.h], [k.w, k.h]); const row = k.w + 7 >> 3; got = Uint8Array.from({ length: k.w * k.h }, (_, i) => 1 - (r.bytes[(i / k.w | 0) * row + (i % k.w >> 3)] >> (7 - (i % k.w & 7)) & 1)); }
  eq(said, []); eq(got.length, want.length); let worst = 0, n = 0, at = -1; for (let i = 0; i < want.length; i++) { const d = Math.abs(got[i] - want[i]); if (d > max) { n++; if (at < 0) at = i; } if (d > worst) worst = d; }
  ok(k.circa ? n < want.length * .02 : !n, `${n} campioni su ${want.length} diversi, al massimo di ${worst}, il primo in ${at}`);
});
await run('Campioni');
