// Prove dei WAV scritti e riletti da Tassello Media. Si eseguono con:
//   node media/prove/wav.mjs
// Leggono il sorgente vero; AudioBuffer, che in node non c'è, è sostituito da una copia minima. Non entrano nella build.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

class AudioBuffer {
  constructor({ length, numberOfChannels, sampleRate }) { Object.assign(this, { length, numberOfChannels, sampleRate }); this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length)); }
  getChannelData(c) { return this.data[c]; }
  copyToChannel(d, c) { this.data[c].set(d); }
}
let n = 0;
const base = { AudioBuffer, te: new TextEncoder(), td: new TextDecoder(), uid: () => 'id' + ++n, pad2: x => String(x).padStart(2, '0'), clamp: (x, a, b) => Math.min(b, Math.max(a, x)) };
const src = fs.readFileSync(new URL('../src/05-codecs.js', import.meta.url), 'utf8');
const { readWav, wavBlob } = new Function(...Object.keys(base), src + '\nreturn{readWav,wavBlob};')(...Object.values(base));

let fail = 0, done = 0;
async function test(name, fn) { done++; try { await fn(); } catch (e) { fail++; console.log(`NO  ${name}: ${e.message}`); } }
function eq(got, want, what) { if (got !== want) throw Error(`${what}: atteso ${want}, ottenuto ${got}`); }

function tone(ch, len, rate = 48000) {
  const b = new AudioBuffer({ length: len, numberOfChannels: ch, sampleRate: rate });
  for (let c = 0; c < ch; c++) for (let i = 0; i < len; i++) b.data[c][i] = Math.sin((i + 1) * (c + 1) / 7) * 1.3; // oltre 1: i 32 bit non devono tagliare
  return b;
}
// Elenco dei blocchi secondo le regole RIFF (blocchi dispari seguiti da un byte), indipendente da readWav.
function chunks(buf) {
  const v = new DataView(buf), id = p => String.fromCharCode(...new Uint8Array(buf, p, 4)), out = [];
  let at = 12, big = 0;
  while (at < buf.byteLength) {
    const name = id(at); let size = v.getUint32(at + 4, true);
    if (name === 'ds64') big = Number(v.getBigUint64(at + 16, true));
    if (name === 'data' && size === 0xFFFFFFFF) size = big;
    out.push({ name, size, at: at + 8 }); at += 8 + size + (size & 1);
  }
  eq(at, buf.byteLength, 'fine dell’ultimo blocco'); return out;
}
const date = new Date(2026, 0, 2, 3, 4, 5), markers = [{ pos: 10, label: 'Strofa' }, { pos: 50, label: 'Coro' }];
// La storia di codifica lunga un carattere in più o in meno dà un blocco bext pari o dispari.
const bext = hist => ({ description: 'Prova', originator: 'Tassello', reference: 'a.wav', date, loudness: { value: -16, range: 4, truePeak: -1 }, codingHistory: hist });
const cases = [
  ['semplice', {}, []], ['con marcatori', {}, markers], ['RF64', { rf64: true }, []],
  ['bext pari', { bext: bext('A=PCM,W=32') }, []], ['bext dispari', { bext: bext('A=PCM,W=32x') }, []],
  ['RF64, bext dispari e marcatori', { rf64: true, bext: bext('A=PCM,W=32x') }, markers],
];

