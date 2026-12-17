// Genera piccoli PDF nostri, ciascuno con un solo difetto voluto, e l'elenco dei risultati attesi.
//   node ufficio/prove/pdf-strani/genera.mjs CARTELLA
// Scrive in CARTELLA i PDF e elenco.json. Non ha dipendenze e non legge file di altri.
// Le coordinate dei pixel attesi sono in punti PDF (origine in basso a sinistra), pagina di 200 x 200.
// «avviso» vale true quando si perde qualcosa e l'utente lo deve sapere; una riparazione senza perdite non lo è.
// Il perché di ogni caso è in ufficio/studio-pdf-strani.md.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const cartella = process.argv[2];
if (!cartella) {
  console.error('Uso: node genera.mjs CARTELLA');
  process.exit(1);
}

// ---------- Mattoni ----------

const B = x => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x));
const unisci = (...p) => Buffer.concat(p.map(B));
const u16 = n => [(n >> 8) & 255, n & 255];
const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ripeti = (s, n) => Array(n).fill(s).join('');

const VERDE = [0, 153, 0], ROSSO = [255, 0, 0], BIANCO = [255, 255, 255], NERO = [0, 0, 0], BLU = [0, 0, 255];
// Il segno di riuscita: un quadrato verde da (20,20) a (80,80).
const SEGNO = '0 0.6 0 rg 20 20 60 60 re f\n';
const pixel = (x, y, colore, pagina = 1) => ({ pagina, x, y, colore });
const SEGNO_OK = pixel(50, 50, VERDE);

/** Flusso: `dict` è il testo fra << e >>; `length` sostituisce la lunghezza vera. */
const flusso = (dati, dict = '', { length, fine = '\nendstream' } = {}) =>
  unisci(`<< ${dict} /Length ${length ?? B(dati).length} >>\nstream\n`, dati, fine);

/**
 * Monta un PDF. `ogg` è {numero: corpo}. Opzioni: prefisso, testata, base (aggiunta agli offset),
 * sposta (errore sugli offset), xref(offsets) per scrivere una tabella propria, trailer, startxref, coda.
 */
function monta(ogg, o = {}) {
  const pezzi = [B(o.prefisso ?? ''), B(o.testata ?? '%PDF-1.7\n%\xE2\xE3\xCF\xD3\n')];
  let pos = pezzi[0].length + pezzi[1].length;
  const off = {}, base = o.base ?? 0;
  for (const [n, corpo] of Object.entries(ogg)) {
    off[n] = pos - base + (o.sposta ?? 0);
    const b = unisci(`${n} 0 obj\n`, corpo, o.senzaEndobj ? '\n' : '\nendobj\n');
    pezzi.push(b);
    pos += b.length;
  }
  const max = Math.max(...Object.keys(ogg).map(Number)) + 1;
  const riga = n => (off[n] === undefined ? '0000000000 65535 f \n' : `${String(off[n]).padStart(10, '0')} 00000 n \n`);
  const tabella = o.xref ? o.xref(off, max, riga)
    : `xref\n0 ${max}\n` + Array.from({ length: max }, (_, n) => riga(n)).join('');
  const inizio = pos - base;
  pezzi.push(B(tabella));
  pezzi.push(B(o.trailer ?? `trailer\n<< /Size ${max} /Root 1 0 R ${o.extra ?? ''} >>\n`));
  pezzi.push(B(o.coda ?? `startxref\n${o.startxref ?? inizio}\n%%EOF\n`));
  const buf = Buffer.concat(pezzi);
  buf.posizioni = off;
  buf.inizioXref = inizio;
  return buf;
}

