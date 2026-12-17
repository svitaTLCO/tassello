// Prove dei PDF con password: node ufficio/prove/pdf-password.mjs
// I file cifrati si costruiscono qui con node:crypto (RC4 è quello del motore, controllato prima su un valore noto).
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { load, bytes, latin, makePdf, makePdfX, test, eq, ok, rejects, run } from './pdf-base.mjs';
const { pdfOpen, pdfMd5, pdfRc4, PdfStr } = load(['14-pdf-core.js', '14b-pdf-filters.js']);

const hex = b => Buffer.from(b).toString('hex'), cat = (...a) => Buffer.concat(a.map(x => typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x)));
const md5 = b => crypto.createHash('md5').update(b).digest(), sha = (n, b) => crypto.createHash('sha' + n).update(b).digest();
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex'), pad = p => cat(p, PAD).subarray(0, 32), ID = Buffer.from('0123456789abcdef');
const rc4 = (k, d) => Buffer.from(pdfRc4(bytes(k), bytes(d)));
const aes = (bits, key, iv, d, padding = true) => { const c = crypto.createCipheriv(`aes-${bits}-cbc`, key, iv).setAutoPadding(padding); return cat(c.update(d), c.final()); };

test('MD5', () => { eq(hex(pdfMd5(bytes(''))), 'd41d8cd98f00b204e9800998ecf8427e'); for (const n of [1, 55, 56, 63, 64, 65, 1000]) { const b = crypto.randomBytes(n); eq(hex(pdfMd5(b)), hex(md5(b))); } });
test('RC4', () => eq(hex(pdfRc4(bytes('Key'), bytes('Plaintext'))), 'bbf316e8d940af0ad3'));