for (const ch of [1, 2]) for (const [name, opt, ms] of cases) await test(`32 bit ${ch} can., ${name}`, async () => {
  const buf = tone(ch, 101), file = await wavBlob(buf, 32, ms, 0, buf.length, opt).arrayBuffer(), v = new DataView(file), list = chunks(file);
  eq(list.map(c => c.name).join(), [opt.rf64 && 'ds64', opt.bext && 'bext', 'fmt ', 'fact', 'data', ...(ms.length ? ['cue ', 'LIST'] : [])].filter(Boolean).join(), 'blocchi');
  const f = list.find(c => c.name === 'fmt ');
  eq([f.size, v.getUint16(f.at, true), v.getUint16(f.at + 2, true), v.getUint32(f.at + 4, true), v.getUint32(f.at + 8, true), v.getUint16(f.at + 12, true), v.getUint16(f.at + 14, true), v.getUint16(f.at + 16, true)].join(), [18, 3, ch, 48000, 48000 * ch * 4, ch * 4, 32, 0].join(), 'fmt');
  eq(v.getUint32(list.find(c => c.name === 'fact').at, true), 101, 'fact');
  eq(list.find(c => c.name === 'data').size, 101 * ch * 4, 'data');
  eq(opt.rf64 ? Number(v.getBigUint64(20, true)) : v.getUint32(4, true), file.byteLength - 8, 'dimensione totale');
  const back = readWav(file);
  eq([back.rate, back.buffer.numberOfChannels, back.buffer.length].join(), [48000, ch, 101].join(), 'riletto');
  for (let c = 0; c < ch; c++) eq(Buffer.compare(Buffer.from(back.buffer.data[c].buffer), Buffer.from(buf.data[c].buffer)), 0, `campioni del canale ${c + 1}`);
  eq(back.markers.map(m => m.pos + m.label).join(), ms.map(m => m.pos + m.label).join(), 'marcatori');
});
await test('32 bit, solo un intervallo', async () => {
  const buf = tone(2, 101), back = readWav(await wavBlob(buf, 32, markers, 20, 60).arrayBuffer());
  eq(back.buffer.data[1].join(), buf.data[1].slice(20, 60).join(), 'campioni'); eq(back.markers.map(m => m.pos).join(), '30', 'marcatori');
});

// I WAV a 16 e 24 bit restano identici, byte per byte, a quelli della versione 1.22.0. Fanno eccezione quelli con un
// blocco bext dispari, che nella 1.22.0 non si rileggevano: qui si controllano blocchi e campioni.
const FROZEN = { 16: '858a1dc08654da12e24f2413c34f989c29e7a6331315ed7799829ede4a070fc8', 24: 'c5571cd7f0d9b19d1b320183965ed900eb79e666eedeeb61331476c114bc5806' };
const odd = opt => opt.bext?.codingHistory.length % 2 === 1;
for (const bits of [16, 24]) {
  await test(`${bits} bit identici alla 1.22.0`, async () => {
    const h = createHash('sha256');
    for (const ch of [1, 2]) for (const [, opt, ms] of cases) if (!odd(opt)) h.update(Buffer.from(await wavBlob(tone(ch, 101), bits, ms, 0, 101, opt).arrayBuffer()));
    eq(h.digest('hex'), FROZEN[bits], 'impronta');
  });
  for (const ch of [1, 2]) for (const [name, opt, ms] of cases) if (odd(opt)) await test(`${bits} bit ${ch} can., ${name}`, async () => {
    const file = await wavBlob(tone(ch, 101), bits, ms, 0, 101, opt).arrayBuffer(), v = new DataView(file);
    eq(chunks(file).map(c => c.name).join(), [opt.rf64 && 'ds64', 'bext', 'fmt ', 'data', ...(ms.length ? ['cue ', 'LIST'] : [])].filter(Boolean).join(), 'blocchi');
    eq(opt.rf64 ? Number(v.getBigUint64(20, true)) : v.getUint32(4, true), file.byteLength - 8, 'dimensione totale');
    const back = readWav(file), plain = readWav(await wavBlob(tone(ch, 101), bits).arrayBuffer());
    for (let c = 0; c < ch; c++) eq(back.buffer.data[c].join(), plain.buffer.data[c].join(), `campioni del canale ${c + 1}`);
    eq(back.markers.map(m => m.pos + m.label).join(), ms.map(m => m.pos + m.label).join(), 'marcatori');
  });
}

console.log(`WAV: ${done - fail} prove riuscite su ${done}`);
process.exit(fail ? 1 : 0);