/** Documento di una pagina: oggetti 1 catalogo, 2 pagine, 3 pagina, 4 contenuto, poi gli altri. */
function pagina(contenuto, { risorse = '', chiavi = '', altri = {}, catalogo = '' } = {}) {
  return {
    1: `<< /Type /Catalog /Pages 2 0 R ${catalogo} >>`,
    2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << ${risorse} >> ${chiavi} >>`,
    4: Buffer.isBuffer(contenuto) ? contenuto : flusso(contenuto),
    ...altri,
  };
}

/** Più pagine: ciascuna con il segno; restituisce gli oggetti. Pagine 3,5,7... contenuti 4,6,8... */
function pagine(n, kids, count = n) {
  const o = { 1: '<< /Type /Catalog /Pages 2 0 R >>' };
  o[2] = `<< /Type /Pages /Kids [${kids ?? Array.from({ length: n }, (_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${count} >>`;
  for (let i = 0; i < n; i++) {
    o[3 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> /Contents ${4 + 2 * i} 0 R >>`;
    o[4 + 2 * i] = flusso(SEGNO);
  }
  return o;
}

// ---------- Codificatori ----------

const a85 = dati => {
  let s = '';
  const d = B(dati);
  for (let i = 0; i < d.length; i += 4) {
    const n = Math.min(4, d.length - i);
    let t = 0;
    for (let k = 0; k < 4; k++) t = t * 256 + (d[i + k] ?? 0);
    const c = [];
    for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(33 + (t % 85))); t = Math.floor(t / 85); }
    s += t === 0 && n === 4 && c.join('') === '!!!!!' ? 'z' : c.slice(0, n + 1).join('');
  }
  return s;
};

function bit(stringhe) {
  const s = stringhe.join('');
  const out = [];
  for (let i = 0; i < s.length; i += 8) out.push(parseInt(s.slice(i, i + 8).padEnd(8, '0'), 2));
  return Buffer.from(out);
}

/** LZW di soli codici letterali, con dizionario che cresce: serve a far scattare il cambio di larghezza. */
function lzw(dati, { early = 1, eod = true } = {}) {
  const out = [];
  let larg = 9, prossimo = 258, primo = true;
  const metti = c => out.push(c.toString(2).padStart(larg, '0'));
  metti(256);
  for (const b of B(dati)) {
    metti(b);
    if (!primo) prossimo++;
    primo = false;
    if (prossimo + early >= 1 << larg && larg < 12) larg++;
    if (prossimo >= 4090) { metti(256); larg = 9; prossimo = 258; primo = true; }
  }
  if (eod) metti(257);
  return bit(out);
}

/** CCITT G4, 64 colonne: banda nera da 16 a 48 su ogni riga. */
const RIGA1 = '001' + '101010' + '000001101010' + '1', RIGHE = '111';
const ccitt = righe => bit([RIGA1, ...Array(righe - 1).fill(RIGHE)]);

/** JPEG a blocchi uniformi (solo DC): `blocchi[c]` è la lista dei valori del componente c, in ordine di blocco. */
function jpeg(w, h, blocchi, { adobe = null, altezza = h, exif = false } = {}) {
  const nc = blocchi.length;
  const seg = (m, d) => [255, m, ...u16(d.length + 2), ...d];
  const id = nc === 3 && adobe === null ? [1, 2, 3] : Array.from({ length: nc }, (_, i) => i + 1);
  const testa = [255, 0xd8];
  if (exif) testa.push(...seg(0xe1, [...B('Exif\0\0MM\0*'), ...u32(8), ...u16(1), ...u16(0x112), ...u16(3), ...u32(1), ...u16(6), 0, 0, ...u32(0)]));
  if (adobe !== null) testa.push(...seg(0xee, [...B('Adobe'), 0, 100, 0, 0, 0, 0, adobe]));
  testa.push(...seg(0xdb, [0, ...Array(64).fill(8)]));
  testa.push(...seg(0xc0, [8, ...u16(altezza), ...u16(w), nc, ...id.flatMap(i => [i, 0x11, 0])]));
  testa.push(...seg(0xc4, [0x00, 0, 0, 0, 10, ...Array(12).fill(0), 0, 1, 2, 3, 4, 5, 6, 7, 8, 9])); // DC: categorie 0-9 su 4 bit
  testa.push(...seg(0xc4, [0x10, 1, ...Array(15).fill(0), 0])); // AC: solo fine blocco, codice 0
  testa.push(...seg(0xda, [nc, ...id.flatMap(i => [i, 0]), 0, 63, 0]));
  const bits = [], prec = Array(nc).fill(0);
  for (let b = 0; b < blocchi[0].length; b++)
    for (let c = 0; c < nc; c++) {
      const dc = blocchi[c][b] - 128, d = dc - prec[c];
      prec[c] = dc;
      const cat = d ? Math.floor(Math.log2(Math.abs(d))) + 1 : 0;
      bits.push(cat.toString(2).padStart(4, '0'));
      if (cat) bits.push((d > 0 ? d : d + (1 << cat) - 1).toString(2).padStart(cat, '0'));
      bits.push('0');
    }
  const s = bits.join('');
  const dati = [...bit([s.padEnd(Math.ceil(s.length / 8) * 8, '1')])].flatMap(x => (x === 255 ? [255, 0] : [x]));
  const r = Buffer.from([...testa, ...dati, 255, 0xd9]);
  r.inizioDati = testa.length;
  return r;
}

// ---------- Caratteri nostri: A = quadrato pieno, B = metà bassa, C = metà alta ----------

const quadrato = (x0, y0, x1, y1) => [...u16(1), ...u16(x0), ...u16(y0), ...u16(x1), ...u16(y1), ...u16(3), ...u16(0),
  1, 1, 1, 1, ...u16(x0), ...u16(0), ...u16(x1 - x0), ...u16(0), ...u16(y0), ...u16(y1 - y0), ...u16(0), ...u16(y0 - y1)];

function cmapFmt4(coppie) {
  const seg = [...coppie, [0xffff, 0]], n = seg.length;
  const t = [...u16(n * 2), ...u16(0), ...u16(0), ...u16(0), ...seg.flatMap(([c]) => u16(c)), 0, 0,
    ...seg.flatMap(([c]) => u16(c)), ...seg.flatMap(([c, g]) => u16(c === 0xffff ? 1 : g - c)), ...seg.flatMap(() => u16(0))];
  return [...u16(4), ...u16(t.length + 6), ...u16(0), ...t];
}
const cmapFmt0 = coppie => {
  const a = Array(256).fill(0);
  for (const [c, g] of coppie) a[c] = g;
  return [...u16(0), ...u16(262), ...u16(0), ...a];
};
function cmap(tabelle) {
  let off = 4 + 8 * tabelle.length;
  const testa = [...u16(0), ...u16(tabelle.length)], corpi = [];
  for (const [p, e, t] of tabelle) { testa.push(...u16(p), ...u16(e), ...u32(off)); corpi.push(...t); off += t.length; }
  return [...testa, ...corpi];
}
const ABC = [[65, 1], [66, 2], [67, 3]];

function truetype({ cmap: cm = cmap([[3, 1, cmapFmt4(ABC)]]), circolare = false, locaCorta = false, togli = [], post = false } = {}) {
  const glifi = [[], quadrato(0, 0, 1000, 1000), quadrato(0, 0, 1000, 500),
    [...u16(0xffff), ...u16(0), ...u16(500), ...u16(1000), ...u16(1000), ...u16(0x0003), ...u16(circolare ? 3 : 2), ...u16(0), ...u16(500)]]
    .map(g => [...g, ...Array((4 - (g.length % 4)) % 4).fill(0)]);
  let p = 0;
  const loca = [0, ...glifi.map(g => (p += g.length))].flatMap(u32);
  const nomi = ['.notdef', 'A', 'B', 'C'];
  const tab = {
    cmap: cm, glyf: glifi.flat(), loca,
    head: [...u32(0x10000), ...u32(0x10000), ...u32(0), ...u32(0x5f0f3cf5), ...u16(0), ...u16(1000), ...Array(16).fill(0),
      ...u16(0), ...u16(0), ...u16(1000), ...u16(1000), ...u16(0), ...u16(8), ...u16(2), ...u16(1), ...u16(0)],
    hhea: [...u32(0x10000), ...u16(1000), ...u16(0), ...u16(0), ...u16(1000), ...Array(22).fill(0), ...u16(4)],
    hmtx: glifi.flatMap(() => [...u16(1000), ...u16(0)]),
    maxp: [...u32(0x10000), ...u16(4), ...u16(4), ...u16(1), ...u16(4), ...u16(1), ...u16(2), ...Array(12).fill(0), ...u16(1), ...u16(1)],
    post: post ? [...u32(0x20000), ...Array(28).fill(0), ...u16(4), ...u16(0), ...u16(258), ...u16(259), ...u16(260), ...nomi.slice(1).flatMap(n => [n.length, ...B(n)])]
      : [...u32(0x30000), ...Array(28).fill(0)],
  };
  if (locaCorta) tab.locaDichiarata = tab.loca.length - 8;
  const dich = tab.locaDichiarata;
  delete tab.locaDichiarata;
  for (const t of togli) delete tab[t];
  if (!tab.cmap) delete tab.cmap;
  const nomiTab = Object.keys(tab).sort();
  let off = 12 + 16 * nomiTab.length;
  const dir = [...u32(0x10000), ...u16(nomiTab.length), ...u16(0), ...u16(0), ...u16(0)], corpi = [];
  for (const t of nomiTab) {
    const d = tab[t];
    const som = [...d, 0, 0, 0].slice(0, Math.ceil(d.length / 4) * 4).reduce((a, b, i) => (a + b * 2 ** (8 * (3 - (i % 4)))) % 2 ** 32, 0);
    dir.push(...B(t), ...u32(som), ...u32(off), ...u32(t === 'loca' && dich ? dich : d.length));
    corpi.push(...d, ...Array((4 - (d.length % 4)) % 4).fill(0));
    if (t === 'loca' && dich) corpi.push(0, 0, 0, 0); // spazio libero: la tabella vera è intera e si può recuperare
    off = 12 + 16 * nomiTab.length + corpi.length;
  }
  return Buffer.from([...dir, ...corpi]);
}

const FONT_TT = (file, { flags = 32, enc = '/Encoding /WinAnsiEncoding', widths = '/FirstChar 65 /LastChar 67 /Widths [1000 1000 1000]', uni = '' } = {}) => ({
  5: `<< /Type /Font /Subtype /TrueType /BaseFont /AAAAAA+Prova ${widths} /FontDescriptor 6 0 R ${enc} ${uni} >>`,
  6: `<< /Type /FontDescriptor /FontName /AAAAAA+Prova /Flags ${flags} /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 1000 /Descent 0 /CapHeight 1000 /StemV 100 /FontFile2 7 0 R >>`,
  7: flusso(file, `/Length1 ${file.length}`),
});

const num = n => [28, ...u16(n)]; // intero corto del CFF
const off5 = n => [29, ...u32(n)]; // intero lungo, di dimensione fissa
const indice = voci => {
  if (!voci.length) return [0, 0];
  let p = 1;
  return [...u16(voci.length), 2, ...u16(1), ...voci.flatMap(v => u16((p += v.length))), ...voci.flat()];
};
function cff({ spazzatura = 0 } = {}) {
  const A = [...num(0), ...num(0), 21, ...num(1000), ...num(1000), ...num(-1000), 6, 14];
  const Bb = [...num(0), ...num(0), 21, ...num(1000), ...num(500), ...num(-1000), 6, 14];
  const cs = indice([[14], A, Bb]), priv = [...num(1000), 20], charset = [0, ...u16(34), ...u16(35)];
  const testa = [1, 0, 4, 2, ...indice([[...B('Prova')]])];
  const coda = [...indice([]), ...indice([])]; // stringhe e subroutine globali, vuote
  const topLen = 5 + 1 + 5 + 1 + 10 + 1 + 2 + 1 + 4;
  const base = testa.length + topLen + coda.length;
  const top = [...off5(base), 15, ...off5(base + charset.length), 17, ...off5(priv.length), ...off5(base + charset.length + cs.length), 18];
  return Buffer.from([...Array(spazzatura).fill(0), ...testa, ...indice([top]), ...coda, ...charset, ...cs, ...priv]);
}

function cifraT1(dati, r) {
  const out = [];
  for (const b of dati) { const c = b ^ (r >> 8); r = ((c + r) * 52845 + 22719) & 0xffff; out.push(c); }
  return out;
}
function type1() {
  const n = v => (v >= -107 && v <= 107 ? [v + 139] : [255, ...u32(v)]);
  const g = h => [...n(0), ...n(1000), 13, ...n(0), ...n(0), 21, ...n(1000), 6, ...n(h), 7, ...n(-1000), 6, 9, 14];
  const cs = (nome, c) => { const x = cifraT1([0, 0, 0, 0, ...c], 4330); return unisci(`/${nome} ${x.length} RD `, x, ' ND\n'); };
  const chiaro = B('%!PS-AdobeFont-1.0: Prova 001.000\n11 dict begin\n/FontInfo 1 dict dup begin end readonly def\n/FontName /Prova def\n/PaintType 0 def\n/FontType 1 def\n'
    + '/FontMatrix [0.001 0 0 0.001 0 0] readonly def\n/Encoding StandardEncoding def\n/FontBBox {0 0 1000 1000} readonly def\ncurrentdict end\ncurrentfile eexec\n');
  const privato = unisci('dup /Private 8 dict dup begin\n/RD {string currentfile exch readstring pop} executeonly def\n/ND {noaccess def} executeonly def\n/NP {noaccess put} executeonly def\n'
    + '/BlueValues [] def\n/MinFeature {16 16} def\n/password 5839 def\n/lenIV 4 def\n2 index /CharStrings 3 dict dup begin\n',
    cs('.notdef', [...n(0), ...n(1000), 13, 14]), cs('A', g(1000)), cs('B', g(500)), 'end\nend\nreadonly put\nnoaccess put\ndup/FontName get exch definefont pop\nmark currentfile closefile\n');
  const cifrato = B(cifraT1([1, 2, 3, 4, ...privato], 55665));
  const zeri = B(ripeti('0'.repeat(64) + '\n', 8) + 'cleartomark\n');
  return { dati: unisci(chiaro, cifrato, zeri), l1: chiaro.length, l2: cifrato.length, l3: zeri.length };
}

const testoFont = (s, corpo = 60) => `0 g BT /F1 ${corpo} Tf 20 100 Td ${s} Tj ET\n`;
const A_OK = [pixel(50, 145, NERO), pixel(50, 115, NERO)], B_OK = [pixel(110, 115, NERO), pixel(110, 145, BIANCO)];
const RF = '/Font << /F1 5 0 R >>';

// ---------- Cifratura ----------

const md5 = (...p) => crypto.createHash('md5').update(unisci(...p)).digest();
const sha = (n, d) => crypto.createHash('sha' + n).update(d).digest();
function rc4(chiave, dati) {
  const s = Array.from({ length: 256 }, (_, i) => i), out = Buffer.from(dati);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + chiave[i % chiave.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  for (let k = 0, i = 0, j = 0; k < out.length; k++) { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; out[k] ^= s[(s[i] + s[j]) & 255]; }
  return out;
}
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
const ID = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
const esa = b => `<${Buffer.from(b).toString('hex')}>`;
const aes = (bitAes, chiave, iv, dati, pad = true) => {
  const c = crypto.createCipheriv(`aes-${bitAes}-cbc`, chiave, iv).setAutoPadding(pad);
  return Buffer.concat([c.update(dati), c.final()]);
};

/** Cifra gli oggetti 4 e seguenti che sono flussi semplici: `contenuti` = {num: dati}. */
function cifrato(tipo, utente) {
  const riemp = p => unisci(p, PAD).subarray(0, 32);
  const P = -44, n = tipo === 'rc4-40' ? 5 : 16, r = tipo === 'rc4-40' ? 2 : 4;
  let enc, chiave, cifra;
  if (tipo === 'aes256') {
    const hash = (pw, sale) => { // algoritmo 2.B della ISO 32000-2
      let k = sha(256, unisci(pw, sale)), e = Buffer.from([0]);
      for (let i = 0; i < 64 || e[e.length - 1] > i - 32; i++) {
        const k1 = Buffer.concat(Array(64).fill(unisci(pw, k)));
        e = aes(128, k.subarray(0, 16), k.subarray(16, 32), k1, false);
        k = sha([256, 384, 512][e.subarray(0, 16).reduce((a, b) => a + b, 0) % 3], e);
      }
      return k.subarray(0, 32);
    };
    chiave = sha(256, B('chiave fissa per prove ripetibili'));
    const sv = B('salevali'), sk = B('salechia');
    const U = unisci(hash(B(utente), sv), sv, sk), UE = aes(256, hash(B(utente), sk), Buffer.alloc(16), chiave, false);
    enc = `<< /Filter /Standard /V 5 /R 6 /Length 256 /P ${P} /U ${esa(U)} /UE ${esa(UE)} /O ${esa(Buffer.alloc(48))} /OE ${esa(Buffer.alloc(32))} /Perms ${esa(Buffer.alloc(16))} `
      + '/CF << /StdCF << /CFM /AESV2 /AuthEvent /DocOpen /Length 32 >> >> /StmF /StdCF /StrF /StdCF >>';
    cifra = (_, d) => { const iv = md5(d); return unisci(iv, aes(256, chiave, iv, B(d))); };
  } else {
    let k = md5(riemp(utente && 'proprietario'));
    if (r > 2) for (let i = 0; i < 50; i++) k = md5(k);
    let O = rc4(k.subarray(0, n), riemp(utente)); // k viene dalla password del proprietario
    if (r > 2) for (let i = 1; i < 20; i++) O = rc4(k.subarray(0, n).map(x => x ^ i), O);
    const p4 = Buffer.alloc(4);
    p4.writeInt32LE(P);
    chiave = md5(riemp(utente), O, p4, ID);
    if (r > 2) for (let i = 0; i < 50; i++) chiave = md5(chiave.subarray(0, n));
    chiave = chiave.subarray(0, n);
    let U = r > 2 ? rc4(chiave, md5(PAD, ID)) : rc4(chiave, PAD);
    if (r > 2) { for (let i = 1; i < 20; i++) U = rc4(chiave.map(x => x ^ i), U); U = unisci(U, Buffer.alloc(16)); }
    enc = r === 2 ? `<< /Filter /Standard /V 1 /R 2 /P ${P} /O ${esa(O)} /U ${esa(U)} >>`
      : `<< /Filter /Standard /V 4 /R 4 /Length 128 /P ${P} /O ${esa(O)} /U ${esa(U)} /CF << /StdCF << /CFM /AESV2 /AuthEvent /DocOpen /Length 16 >> >> /StmF /StdCF /StrF /StdCF >>`;
    cifra = (num, d) => {
      const ko = md5(chiave, [num & 255, (num >> 8) & 255, 0, 0, 0], r === 4 ? B('sAlT') : []).subarray(0, Math.min(n + 5, 16));
      if (r === 2) return rc4(ko, B(d));
      const iv = md5(d);
      return unisci(iv, aes(128, ko, iv, B(d)));
    };
  }
  const o = pagina(flusso(cifra(4, SEGNO)), { altri: { 9: enc } });
  return monta(o, { extra: `/Encrypt 9 0 R /ID [${esa(ID)} ${esa(ID)}]` });
}

// ---------- Flussi xref e oggetti compressi ----------

/** Documento con catalogo, pagine e pagina dentro un flusso di oggetti (num. 5) e xref a flusso (num. 6). */
function compresso({ indiceSbagliato = false, xrefRovinata = false, w = '[1 2 1]', size = 7, index = '' } = {}) {
  const dentro = [pagina('')[1], pagina('')[2], pagina('')[3]];
  let p = 0;
  const testa = dentro.map((d, i) => { const s = `${i + 1} ${p}`; p += d.length + 1; return s; }).join(' ') + '\n';
  const objstm = flusso(zlib.deflateSync(B(testa + dentro.join('\n') + '\n')), `/Type /ObjStm /N 3 /First ${testa.length} /Filter /FlateDecode`);
  const parti = [B('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n')], off = {};
  let pos = parti[0].length;
  for (const [n, c] of [[4, flusso(SEGNO)], [5, objstm]]) {
    off[n] = pos;
    parti.push(unisci(`${n} 0 obj\n`, c, '\nendobj\n'));
    pos += parti.at(-1).length;
  }
  off[6] = pos;
  const idx = i => (indiceSbagliato ? 0 : i);
  const righe = [[0, 0, 255], [2, 5, idx(0)], [2, 5, idx(1)], [2, 5, idx(2)], [1, off[4], 0], [1, off[5], 0], [1, off[6], 0]]
    .map(([t, a, b]) => [t, ...u16(a), b]);
  let prec = [0, 0, 0, 0];
  const pred = righe.flatMap(r => { const x = [2, ...r.map((v, i) => (v - prec[i]) & 255)]; prec = r; return x; });
  let dati = zlib.deflateSync(Buffer.from(pred));
  if (xrefRovinata) dati = B(dati.map((x, i) => (i > 4 ? x ^ 0x5a : x)));
  parti.push(unisci('6 0 obj\n', flusso(dati, `/Type /XRef /Size ${size} ${index} /W ${w} /Root 1 0 R /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 4 >>`),
    `\nendobj\nstartxref\n${off[6]}\n%%EOF\n`));
  return Buffer.concat(parti);
}

function ibrida() {
  // Il contenuto (4) è nella tabella; la pagina (3) è compressa nel 5 e si trova solo tramite /XRefStm.
  const p3 = pagina('')[3];
  const o = { 1: pagina('')[1], 2: pagina('')[2], 4: flusso(SEGNO), 5: flusso(`3 0\n${p3}`, '/Type /ObjStm /N 1 /First 4') };
  const primo = monta(o, { xref: () => '', trailer: '', coda: '' });
  const pos6 = primo.length;
  const righe = Buffer.from([2, ...u16(5), 0, 1, ...u16(primo.posizioni[5]), 0, 1, ...u16(pos6), 0]);
  const s6 = unisci('6 0 obj\n', flusso(righe, '/Type /XRef /Size 7 /Index [3 1 5 2] /W [1 2 1]'), '\nendobj\n');
  const r = n => `${String(primo.posizioni[n]).padStart(10, '0')} 00000 n \n`;
  const libera = '0000000000 00000 f \n';
  return unisci(primo, s6, `xref\n0 7\n0000000000 65535 f \n${r(1)}${r(2)}${libera}${r(4)}${libera}${libera}`
    + `trailer\n<< /Size 7 /Root 1 0 R /XRefStm ${pos6} >>\nstartxref\n${pos6 + s6.length}\n%%EOF\n`);
}

function incrementale({ rompi = false } = {}) {
  const prima = monta(pagina('1 0 0 rg 20 20 60 60 re f\n'));
  const pos = prima.length, nuovo = unisci('4 0 obj\n', flusso(SEGNO), '\nendobj\n');
  return unisci(prima, nuovo, `xref\n4 1\n${String(pos).padStart(10, '0')} 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R /Prev ${prima.inizioXref} >>\nstartxref\n${rompi ? 3 : pos + nuovo.length}\n%%EOF\n`);
}

// ---------- Casi ----------

const casi = [];
/** file, area, difetto, riferimento in pdf.js, tappa, atteso, dati, controllo del difetto sui byte. */
function caso(file, area, difetto, rif, tappa, atteso, dati, controlla) {
  casi.push({ file: file + '.pdf', area, difetto, riferimento: rif, tappa, atteso: { esito: 'apre', pagine: 1, avviso: false, pixel: [SEGNO_OK], ...atteso }, dati: B(dati), controlla });
}
const c = (b, re) => re.test(b.toString('latin1'));
const semplice = pagina(SEGNO);
const lunghezza = v => pagina(flusso(SEGNO, '', { length: v }));
const immagine = (dati, dict) => pagina('q 160 0 0 160 20 20 cm /I Do Q\n', { risorse: '/XObject << /I 5 0 R >>', altri: { 5: flusso(dati, `/Type /XObject /Subtype /Image ${dict}`) } });
const flate = dati => zlib.deflateSync(B(dati));
const contenutoFlate = dati => pagina(flusso(dati, '/Filter /FlateDecode'));

// Struttura
caso('controllo-sano', 'struttura', 'nessuno: file di confronto', '', 1, {}, monta(semplice), b => c(b, /^%PDF-1\.7/));
caso('testata-dopo-spazzatura', 'struttura', '40 byte prima di %PDF; offset contati da %PDF', 'document.js checkHeader', 1, {}, monta(semplice, { prefisso: 'x'.repeat(39) + '\n', base: 40 }), b => b.indexOf('%PDF') === 40);
caso('testata-dopo-spazzatura-offset-assoluti', 'struttura', '40 byte prima di %PDF; offset contati dall’inizio del file', 'document.js checkHeader, xref.js indexObjects', 1, {}, monta(semplice, { prefisso: 'x'.repeat(39) + '\n' }), b => b.indexOf('%PDF') === 40);
caso('testata-mancante', 'struttura', 'manca %PDF', 'document.js checkHeader', 1, {}, monta(semplice, { testata: '% documento\n' }), b => !c(b, /%PDF/));
caso('startxref-errato', 'struttura', 'startxref punta nel mezzo di un oggetto', 'xref.js readXRef, indexObjects', 1, {}, monta(semplice, { startxref: 25 }), b => c(b, /startxref\n25\n/));
caso('startxref-mancante', 'struttura', 'mancano startxref e %%EOF', 'issue 15590', 1, {}, monta(semplice, { coda: '' }), b => !c(b, /startxref|%%EOF/));
caso('xref-offset-sbagliati', 'struttura', 'ogni offset della tabella è spostato di 7 byte', 'xref.js fetchUncompressed, pdf_manager.js initDocument', 1, {}, monta(semplice, { sposta: 7 }), b => { const o = +/\n(\d{10}) 00000 n/.exec(b.toString('latin1'))[1]; return b.subarray(o, o + 7).toString() !== '1 0 obj'; });
caso('xref-parte-da-1', 'struttura', 'la tabella dichiara «1 5» ma la prima riga è quella dell’oggetto 0', 'issue 3248, 7229', 1, {}, monta(semplice, { xref: (o, m, r) => `xref\n1 ${m}\n` + Array.from({ length: m }, (_, n) => r(n)).join('') }), b => c(b, /xref\n1 5\n0000000000 65535 f/));
caso('xref-righe-corte', 'struttura', 'righe della tabella di 19 byte invece di 20', 'xref.js readXRefTable', 1, {}, monta(semplice, { xref: (o, m, r) => `xref\n0 ${m}\n` + Array.from({ length: m }, (_, n) => r(n).replace(' \n', '\n')).join('') }), b => c(b, /\d{10} 00000 n\n/));
caso('xref-prev-circolare', 'struttura', '/Prev punta alla stessa tabella', 'bug 1393476', 1, {}, (() => { const p = monta(semplice).inizioXref; return monta(semplice, { extra: `/Prev ${p}` }); })(), b => c(b, /\/Prev (\d+)[^]*startxref\n\1\n/));
caso('xref-flusso-conforme', 'struttura', 'nessuno: xref a flusso, predittore PNG e oggetti compressi', 'xref.js readXRefStream', 1, {}, compresso(), b => c(b, /\/ObjStm[^]*\/XRef/));
caso('xref-flusso-indici-errati', 'struttura', 'l’indice dentro il flusso di oggetti è sempre 0', 'bug 1978317', 1, {}, compresso({ indiceSbagliato: true }), b => c(b, /\/ObjStm/) && !b.equals(compresso()));
caso('xref-flusso-rovinato', 'struttura', 'dati della xref a flusso illeggibili; catalogo e pagine sono in un flusso di oggetti', 'xref.js indexObjects (pdf.js non ricostruisce da ObjStm)', 1, { avviso: true }, compresso({ xrefRovinata: true }), b => { const i = b.indexOf('/XRef'), s = b.indexOf('stream\n', i) + 7; try { zlib.inflateSync(b.subarray(s)); return false; } catch { return true; } });
caso('xref-flusso-w-assurdo', 'ostili', '/W [0 0 0] e /Size 2000000000: le voci non consumano byte', 'issue 14303', 1, { avviso: true }, compresso({ w: '[0 0 0]', size: 2000000000 }), b => c(b, /\/W \[0 0 0\]/));
caso('xref-ibrida', 'struttura', 'la pagina si trova solo tramite /XRefStm; nella tabella risulta libera', 'xref.js readXRef (pdf.js non la apre: la voce libera nasconde quella di XRefStm)', 1, {}, ibrida(), b => c(b, /\/XRefStm \d+/));
caso('aggiornamento-incrementale', 'struttura', 'nessuno: il contenuto rosso è sostituito da quello verde in un aggiornamento', 'xref.js readXRef', 1, {}, incrementale(), b => c(b, /%%EOF[^]*%%EOF/));
caso('aggiornamento-startxref-errato', 'struttura', 'come sopra, ma startxref finale è sbagliato: vale l’ultima definizione', 'xref.js indexObjects', 1, {}, incrementale({ rompi: true }), b => c(b, /startxref\n3\n%%EOF\n$/));
caso('oggetti-mancanti', 'struttura', 'la pagina usa un’immagine e un font che non esistono', 'xref.js fetch, issue 19510', 1, { avviso: true }, monta(pagina('/I Do BT /F1 20 Tf 20 150 Td (A) Tj ET ' + SEGNO, { risorse: '/XObject << /I 50 0 R >> /Font << /F1 51 0 R >>' })), b => !c(b, /\n50 0 obj/));
caso('length-zero', 'struttura', '/Length 0 su un flusso pieno', 'parser.js makeStream', 1, {}, monta(lunghezza(0)), b => c(b, /\/Length 0 >>/));
caso('length-corta', 'struttura', '/Length più corta del vero', 'parser.js makeStream', 1, {}, monta(lunghezza(9)), b => c(b, /\/Length 9 >>/));
caso('length-lunga', 'struttura', '/Length oltre la fine del file', 'parser.js #findStreamLength', 1, {}, monta(lunghezza(99999)), b => c(b, /\/Length 99999/));
caso('length-riferimento-mancante', 'struttura', '/Length è un riferimento a un oggetto assente', 'issue1293', 1, {}, monta(lunghezza('60 0 R')), b => c(b, /\/Length 60 0 R/));
caso('endstream-storpiato', 'struttura', '«endsteam» e /Length sbagliata', 'issue 18122', 1, {}, monta(pagina(flusso(SEGNO, '', { length: 3, fine: '\nendsteam' }))), b => c(b, /endsteam/));
caso('endobj-mancanti', 'struttura', 'nessun endobj e startxref sbagliato', 'issue 9105', 1, {}, monta(semplice, { senzaEndobj: true, startxref: 0 }), b => !c(b, /endobj/));
caso('troncato-senza-trailer', 'struttura', 'file di 3 pagine tagliato dentro la terza: mancano xref e trailer', 'xref.js indexObjects (pdf.js rifiuta)', 1, { pagine: 3, avviso: true, pixel: [SEGNO_OK, pixel(50, 50, VERDE, 2)] }, (() => { const b = monta(pagine(3)); return b.subarray(0, b.posizioni[8] + 45); })(), b => !c(b, /trailer/));
caso('oggetto-circolare', 'struttura', 'un oggetto è un riferimento a sé stesso', 'xref.js fetch (CIRCULAR_REF)', 1, {}, monta(pagina(SEGNO, { chiavi: '/Rotate 5 0 R', altri: { 5: '5 0 R' } })), b => c(b, /5 0 obj\n5 0 R/));
caso('pagine-circolari', 'struttura', '/Kids contiene il nodo stesso', 'catalog.js getPageDict, getAllPageDicts', 1, { avviso: true }, monta(pagine(1, '3 0 R 2 0 R', 2)), b => c(b, /2 0 obj\n<< \/Type \/Pages \/Kids \[3 0 R 2 0 R\]/));
caso('pagine-count-errato', 'struttura', '/Count dice 99 ma le pagine sono 2', 'document.js checkLastPage', 1, { pagine: 2, pixel: [SEGNO_OK, pixel(50, 50, VERDE, 2)] }, monta(pagine(2, undefined, 99)), b => c(b, /\/Count 99/));
caso('pagina-mancante', 'struttura', 'la seconda di 3 pagine punta a un oggetto assente', 'issue 22011', 1, { pagine: 3, avviso: true, pixel: [SEGNO_OK, pixel(50, 50, VERDE, 3)] }, (() => { const o = pagine(3); delete o[5]; return monta(o); })(), b => c(b, /5 0 R/) && !c(b, /\n5 0 obj/));
caso('pagina-dentro-kids', 'struttura', 'il dizionario della pagina è scritto direttamente in /Kids', 'issue 9540', 1, {}, monta({ 1: semplice[1], 2: `<< /Type /Pages /Count 1 /Kids [${semplice[3]}] >>`, 4: semplice[4] }), b => c(b, /\/Kids \[<</));
caso('pagina-senza-type', 'struttura', 'la pagina non ha /Type', 'catalog.js getPageDict', 1, {}, monta({ ...semplice, 3: semplice[3].replace('/Type /Page ', '') }), b => !c(b, /\/Type \/Page /));
caso('mediabox-mancante', 'struttura', 'nessuna /MediaBox: vale 612 x 792', 'document.js mediaBox', 1, { dimensioni: [612, 792] }, monta({ ...semplice, 3: semplice[3].replace('/MediaBox [0 0 200 200]', '') }), b => !c(b, /MediaBox/));
caso('mediabox-rovesciata', 'struttura', '/MediaBox con gli angoli invertiti', 'document.js getBoundingBox', 1, { dimensioni: [200, 200] }, monta({ ...semplice, 3: semplice[3].replace('[0 0 200 200]', '[200 200 0 0]') }), b => c(b, /\[200 200 0 0\]/));

// Filtri
caso('flate-byte-in-coda', 'filtri', 'CR LF dopo i dati Flate, contati in /Length', 'flate_stream.js asyncGetBytes', 1, {}, monta(contenutoFlate(unisci(flate(SEGNO), '\r\n'))), b => c(b, /\r\n\nendstream/));
caso('flate-checksum-errato', 'filtri', 'ultimo byte di Adler-32 cambiato', 'flate_stream.js readBlock', 1, {}, monta(contenutoFlate((() => { const z = flate(SEGNO); z[z.length - 1] ^= 1; return z; })())), b => { const s = b.indexOf('stream\n') + 7; try { zlib.inflateSync(b.subarray(s, b.indexOf('\nendstream'))); return false; } catch (e) { return /data check/.test(e.message); } });
const lungo = SEGNO + Array.from({ length: 4000 }, (_, i) => `0 ${(i * 7919) % 97} m ${(i * 31) % 89} 0 l n\n`).join('');
caso('flate-troncato', 'filtri', 'dati Flate tagliati a metà; il segno è all’inizio', 'issue 22044', 1, { avviso: true }, monta(contenutoFlate((z => z.subarray(0, z.length >> 1))(flate(lungo)))), b => { const s = b.indexOf('stream\n') + 7; try { zlib.inflateSync(b.subarray(s, b.indexOf('\nendstream'))); return false; } catch (e) { return /unexpected end/.test(e.message); } });
const grigio = (n, f) => Buffer.from(Array.from({ length: n * n }, (_, i) => f(i % n, Math.floor(i / n))));
const predetto = Buffer.concat(Array.from({ length: 12 }, () => Buffer.from([1, 0, ...Array(15).fill(0)])));
caso('predittore-righe-mancanti', 'filtri', 'immagine 16 x 16 con predittore PNG e solo 12 righe', 'predictor_stream.js readBlockPng, image.js createImageData', 1, { avviso: true, pixel: [pixel(100, 150, NERO)] }, monta(immagine(flate(predetto), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /FlateDecode /DecodeParms << /Predictor 15 /Columns 16 >>')), b => c(b, /\/Predictor 15/) && predetto.length === 12 * 17);
caso('lzw-earlychange-0', 'filtri', 'LZW con /EarlyChange 0', 'lzw_stream.js', 1, {}, monta(pagina(flusso(lzw(SEGNO + '%'.repeat(600) + '\n' + '0 0 1 rg 120 20 60 60 re f\n', { early: 0 }), '/Filter /LZWDecode /DecodeParms << /EarlyChange 0 >>'))), b => c(b, /\/EarlyChange 0/));
casi.at(-1).atteso.pixel.push(pixel(150, 50, BLU));
caso('lzw-senza-fine', 'filtri', 'LZW senza il codice di fine dati', 'lzw_stream.js readBits', 1, {}, monta(pagina(flusso(lzw(SEGNO, { eod: false }), '/Filter /LZWDecode'))), b => !b.includes(lzw(SEGNO)));
caso('ascii85-fine-tronca', 'filtri', 'ASCII85 con spazi in mezzo e fine «~» senza «>»', 'issue 11385', 1, {}, monta(pagina(flusso(a85(SEGNO).replace(/(.{10})/g, '$1\n ') + '~', '/Filter /ASCII85Decode'))), b => c(b, /~\nendstream/));
caso('filtri-in-fila', 'filtri', 'due filtri in fila e nomi abbreviati', 'parser.js filter', 1, {}, monta(pagina(flusso(a85(flate(SEGNO)) + '~>', '/Filter [/A85 /Fl]'))), b => c(b, /\[\/A85 \/Fl\]/));
const BANDA = [pixel(100, 170, NERO), pixel(40, 170, BIANCO)];
const dictCcitt = '/Width 64 /Height 64 /BitsPerComponent 1 /ColorSpace /DeviceGray';
caso('ccitt-troncato', 'filtri', 'CCITT G4 di 64 righe con dati per 40 e senza fine', 'issue 14305', 1, { avviso: true, pixel: BANDA }, monta(immagine(ccitt(40), `${dictCcitt} /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 64 /Rows 64 >>`)), b => c(b, /\/K -1/));
const segJ = (n, tipo, pag, d) => [...u32(n), tipo, 0, pag, ...u32(d.length), ...d];
const jbig2 = [...segJ(0, 48, 1, [...u32(64), ...u32(64), ...u32(0), ...u32(0), 0, 0, 0]),
  ...segJ(1, 38, 1, [...u32(64), ...u32(64), ...u32(0), ...u32(0), 0, 1, ...bit([RIGA1, ...Array(63).fill(RIGHE), '000000000001000000000001'])])];
caso('jbig2-con-testata-di-file', 'filtri', 'flusso JBIG2 che comincia con la testata del file autonomo, vietata nei PDF', 'jbig2_stream.js stripFileHeader', 1, { pixel: BANDA }, monta(immagine([0x97, 0x4a, 0x42, 0x32, 13, 10, 0x1a, 10, 1, ...u32(1), ...jbig2], `${dictCcitt} /Filter /JBIG2Decode`)), b => b.includes(Buffer.from([0x97, 0x4a, 0x42, 0x32])));
caso('jbig2-conforme', 'filtri', 'nessuno: regione generica MMR', 'jbig2_stream.js', 1, { pixel: BANDA }, monta(immagine(jbig2, `${dictCcitt} /Filter /JBIG2Decode`)), b => c(b, /JBIG2Decode/));

// Immagini
const quattro = v => Array(4).fill(v);
const rgbJ = (w, h, o) => jpeg(w, h, [quattro(255), quattro(0), quattro(0)], o); // rosso, se letto come RGB
const inverso = [255, 0, 0, 255].map(v => quattro(v)); // CMYK invertito di Adobe: ciano 0, magenta 1, giallo 1, nero 0
caso('jpeg-cmyk-adobe', 'immagini', 'JPEG CMYK con valori invertiti, marcatore Adobe e /Decode [1 0 ...]', 'jpg.js _isColorConversionNeeded, image.js decodeBuffer', 1, { pixel: [{ ...pixel(100, 100, [237, 28, 36]), tolleranza: 60 }] }, monta(immagine(jpeg(16, 16, inverso, { adobe: 0 }), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceCMYK /Decode [1 0 1 0 1 0 1 0] /Filter /DCTDecode')), b => c(b, /Adobe/));
// Chrome la disegna nera: nella tappa 1 ci si aspetta un segnaposto con avviso, il colore giusto solo con un decodificatore nostro.
caso('jpeg-cmyk-senza-decode', 'immagini', 'JPEG CMYK con marcatore Adobe e valori diretti, senza /Decode', 'jpg.js (nessuna inversione automatica nei PDF)', 2, { pixel: [{ ...pixel(100, 100, [237, 28, 36]), tolleranza: 60 }] }, monta(immagine(jpeg(16, 16, [0, 255, 255, 0].map(v => quattro(v)), { adobe: 0 }), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceCMYK /Filter /DCTDecode')), b => c(b, /Adobe/) && !c(b, /Decode \[/));
caso('jpeg-rgb-colortransform-0', 'immagini', 'JPEG a tre componenti già RGB, dichiarato solo da /ColorTransform 0', 'jpg.js canUseImageDecoder, _isColorConversionNeeded', 1, { pixel: [{ ...pixel(100, 100, ROSSO), tolleranza: 12 }] }, monta(immagine(rgbJ(16, 16), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /DCTDecode /DecodeParms << /ColorTransform 0 >>')), b => c(b, /\/ColorTransform 0/));
const grigiJ = jpeg(64, 64, [Array.from({ length: 64 }, (_, i) => (i % 2 ? 200 : 40))]);
caso('jpeg-troncato', 'immagini', 'JPEG tagliato a metà dei dati, senza fine immagine', 'issue 11052', 1, { avviso: true, pixel: [{ ...pixel(30, 170, [40, 40, 40]), tolleranza: 12 }] }, monta(immagine(grigiJ.subarray(0, grigiJ.inizioDati + ((grigiJ.length - grigiJ.inizioDati) >> 1)), '/Width 64 /Height 64 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /DCTDecode')), b => !b.includes(Buffer.from([255, 0xd9])));
const grigioJ = o => jpeg(16, 16, [quattro(40)], o);
caso('jpeg-dopo-spazzatura', 'immagini', '5 byte prima dell’inizio del JPEG', 'jpeg_stream.js #skipUselessBytes', 1, { pixel: [{ ...pixel(100, 100, [40, 40, 40]), tolleranza: 12 }] }, monta(immagine(unisci('\n\n\n\n\n', grigioJ()), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /DCTDecode')), b => c(b, /stream\n\n\n\n\n\n\xff\xd8/));
caso('jpeg-misure-diverse', 'immagini', 'il dizionario dice 32 x 32, il JPEG è 16 x 16', 'image.js PDFImage', 1, { pixel: [{ ...pixel(30, 30, [40, 40, 40]), tolleranza: 12 }, { ...pixel(170, 170, [40, 40, 40]), tolleranza: 12 }] }, monta(immagine(grigioJ(), '/Width 32 /Height 32 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /DCTDecode')), b => c(b, /\/Width 32/));
const duetoni = jpeg(16, 16, [[40, 40, 200, 200]], { exif: true });
caso('jpeg-exif-ruotato', 'immagini', 'JPEG con orientamento EXIF 6: nei PDF va ignorato', 'bug 1942064', 1, { pixel: [{ ...pixel(100, 150, [40, 40, 40]), tolleranza: 12 }, { ...pixel(100, 50, [200, 200, 200]), tolleranza: 12 }] }, monta(immagine(duetoni, '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /DCTDecode')), b => c(b, /Exif/));
caso('immagine-dati-corti', 'immagini', 'immagine 16 x 16 con dati per 8 righe', 'image.js createImageData (actualHeight)', 1, { avviso: true, pixel: [pixel(100, 150, NERO)] }, monta(immagine(Buffer.alloc(128), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceGray')), b => c(b, /\/Length 128/));
{
  const o = immagine(Buffer.alloc(256), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceGray /SMask 6 0 R');
  o[6] = flusso(grigio(16, x => (x < 8 ? 255 : 0)), '/Type /XObject /Subtype /Image /ColorSpace /DeviceGray /BitsPerComponent 8');
  caso('smask-senza-misure', 'immagini', 'la maschera sfumata non ha /Width e /Height', 'issue 19611', 1, { pixel: [pixel(60, 100, NERO), pixel(140, 100, BIANCO)] }, monta(o), b => (b.toString('latin1').match(/\/Width/g) ?? []).length === 1);
  const p = immagine(Buffer.alloc(256), '/Width 16 /Height 16 /BitsPerComponent 8 /ColorSpace /DeviceGray /SMask 6 0 R');
  p[6] = flusso(grigio(4, x => (x < 2 ? 255 : 0)), '/Type /XObject /Subtype /Image /Width 4 /Height 4 /ColorSpace /DeviceGray /BitsPerComponent 8');
  caso('smask-misure-diverse', 'immagini', 'nessuno: maschera 4 x 4 su immagine 16 x 16', 'image.js fillOpacity', 1, { pixel: [pixel(60, 100, NERO), pixel(140, 100, BIANCO)] }, monta(p), b => c(b, /\/Width 4/));
}
const inline = (dati, dict, coda = '\nEI') => pagina(unisciFlusso(unisci(`q 160 0 0 160 20 20 cm BI ${dict} ID `, dati, coda + ' Q\n')));
function unisciFlusso(b) { return flusso(b); }
{
  const d = Buffer.alloc(256);
  B(' EI \x80\x81').copy(d, 100);
  caso('inline-ei-nei-dati', 'immagini', '« EI » seguito da byte binari dentro i dati', 'issue 11124', 1, { pixel: [pixel(100, 30, NERO)] }, monta(inline(d, '/W 16 /H 16 /BPC 8 /CS /G')), b => c(b, / EI \x80/));
  const t = Buffer.alloc(256);
  B(' EI Q q 1 0 0 1 0 0 cm q Q q Q q Q q Q q Q q Q q Q q Q q Q q Q q Q q Q q Q q Q q Q ').copy(t, 100);
  caso('inline-ei-ingannevole', 'immagini', '« EI » seguito da operatori validi dentro i dati: solo la lunghezza calcolata è affidabile', 'parser.js findDefaultInlineStreamEnd (pdf.js sbaglia)', 1, { pixel: [pixel(100, 30, NERO)] }, monta(inline(t, '/W 16 /H 16 /BPC 8 /CS /G')), b => c(b, / EI Q q 1 0 0 1/));
  caso('inline-ei-attaccato', 'immagini', 'EI subito dopo i dati, senza spazio', 'issue 10388', 1, { pixel: [pixel(100, 30, NERO)] }, monta(inline(Buffer.alloc(256), '/W 16 /H 16 /BPC 8 /CS /G', 'EI')), b => c(b, /\0EI Q/));
}

// Caratteri
const font = (f, o, s = '(AB)') => pagina(testoFont(s), { risorse: RF, altri: FONT_TT(f, o) });
const AB = { testo: 'AB', pixel: [...A_OK, ...B_OK] };
caso('tt-conforme', 'caratteri', 'nessuno: TrueType con cmap (3,1)', 'fonts.js checkAndRepair', 1, AB, monta(font(truetype())), b => c(b, /cmap/));
caso('tt-senza-cmap', 'caratteri', 'TrueType senza cmap; i nomi sono nella tabella post', 'fonts.js readCmapTable, readPostScriptTable', 1, AB, monta(font(truetype({ togli: ['cmap'], post: true }))), b => !c(b, /cmap/));
caso('tt-simbolico-f000', 'caratteri', 'font simbolico con cmap (3,0) a partire da F000', 'fonts.js checkAndRepair (3,0)', 1, { pixel: AB.pixel }, monta(font(truetype({ cmap: cmap([[3, 0, cmapFmt4(ABC.map(([k, g]) => [0xf000 + k, g]))]]) }), { flags: 4, enc: '' })), b => c(b, /\/Flags 4 /));
caso('tt-simbolico-dichiarato-normale', 'caratteri', 'cmap (3,0) ma font dichiarato non simbolico con WinAnsi', 'fonts.js readCmapTable, issue 4550 e simili', 1, AB, monta(font(truetype({ cmap: cmap([[3, 0, cmapFmt4(ABC.map(([k, g]) => [0xf000 + k, g]))]]) }))), b => c(b, /\/Flags 32 /));
caso('tt-solo-cmap-mac', 'caratteri', 'TrueType con sola cmap (1,0)', 'fonts.js checkAndRepair (1,0)', 1, AB, monta(font(truetype({ cmap: cmap([[1, 0, cmapFmt0(ABC)]]) }))), b => c(b, /FontFile2/));
caso('tt-tabelle-mancanti', 'caratteri', 'mancano cmap, post e hhea; resta solo /ToUnicode', 'fonts.js checkAndRepair', 1, { avviso: true, testo: 'A', pixel: [] }, monta({ ...font(truetype({ togli: ['cmap', 'post', 'hhea', 'hmtx'] }), { flags: 4, enc: '', uni: '/ToUnicode 8 0 R' }, '<01>'), 8: flusso('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <01> <0041> endbfchar endcmap end end') }), b => !c(b, /hhea|hmtx/));
caso('tt-loca-corta', 'caratteri', 'la lunghezza dichiarata di loca è 8 byte meno del vero', 'issue 13425', 1, { pixel: [pixel(50, 145, NERO), pixel(50, 115, BIANCO)] }, monta(font(truetype({ locaCorta: true }), {}, '(C)')), b => { const i = b.indexOf('loca'); return b.readUInt32BE(i + 12) === 12; });
caso('tt-composto-circolare', 'caratteri', 'il glifo composto C contiene sé stesso', 'glyf.js pruneCompositeGlyphCycles', 1, { avviso: true, pixel: A_OK }, monta(font(truetype({ circolare: true }), {}, '(AC)')), () => !truetype({ circolare: true }).equals(truetype()));
const fontCff = (d, sub, chiave, file, extra = '') => pagina(testoFont('(AB)'), { risorse: RF, altri: {
  5: `<< /Type /Font /Subtype /${sub} /BaseFont /AAAAAA+Prova /FirstChar 65 /LastChar 66 /Widths [1000 1000] /FontDescriptor 6 0 R /Encoding /WinAnsiEncoding >>`,
  6: `<< /Type /FontDescriptor /FontName /AAAAAA+Prova /Flags 32 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 1000 /Descent 0 /CapHeight 1000 /StemV 100 ${chiave} 7 0 R >>`,
  7: flusso(d, extra) } });
caso('cff-conforme', 'caratteri', 'nessuno: CFF semplice', 'cff_parser.js', 1, AB, monta(fontCff(cff(), 'Type1', '/FontFile3', 0, '/Subtype /Type1C')), b => c(b, /Type1C/));
caso('cff-spostato', 'caratteri', '3 byte nulli prima della testata CFF', 'cff_parser.js parseHeader', 1, AB, monta(fontCff(cff({ spazzatura: 3 }), 'Type1', '/FontFile3', 0, '/Subtype /Type1C')), b => c(b, /stream\n\0\0\0\x01\0\x04/));
caso('cff-dichiarato-truetype', 'caratteri', 'un CFF nudo in /FontFile2 con /Subtype /TrueType', 'fonts.js getFontFileType, issue 6782', 1, AB, monta(fontCff(cff(), 'TrueType', '/FontFile2')), b => c(b, /\/TrueType[^]*FontFile2/));
const t1 = type1();
caso('type1-conforme', 'caratteri', 'nessuno: Type 1 con eexec binario', 'type1_font.js', 1, AB, monta(fontCff(t1.dati, 'Type1', '/FontFile', 0, `/Length1 ${t1.l1} /Length2 ${t1.l2} /Length3 ${t1.l3}`)), b => c(b, /eexec/));
caso('type1-lunghezze-errate', 'caratteri', '/Length1 e /Length2 sbagliate', 'issue 5686, 3928', 1, AB, monta(fontCff(t1.dati, 'Type1', '/FontFile', 0, '/Length1 12 /Length2 999999 /Length3 0')), b => c(b, /\/Length1 12 /));
caso('font-file-vuoto', 'caratteri', 'il flusso del font è vuoto', 'issue 15292, 18941', 1, { avviso: true, testo: 'AB', pixel: [SEGNO_OK] }, monta({ ...fontCff('', 'Type1', '/FontFile', 0, '/Length1 0'), 4: flusso(testoFont('(AB)') + SEGNO) }), b => c(b, /\/Length1 0 \/Length 0/));
caso('font-non-incorporato', 'caratteri', 'Helvetica senza file né larghezze', 'evaluator.js translateFont, getBaseFontMetrics', 1, { testo: 'Ciao', pixel: [SEGNO_OK] }, monta(pagina(testoFont('(Ciao)', 24) + SEGNO, { risorse: RF, altri: { 5: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' } })), b => !c(b, /FontFile|Widths/));
caso('font-senza-larghezze', 'caratteri', 'TrueType incorporato senza /Widths: valgono quelle del font', 'fonts.js adjustWidths', 1, AB, monta(font(truetype(), { widths: '' })), b => !c(b, /Widths/));
caso('larghezze-diverse', 'caratteri', '/Widths dice 500, il font 1000: l’avanzamento segue il PDF', 'evaluator.js extractWidths', 1, { testo: 'AB', pixel: [pixel(30, 145, NERO), pixel(70, 115, NERO), pixel(105, 115, NERO), pixel(120, 115, BIANCO)] }, monta(font(truetype(), { widths: '/FirstChar 65 /LastChar 67 /Widths [500 500 500]' })), b => c(b, /\[500 500 500\]/));
const cid = (uni, mappa = '/Identity', testo = '<00010002>', altri = {}) => pagina(testoFont(testo), { risorse: RF, altri: {
  5: `<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+Prova /Encoding /Identity-H /DescendantFonts [8 0 R] ${uni} >>`,
  6: FONT_TT(truetype())[6], 7: FONT_TT(truetype({ togli: ['cmap'] }))[7],
  8: `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+Prova /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 6 0 R /DW 1000 /CIDToGIDMap ${mappa} >>`, ...altri } });
caso('cid-senza-tounicode', 'caratteri', 'Identity-H senza /ToUnicode: si disegna ma il testo è ignoto', 'evaluator.js buildToUnicode', 1, { avviso: true, testo: null, pixel: AB.pixel }, monta(cid('')), b => !c(b, /ToUnicode/));
caso('cid-mappa-corta', 'caratteri', '/CIDToGIDMap copre solo il CID 0-1; il CID 2 non ha glifo', 'evaluator.js readCidToGidMap', 1, { testo: null, pixel: [...A_OK, pixel(110, 115, BIANCO)] }, monta(cid('', '9 0 R', undefined, { 9: flusso([0, 0, 0, 1]) })), b => c(b, /\/Length 4 >>/));
const cm = corpo => flusso(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n${corpo}\nendcmap end end`);
caso('tounicode-rovinato', 'caratteri', '/ToUnicode con una sezione illeggibile prima di quella buona', 'cmap.js parseCMap, issue 11549', 1, { testo: 'AB', pixel: AB.pixel }, monta(cid('/ToUnicode 9 0 R', '/Identity', '<00010002>', { 9: cm('1 beginbfrange <0001> /guasto endbfrange\n2 beginbfchar <0001> <0041> <0002> <0042> endbfchar') })), b => c(b, /\/guasto/));
const type3 = (bbox, procA, risorse = '') => pagina(testoFont('(A)') + SEGNO, { risorse: RF, altri: {
  5: `<< /Type /Font /Subtype /Type3 /FontBBox ${bbox} /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /A 6 0 R >> /Encoding << /Differences [65 /A] >> /FirstChar 65 /LastChar 65 /Widths [1000] /Resources << ${risorse} >> >>`,
  6: flusso(procA) } });
caso('type3-bbox-vuota', 'caratteri', 'Type 3 con /FontBBox nulla', 'issue 14999, 19624', 1, { testo: 'A', pixel: [...A_OK, SEGNO_OK] }, monta(type3('[0 0 0 0]', '1000 0 0 0 1000 1000 d1 0 0 1000 1000 re f')), b => c(b, /\/FontBBox \[0 0 0 0\]/));
caso('type3-ricorsivo', 'caratteri', 'il glifo Type 3 scrive con il suo stesso font', 'evaluator.js loadType3Data (type3FontRefs)', 1, { avviso: true }, monta(type3('[0 0 1000 1000]', '1000 0 d0 BT /F1 1 Tf (A) Tj ET', '/Font << /F1 5 0 R >>')), b => c(b, /d0 BT \/F1/));

// Contenuti
const contenuto = (s, o) => monta(pagina(s + SEGNO, o));
caso('operatore-sconosciuto', 'contenuti', 'operatori inesistenti con argomenti, fuori da BX/EX', 'evaluator.js EvaluatorPreprocessor.read', 1, { avviso: true }, contenuto('1 2 3 pippo /X pluto '), b => c(b, /pippo/));
caso('argomenti-mancanti', 'contenuti', '«re» con due argomenti: il comando si salta', 'evaluator.js read, bug 1443140', 1, { avviso: true, pixel: [SEGNO_OK, pixel(150, 150, BIANCO)] }, contenuto('1 0 0 rg 120 120 re f '), b => c(b, /rg 120 120 re/));
caso('argomenti-in-piu', 'contenuti', '«rg» con cinque argomenti: valgono gli ultimi tre', 'evaluator.js read', 1, { pixel: [SEGNO_OK, pixel(150, 150, BLU)] }, contenuto('9 9 0 0 1 rg 120 120 60 60 re f '), b => c(b, /9 9 0 0 1 rg/));
caso('Q-in-eccesso', 'contenuti', 'tre Q senza q', 'canvas.js restore, StateManager.restore', 1, {}, contenuto('Q Q Q '), b => c(b, /Q Q Q/));
{
  const o = pagina('', { risorse: '/XObject << /X 5 0 R >>', altri: { 5: flusso('q q 0.1 0 0 0.1 0 0 cm 1 0 0 rg\n', '/Type /XObject /Subtype /Form /BBox [0 0 200 200]') } });
  o[4] = flusso('/X Do ' + SEGNO);
  caso('q-non-chiuse-in-form', 'contenuti', 'un form lascia aperti due q e cambia la matrice', 'evaluator.js closePendingRestoreOPS', 1, {}, monta(o), b => c(b, /q q 0\.1/));
  const r = { ...o, 5: flusso('/X Do 0 0 1 rg 120 120 60 60 re f', '/Type /XObject /Subtype /Form /BBox [0 0 200 200] /Resources << /XObject << /X 5 0 R >> >>') };
  caso('form-ricorsivo', 'contenuti', 'un form disegna sé stesso', 'issue 19800', 1, { avviso: true, pixel: [SEGNO_OK, pixel(150, 150, BLU)] }, monta(r), b => c(b, /\/XObject << \/X 5 0 R >>[^]*\/X 5 0 R/));
  const s = pagina('/X Do ', { risorse: '/XObject << /X 5 0 R >> /ExtGState << /G << /ca 0.5 >> >>', altri: { 5: flusso('/G gs 0 0 0 rg 20 20 60 60 re f', '/Type /XObject /Subtype /Form /BBox [0 0 200 200]') } });
  caso('form-senza-risorse', 'contenuti', 'il form non ha /Resources: valgono quelle della pagina', 'evaluator.js getOperatorList (paintXObject)', 1, { pixel: [{ ...pixel(50, 50, [128, 128, 128]), tolleranza: 6 }] }, monta(s), b => !c(b, /\/Form[^>]*Resources/));
}
{
  const o = pagina('');
  o[3] = o[3].replace('/Contents 4 0 R', '/Contents [4 0 R 50 0 R 5 0 R 6 0 R]');
  o[4] = flusso('0 0.6 0 rg 20'); o[5] = flusso('20 60 60 re % commento'); o[6] = flusso('f');
  caso('contenuti-spezzati', 'contenuti', 'un comando è diviso fra più flussi e uno dei flussi manca', 'decode_stream.js StreamsSequenceStream', 1, {}, monta(o), b => c(b, /rg 20\nendstream/));
}
caso('numeri-malformati', 'contenuti', '«--20», «2-0», «+60», «60.»: si leggono come Acrobat', 'parser.js Lexer.getNumber', 1, { pixel: [pixel(50, 50, VERDE)] }, monta(pagina('1 0 0 1 40 0 cm 0 .6 0. rg --20 2-0 +60 60. re f\n')), b => c(b, /--20 2-0 \+60 60\./));
caso('operatori-attaccati', 'contenuti', '«q1 0 0 1 0 0cm» senza spazi', 'parser.js Lexer.getObj (knownCommands)', 1, {}, monta(pagina('q1 0 0 1 0 0cm0 0.6 0rg20 20 60 60re f Q')), b => c(b, /q1 0 0 1 0 0cm0/));
caso('spazio-colore-ignoto', 'contenuti', '«cs» con un nome che non esiste: si ricade sul grigio', 'colorspace_utils.js #parse', 1, { avviso: true }, contenuto('/Boh cs 0 sc 120 120 60 60 re f '), b => c(b, /\/Boh cs/));
casi.at(-1).atteso.pixel.push(pixel(150, 150, NERO));
caso('icc-rovinato', 'contenuti', 'profilo ICC illeggibile: conta /N', 'colorspace_utils.js #parse (ICCBased)', 1, {}, monta(pagina('/C cs 0 0.6 0 sc 20 20 60 60 re f\n', { risorse: '/ColorSpace << /C [/ICCBased 5 0 R] >>', altri: { 5: flusso('non sono un profilo', '/N 3') } })), b => c(b, /non sono un profilo/));
caso('sfumatura-senza-funzione', 'contenuti', 'sfumatura assiale senza /Function: si salta', 'pattern.js parseShading', 1, { avviso: true }, contenuto('/S sh ', { risorse: '/Shading << /S << /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 200 0] >> >>' }), b => !c(b, /Function/));
caso('font-mai-impostato', 'contenuti', 'testo senza Tf', 'evaluator.js ensureStateFont', 1, { avviso: true }, contenuto('BT 20 150 Td (ciao) Tj ET '), b => !c(b, / Tf/));
caso('tracciato-dentro-BT', 'contenuti', 'un tracciato dentro un oggetto di testo mai chiuso', 'issue 10542', 1, {}, monta(pagina('BT ' + SEGNO)), b => !c(b, /ET/));
{
  const o = pagina('/G gs 0 0.6 0 rg 20 20 160 60 re f\n', { risorse: '/ExtGState << /G << /SMask << /S /Luminosity /G 5 0 R >> >> >>', altri: { 5: flusso('1 g 0 0 100 200 re f', '/Type /XObject /Subtype /Form /BBox [0 0 200 200] /Group << /S /Transparency /CS /DeviceGray >>') } });
  caso('maschera-luminosita-senza-sfondo', 'contenuti', 'maschera di luminosità senza /BC: fuori è nero, quindi trasparente', 'evaluator.js buildFormXObject', 1, { pixel: [SEGNO_OK, pixel(150, 50, BIANCO)] }, monta(o), b => c(b, /Luminosity/) && !c(b, /\/BC/));
}

// Password, moduli e annotazioni
caso('password-vuota-rc4', 'password', 'cifrato RC4 a 40 bit con password utente vuota: si apre senza chiedere', 'crypto.js CipherTransformFactory', 1, {}, cifrato('rc4-40', ''), b => c(b, /\/V 1 \/R 2/) && !c(b, /20 20 60 60 re/));
caso('password-aes128', 'password', 'AES a 128 bit, password «prova»', 'crypto.js #prepareKeyData', 1, { esito: 'password' }, cifrato('aes128', 'prova'), b => c(b, /\/V 4 \/R 4/));
casi.at(-1).atteso.password = 'prova';
caso('password-aes256-cfm-errato', 'password', 'AES a 256 bit ma /CFM dice AESV2, password «prova»', 'bug 2046659', 1, { esito: 'password' }, cifrato('aes256', 'prova'), b => c(b, /\/V 5 \/R 6[^]*AESV2/));
casi.at(-1).atteso.password = 'prova';
const annot = (a, o = {}) => monta(pagina(SEGNO, { chiavi: `/Annots [5 0 R 50 0 R]`, altri: { 5: a, ...o.altri }, catalogo: o.catalogo ?? '' }));
caso('campo-senza-aspetto', 'annotazioni', 'campo di testo con valore, senza /AP e con /NeedAppearances', 'annotation.js WidgetAnnotation', 3, { valoreCampo: 'Ciao' }, annot('<< /Type /Annot /Subtype /Widget /FT /Tx /T (nome) /V (Ciao) /Rect [20 120 180 150] /DA (/Helv 12 Tf 0 g) >>', { catalogo: '/AcroForm << /Fields [5 0 R] /NeedAppearances true /DR << /Font << /Helv << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>' }), b => !c(b, /\/AP/));
caso('annotazione-senza-aspetto', 'annotazioni', 'riquadro senza /AP: si disegna da /C e /Rect', 'annotation.js SquareAnnotation', 3, { pixel: [SEGNO_OK, pixel(150, 150, BLU)] }, annot('<< /Type /Annot /Subtype /Square /Rect [120 120 180 180] /C [0 0 1] /IC [0 0 1] /F 4 >>'), b => !c(b, /\/AP/));
caso('casella-senza-as', 'annotazioni', 'casella con due aspetti ma senza /AS: nessuno dei due si disegna', 'annotation.js setAppearance', 3, { pixel: [SEGNO_OK, pixel(150, 150, BIANCO)] }, annot('<< /Type /Annot /Subtype /Widget /FT /Btn /T (c) /Rect [120 120 180 180] /F 4 /AP << /N << /Si 6 0 R >> >> >>', { altri: { 6: flusso('1 0 0 rg 0 0 60 60 re f', '/Type /XObject /Subtype /Form /BBox [0 0 60 60]') } }), b => !c(b, /\/AS /));

// File ostili: devono finire in fretta, senza esaurire la memoria.
const bomba = flate(flate(Buffer.alloc(300 * 1024 * 1024, 32)));
caso('bomba-flate', 'ostili', '300 MB di spazi in pochi byte, con due Flate in fila', 'flate_stream.js (pdf.js non ha un tetto)', 1, { avviso: true, pixel: [pixel(50, 50, BIANCO)] }, monta(pagina(flusso(bomba, '/Filter [/FlateDecode /FlateDecode]'))), () => bomba.length < 5000);
caso('immagine-smisurata', 'ostili', 'immagine dichiarata 100000 x 100000 con 10 byte di dati', 'evaluator.js maxImageSize', 1, { avviso: true }, (() => { const o = immagine(Buffer.alloc(10), '/Width 100000 /Height 100000 /BitsPerComponent 8 /ColorSpace /DeviceRGB'); o[4] = flusso('q 10 0 0 10 120 120 cm /I Do Q ' + SEGNO); return monta(o); })(), b => c(b, /\/Width 100000/));
caso('pagina-smisurata', 'ostili', '/MediaBox di un milione di punti per lato', 'canvas della pagina', 1, { avviso: true, dimensioni: [1000000, 1000000], pixel: [] }, monta({ ...semplice, 3: semplice[3].replace('200 200]', '1000000 1000000]') }), b => c(b, /1000000 1000000/));
caso('array-annidati', 'ostili', '50000 parentesi quadre aperte una dentro l’altra', 'parser.js getObj (ricorsivo)', 1, { avviso: true }, contenuto('[ '.repeat(50000) + '] '.repeat(50000) + 'pippo '), b => c(b, /(\[ ){1000}/));
caso('q-mezzo-milione', 'ostili', 'mezzo milione di q senza Q', 'evaluator.js StateManager.save', 1, { avviso: true }, monta(pagina(flusso(flate('q '.repeat(5e5) + SEGNO), '/Filter /FlateDecode'))), b => { const s = b.indexOf('stream\n') + 7; return zlib.inflateSync(b.subarray(s, b.indexOf('\nendstream', s))).length > 1e6; });

// ---------- Scrittura ----------

fs.mkdirSync(cartella, { recursive: true });
let errori = 0;
for (const k of casi) {
  if (!k.controlla(k.dati)) { console.error(`${k.file}: il difetto previsto non c’è`); errori++; }
  fs.writeFileSync(path.join(cartella, k.file), k.dati);
}
const elenco = casi.map(({ dati, controlla, ...k }) => ({ ...k, byte: dati.length }));
fs.writeFileSync(path.join(cartella, 'elenco.json'), JSON.stringify({ pagina: [200, 200], tolleranza: 3, casi: elenco }, null, 1) + '\n');
console.log(`${casi.length} PDF scritti in ${cartella}${errori ? `, ${errori} senza il difetto previsto` : ', difetti controllati'}`);
process.exit(errori ? 1 : 0);