// Chiave e voci O e U per le revisioni 2, 3 e 4.
function old(user, owner, R, n, P, meta = true) {
  let k = md5(pad(owner)); if (R > 2) for (let i = 0; i < 50; i++) k = md5(k.subarray(0, n)); k = k.subarray(0, n);
  let O = pad(user); for (let i = 0; i < (R > 2 ? 20 : 1); i++) O = rc4(k.map(x => x ^ i), O);
  const p = Buffer.alloc(4); p.writeInt32LE(P); let key = md5(cat(pad(user), O, p, ID, meta ? '' : Buffer.alloc(4, 255))); if (R > 2) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, n)); key = key.subarray(0, n);
  let U; if (R === 2) U = rc4(key, PAD); else { U = md5(cat(PAD, ID)); for (let i = 0; i < 20; i++) U = rc4(key.map(x => x ^ i), U); U = cat(U, Buffer.alloc(16)); }
  return { key, O, U };
}
function hash6(pw, salt, u = Buffer.alloc(0)) {
  let K = sha(256, cat(pw, salt, u));
  for (let i = 0; ; i++) { const K1 = Buffer.concat(Array(64).fill(cat(pw, K, u))), E = aes(128, K.subarray(0, 16), K.subarray(16, 32), K1, false), m = E.subarray(0, 16).reduce((a, b) => a + b, 0) % 3; K = sha([256, 384, 512][m], E); if (i >= 63 && E.at(-1) <= i + 1 - 32) break; }
  return K.subarray(0, 32);
}
function new6(user, owner, R) {
  const key = crypto.randomBytes(32), h = R === 6 ? hash6 : (p, s, u = '') => sha(256, cat(p, s, u)), z = Buffer.alloc(16), s = () => crypto.randomBytes(8), pw = p => Buffer.from(p, 'utf8');
  const a = s(), b = s(), U = cat(h(pw(user), a), a, b), UE = aes(256, h(pw(user), b), z, key, false), c = s(), d = s(), O = cat(h(pw(owner), c, U), c, d), OE = aes(256, h(pw(owner), d, U), z, key, false);
  return { key, O, U, UE, OE };
}
const TIPI = { 'RC4 40': { V: 1, R: 2, n: 5 }, 'RC4 128': { V: 2, R: 3, n: 16, x: '/Length 128' }, 'RC4 V4': { V: 4, R: 4, n: 16, cfm: 'V2' }, 'AES 128': { V: 4, R: 4, n: 16, cfm: 'AESV2' }, 'AES 256 R5': { V: 5, R: 5, cfm: 'AESV3' }, 'AES 256': { V: 5, R: 6, cfm: 'AESV3' } };
// Un PDF di una pagina cifrato nel modo indicato.
function cifrato(nome, { user = '', owner = 'capo', P = -44, meta = true, x = '', perms = null, pack = false } = {}) {
  const t = TIPI[nome], k = t.R >= 5 ? new6(user, owner, t.R) : old(user, owner, t.R, t.n, P, meta);
  const enc = (data, num) => {
    if (t.cfm === 'AESV3') { const iv = crypto.randomBytes(16); return cat(iv, aes(256, k.key, iv, data)); }
    const ok = md5(cat(k.key, Buffer.from([num, 0, 0, 0, 0]), t.cfm === 'AESV2' ? 'sAlT' : '')).subarray(0, Math.min(16, t.n + 5));
    if (t.cfm === 'AESV2') { const iv = crypto.randomBytes(16); return cat(iv, aes(128, ok, iv, data)); } return rc4(ok, data);
  };
  const h = b => `<${hex(b)}>`, cf = t.cfm ? `/CF<</StdCF<</CFM/${t.cfm}/AuthEvent/DocOpen>>>>/StmF/StdCF/StrF/StdCF` : '';
  const E = `<</Filter/Standard/V ${t.V}/R ${t.R}/P ${P}/O ${h(k.O)}/U ${h(k.U)}${k.UE ? `/UE ${h(k.UE)}/OE ${h(k.OE)}` : ''}${perms === null ? '' : `/Perms ${h(aes(256, k.key, Buffer.alloc(16), cat(Buffer.from([perms & 255, perms >> 8 & 255, 255, 255, 255, 255, 255, 255]), 'Tadb', 'abcd'), false))}`}${cf}${t.x || ''}${meta ? '' : '/EncryptMetadata false'}>>`;
  const objs = { 1: '<</Type/Catalog/Pages 2 0 R/Metadata 6 0 R>>', 2: '<</Type/Pages/Kids[3 0 R]/Count 1>>', 3: '<</Type/Page/Parent 2 0 R/Contents 4 0 R>>', 4: { s: enc('contenuto', 4) }, 5: E,
    6: { d: '/Type/Metadata', s: meta ? enc('<xmp/>', 6) : '<xmp/>' }, 8: { d: '/Filter/Crypt', s: 'in chiaro' } };
  const trailer = `/Root 1 0 R/Encrypt 5 0 R/ID[${h(ID)}${h(ID)}]`;
  if (pack) return makePdfX(objs, { 7: '[(titolo)]' }, { trailer, deflate: zlib.deflateSync, cipher: enc });
  return makePdf({ ...objs, 7: `[${h(enc('titolo', 7))}]` }, { trailer });
}
async function check(doc) {
  eq(doc.encrypted, true); eq(latin(await doc.stream(doc.pages[0].dict.get('Contents'))), 'contenuto');
  eq(latin((await doc.object(7))[0].bytes), 'titolo'); eq(latin(await doc.stream(await doc.object(6))), '<xmp/>'); eq(latin(await doc.stream(await doc.object(8))), 'in chiaro');
}
for (const nome of Object.keys(TIPI)) {
  test(nome + ': password vuota', async () => { const d = await pdfOpen(cifrato(nome)); await check(d); eq(d.may.edit, false); eq(d.warnings, []); });
  test(nome + ': password giusta', async () => check(await pdfOpen(cifrato(nome, { user: 'segreta' }), { password: 'segreta' })));
  test(nome + ': password del proprietario', async () => { const d = await pdfOpen(cifrato(nome, { user: 'segreta' }), { password: 'capo' }); await check(d); eq(d.may.edit, true); });
  test(nome + ': password errata', () => rejects(pdfOpen(cifrato(nome, { user: 'segreta' }), { password: 'no' }), 'password-sbagliata'));
  test(nome + ': password mancante', () => rejects(pdfOpen(cifrato(nome, { user: 'segreta' })), 'password'));
  test(nome + ': permessi', async () => { const all = { print: true, copy: true, edit: true }; eq((await pdfOpen(cifrato(nome, { user: 'segreta' }), { password: 'capo' })).may, all); eq((await pdfOpen(cifrato(nome, { P: -4 }))).may, all); eq((await pdfOpen(cifrato(nome, { P: -4 & ~4 }))).may, { ...all, print: false }); eq((await pdfOpen(cifrato(nome, { P: -4 & ~16 }))).may, { ...all, copy: false }); eq((await pdfOpen(cifrato(nome, { P: -4 & ~8 }))).may, { ...all, edit: false }); });
  test(nome + ': metadati in chiaro', async () => { if (nome.startsWith('RC4 4') || nome === 'RC4 128') return; await check(await pdfOpen(cifrato(nome, { meta: false }))); });
  test(nome + ': oggetti compressi', async () => check(await pdfOpen(cifrato(nome, { pack: true }))));
  test(nome + ': file riparato', async () => { const d = await pdfOpen(bytes(latin(cifrato(nome, { pack: true })).replace(/startxref\n\d+/, 'startxref\n1'))); await check(d); });
}
test('modifica permessa', async () => eq((await pdfOpen(cifrato('AES 128', { P: -4 }))).may.edit, true));
test('password con lettere accentate', async () => { await check(await pdfOpen(cifrato('AES 256', { user: 'perché' }), { password: 'perché' })); await check(await pdfOpen(cifrato('RC4 128', { user: 'perché' }), { password: 'perché' })); });
test('cifratura di altri', () => rejects(pdfOpen(bytes(latin(cifrato('RC4 128')).replace('/Filter/Standard', '/Filter/Altro\x20\x20\x20'))), 'cifratura-non-disponibile'));
test('senza crypto.subtle', async () => {
  const c = Object.getOwnPropertyDescriptor(globalThis, 'crypto'); Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  try { await rejects(pdfOpen(cifrato('AES 128')), 'cifratura-non-disponibile'); await check(await pdfOpen(cifrato('RC4 128'))); eq((await pdfOpen(makePdf({ 1: '<</Type/Catalog/Pages 2 0 R>>', 2: '<</Type/Pages/Kids[3 0 R]>>', 3: '<</Type/Page>>' }))).pages.length, 1); }
  finally { Object.defineProperty(globalThis, 'crypto', c); }
});
test('lettere che la password vecchia non sa scrivere non si troncano', () => rejects(pdfOpen(cifrato('RC4 128', { user: 'AB' }), { password: 'Łɂ' }), 'password-sbagliata'));
test('password con segni composti: vale la forma normale', async () => { await check(await pdfOpen(cifrato('AES 256', { user: 'fi' }), { password: 'ﬁ' })); });
test('permessi cambiati a mano: valgono quelli cifrati', async () => { eq((await pdfOpen(cifrato('AES 256', { P: -44 | 8, perms: -44 & ~8 }))).may.edit, false); eq((await pdfOpen(cifrato('AES 256', { P: -44 & ~8, perms: -44 | 8 }))).may.edit, true); });
test('cifratura che punta a un oggetto assente: avviso', async () => { const d = await pdfOpen(makePdf({ 1: '<</Type/Catalog/Pages 2 0 R>>', 2: '<</Type/Pages/Kids[3 0 R]/Count 1>>', 3: '<</Type/Page>>' }, { trailer: '/Root 1 0 R/Encrypt 77 0 R' })); ok(d.warnings.some(w => w.code === 'cifratura-illeggibile')); });
test('metodo di cifratura sconosciuto: lo si dice', () => rejects(pdfOpen(bytes(latin(cifrato('AES 128')).replace('/CFM/AESV2', '/CFM/AESV9'))), 'cifratura-non-disponibile'));
await run('Password');
