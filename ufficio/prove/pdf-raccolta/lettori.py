# Disegna le pagine con PDFium, MuPDF e Poppler: lettori.py CARTELLA [max] [insieme]. Gira nel container pdf-raccolta.
# File CARTELLA/_rif/<nome>-<pagina>.<lettore> = larghezza, altezza (u32) e RGBA. Ogni lettura è un processo a parte, con un tempo massimo.
import glob,os,subprocess,sys,struct,io
from concurrent.futures import ThreadPoolExecutor
def put(out,f,i,k,im): im=im.convert('RGBA');open(f'{out}/{os.path.basename(f)}-{i}.{k}','wb').write(struct.pack('<II',*im.size)+im.tobytes())
def one(k,f,n):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS=None;out=os.path.dirname(f)+'/_rif';pw='prova' if 'password' in f else None
    if k=='pdfium':
        import pypdfium2 as P;p=P.PdfDocument(f,password=pw);p.init_forms()
        for i in range(min(n,len(p))): put(out,f,i+1,k,p[i].render(scale=1).to_pil())
    elif k=='mupdf':
        import fitz;p=fitz.open(f);p.needs_pass and p.authenticate(pw or '')
        for i in range(min(n,len(p))): m=p[i].get_pixmap();put(out,f,i+1,k,Image.frombytes('RGB',(m.width,m.height),m.samples))
    else:
        for i in range(1,n+1):
            r=subprocess.run(['pdftoppm','-r','72','-f',str(i),'-l',str(i),'-cropbox']+(['-upw',pw] if pw else [])+[f],capture_output=True).stdout
            if r: put(out,f,i,k,Image.open(io.BytesIO(r)))
if sys.argv[1]=='uno': one(sys.argv[2],sys.argv[3],int(sys.argv[4]));sys.exit()
d=sys.argv[1];n=sys.argv[2] if len(sys.argv)>2 else '2';os.makedirs(d+'/_rif',exist_ok=True)
def go(j):
    if os.path.exists(f'{d}/_rif/{os.path.basename(j[1])}-1.{j[0]}'): return
    try: subprocess.run([sys.executable,'-I',__file__,'uno',*j,n],capture_output=True,timeout=40)
    except subprocess.TimeoutExpired: print('TEMPO',*j)
with ThreadPoolExecutor(int(sys.argv[3]) if len(sys.argv)>3 else 6) as x: list(x.map(go,[(k,f) for f in sorted(glob.glob(d+'/*.pdf')) for k in ('pdfium','mupdf','poppler')]))
