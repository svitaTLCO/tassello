# Crea ufficio/prove/campioni.json: piccole immagini inventate, compresse e riaperte con libjpeg-turbo, OpenJPEG e jbig2dec.
# Si esegue nel container pdf-raccolta (vedi altri.sh). Serve solo quando si aggiungono casi.
import base64, io, json, subprocess as sp, sys, zlib, os, tempfile
import numpy as np
from PIL import Image
out, tmp = {}, tempfile.mkdtemp(); os.chdir(tmp)
def z(b): return base64.b64encode(zlib.compress(bytes(b), 9)).decode()
def foto(w, h, n=3):
    y, x = np.mgrid[0:h, 0:w]; a = []
    for k in range(n):
        v = 128 + 70 * np.sin(x / (7 + 3 * k) + k) * np.cos(y / (9 - k)) + 40 * ((x // 11 + y // 13 + k) % 2) - 20
        v += np.where((x - w * .6) ** 2 + (y - h * .4) ** 2 < (h * .2) ** 2, 60 - 50 * k, 0); a.append(v)
    return np.clip(np.stack(a, -1), 0, 255).astype(np.uint8)
def run(*a): r = sp.run(a, capture_output=True); assert r.returncode == 0, (a, r.stderr[-400:], r.stdout[-400:]); return r.stdout
def put(name, data, ref, w, h, n, **k): out[name] = dict(w=w, h=h, n=n, dati=base64.b64encode(data).decode(), attesi=z(ref), **k)
def ppm(a, f): Image.fromarray(a if a.shape[2] == 3 else a[:, :, 0]).save(f)
def pnm(b):
    f = io.BytesIO(b); kind = f.readline().strip(); l = f.readline()
    while l.startswith(b'#'): l = f.readline()
    w, h = map(int, l.split()); f.readline(); return w, h, 3 if kind == b'P6' else 1, f.read()
# JPEG
A = foto(83, 61); ppm(A, 'a.ppm'); ppm(foto(83, 61, 1), 'g.pgm')
for name, args, src in [('base-444', ['-sample', '1x1'], 'a.ppm'), ('base-422', ['-sample', '2x1'], 'a.ppm'), ('base-420', ['-sample', '2x2'], 'a.ppm'), ('base-440', ['-sample', '1x2'], 'a.ppm'), ('base-411', ['-sample', '4x1'], 'a.ppm'),
    ('grigio', [], 'g.pgm'), ('prog-420', ['-progressive'], 'a.ppm'), ('prog-444', ['-progressive', '-sample', '1x1'], 'a.ppm'), ('prog-grigio', ['-progressive'], 'g.pgm'), ('riavvii', ['-restart', '1B'], 'a.ppm'), ('riavvii-prog', ['-restart', '3B', '-progressive'], 'a.ppm'),
    ('rgb', ['-rgb'], 'a.ppm'), ('ottimizzato', ['-optimize', '-quality', '95'], 'a.ppm'), ('qualita-bassa', ['-quality', '5'], 'a.ppm'), ('croma-strana', ['-sample', '2x2,1x2,2x1'], 'a.ppm')]:
    d = run('cjpeg', *(['-quality', '85'] if '-quality' not in args else []), *args, src); w, h, n, r = pnm(sp.run(['djpeg', '-dct', 'float', '-pnm'], input=d, capture_output=True).stdout)
    put('jpeg-' + name, d, r, w, h, n)
open('scan', 'w').write('0;\n1;\n2;\n'); d = run('cjpeg', '-scans', 'scan', '-sample', '2x1', 'a.ppm'); w, h, n, r = pnm(sp.run(['djpeg', '-dct', 'float', '-pnm'], input=d, capture_output=True).stdout); put('jpeg-tre-passate', d, r, w, h, n)
K = foto(50, 37, 4); im = Image.fromarray(K, 'CMYK')
for name, kw in [('cmyk', dict(quality=90)), ('cmyk-prog', dict(quality=80, progressive=True))]:
    f = io.BytesIO(); im.save(f, 'JPEG', **kw); d = f.getvalue(); put('jpeg-' + name, d, 255 - np.asarray(Image.open(io.BytesIO(d))), 50, 37, 4)
# libjpeg non scrive i 12 bit: li scrive questo codificatore minimo, con quantizzazione 1 e codici tutti di 8 bit.
def dodici(a):
    h, w = a.shape; c = np.array([[np.cos((2 * x + 1) * u * np.pi / 16) * (np.sqrt(.125) if u == 0 else .5) for x in range(8)] for u in range(8)]); zz = sorted(range(64), key=lambda i: (i // 8 + i % 8, i // 8 if (i // 8 + i % 8) % 2 else i % 8))
    p = np.pad(a, ((0, -h % 8), (0, -w % 8)), 'edge').astype(float) - 2048; bits = []; pred = 0
    dcs = list(range(16)); acs = [0, 240] + [r << 4 | z for r in range(16) for z in range(1, 15)]
    def huff(cl, l): return b'\xff\xc4' + (19 + len(l)).to_bytes(2, 'big') + bytes([cl << 4] + [0] * 7 + [len(l)] + [0] * 8 + l)
    def val(v): n = int(abs(v)).bit_length(); return n, format(v if v > 0 else v + (1 << n) - 1, f'0{n}b') if n else ''
    for y in range(0, p.shape[0], 8):
        for x in range(0, p.shape[1], 8):
            q = np.round(c @ p[y:y + 8, x:x + 8] @ c.T).astype(int).ravel(); n, b = val(int(q[0]) - pred); pred = int(q[0]); bits.append(format(dcs.index(n), '08b') + b); run0 = 0
            for k in zz[1:]:
                if not q[k]: run0 += 1; continue
                while run0 > 15: bits.append(format(1, '08b')); run0 -= 16
                n, b = val(int(q[k])); bits.append(format(acs.index(run0 << 4 | n), '08b') + b); run0 = 0
            if run0: bits.append('00000000')
    b = ''.join(bits); b += '1' * (-len(b) % 8); e = int(b, 2).to_bytes(len(b) // 8, 'big').replace(b'\xff', b'\xff\0')
    return b'\xff\xd8\xff\xdb\0\x43\0' + b'\1' * 64 + b'\xff\xc1\0\x0b\x0c' + h.to_bytes(2, 'big') + w.to_bytes(2, 'big') + b'\1\1\x11\0' + huff(0, dcs) + huff(1, acs) + b'\xff\xda\0\x08\1\1\0\0\x3f\0' + e + b'\xff\xd9'
g12 = foto(45, 30, 1)[:, :, 0].astype(int) * 16 + 7; put('jpeg-12-bit', dodici(g12), np.clip(np.round(g12 / 16), 0, 255).astype(np.uint8).tobytes(), 45, 30, 1)
# JPEG 2000: riferimento in ordine di componente, 8 bit (o 16 quando prec > 8, qui ridotti come fa il motore)
def jp2(name, a, args, ext='j2k', prec=8, dec=None, **k):
    h, w, n = a.shape; raw = a.transpose(2, 0, 1); raw = raw.astype('>u2') if prec > 8 else raw; open('i.raw', 'wb').write(raw.tobytes())
    run('opj_compress', '-i', 'i.raw', '-o', 'o.' + ext, '-F', f'{w},{h},{n},{prec},u', *args); d = open('o.' + ext, 'rb').read()
    run('opj_decompress', '-i', 'o.' + ext, '-o', 'r.raw', *(dec or [])); r = open('r.raw', 'rb').read()
    if prec > 8: r = np.round(np.frombuffer(r, '>u2' if np.frombuffer(r, '>u2').max() < 2 ** prec else '<u2') / ((2 ** prec - 1) / 255)).astype(np.uint8).tobytes()
    r = np.frombuffer(r, np.uint8).reshape(n, h, w).transpose(1, 2, 0).tobytes(); put('jpx-' + name, d, r, w, h, n, **k)
B = foto(97, 71); G = foto(97, 71, 1); L = ['-r', '40,10,4']
jp2('53', B, []); jp2('97', B, ['-I', '-r', '5']); jp2('grigio', G, []); jp2('jp2', B, [], 'jp2')
for p in ['LRCP', 'RLCP', 'RPCL', 'PCRL', 'CPRL']: jp2('ordine-' + p, B, ['-p', p, '-r', '30,8,1', '-c', '[32,32],[16,16]', '-b', '16,16', '-n', '4'])
jp2('quadri', B, ['-t', '40,33']); jp2('quadri-97', B, ['-t', '40,33', '-I', '-r', '3'])
jp2('spostata', B, ['-d', '5,3', '-T', '2,1', '-t', '45,37'])
for s, n in [(1, 'diretto'), (2, 'azzera'), (4, 'termina'), (8, 'causale'), (16, 'prevedibile'), (32, 'simboli'), (63, 'tutti')]: jp2('modo-' + n, B, ['-M', str(s), '-r', '12,3,1'])
jp2('sop-eph', B, ['-SOP', '-EPH', '-r', '20,5,1']); jp2('zona', B, ['-ROI', 'c=0,U=5']); jp2('un-livello', B, ['-n', '1']); jp2('blocchi-lunghi', B, ['-b', '4,256'])
jp2('12-bit', (foto(60, 41).astype(np.uint16) * 16 + 5), [], prec=12); jp2('16-bit', (foto(60, 41, 1).astype(np.uint16) * 257), [], prec=16); jp2('piccola', foto(3, 1), ['-n', '1']); jp2('parti', B, ['-TP', 'R', '-t', '50,50', '-r', '9,2,1'])
jp2('poc', B, ['-n', '3', '-r', '20,1', '-POC', 'T0=0,0,1,2,3,RLCP/T0=0,0,2,3,3,CPRL'])
# JBIG2 da jbig2enc e da jbig2dec
T = Image.new('1', (200, 90), 1)
from PIL import ImageDraw, ImageFont
g = ImageDraw.Draw(T); F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 15)
for i, t in enumerate(['prova di testo uno', 'testo di prova due', 'ancora testo: 2 3 1', 'eee aaa ooo eee']): g.text((4, 4 + i * 20), t, 0, font=F)
T.save('t.png'); want = (1 - np.asarray(T).astype(np.uint8)).tobytes()
def jb(name, args):
    r = sp.run(['jbig2', *args, 't.png'], capture_output=True); assert r.returncode == 0, r.stderr; return r.stdout
try:
    put('jbig2-generico', jb('g', ['-p']), want, 200, 90, 1)
    sp.run(['jbig2', '-s', '-p', 't.png'], check=True, capture_output=True); d = open('output.0000', 'rb').read(); s = open('output.sym', 'rb').read(); open('x.bin', 'wb').write(s + d)
    put('jbig2-simboli', d, want, 200, 90, 1, comuni=base64.b64encode(s).decode(), circa=True)
    put('jbig2-duplicato', jb('d', ['-p', '-d']), want, 200, 90, 1)
except Exception as e: print('jbig2', e, file=sys.stderr)
# CCITT
for name, c, k in [('g4', 'group4', -1), ('g3', 'group3', 0)]:
    T.save('t.tif', compression=c); im = Image.open('t.tif'); tg = im.tag_v2; f = open('t.tif', 'rb').read(); d = b''.join(f[o:o + n] for o, n in zip(tg[273], tg[279])); assert len(tg[273]) == 1 or c == 'group3'
    if len(tg[273]) == 1: put('ccitt-' + name, d, want, 200, 90, 1, k=k, inverso=tg.get(262) == 0, ordine=tg.get(266, 1))
json.dump(out, sys.stdout, separators=(',', ':'))
print(len(out), 'casi', file=sys.stderr)
