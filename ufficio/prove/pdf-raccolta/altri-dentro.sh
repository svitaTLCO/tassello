#!/bin/bash
# Dentro il container: crea i PDF in /o.
mkdir /w; cd /w; export HOME=/w
[ -f /o/_foto.jpg ] && convert /o/_foto.jpg -resize 900x900 foto.jpg || convert -size 900x600 plasma:orange-navy -attenuate .3 +noise Gaussian foto.jpg
convert foto.jpg -resize 400x foto.png; convert foto.png -alpha set -channel A -evaluate set 60% trasp.png
L='Il sole di marzo scaldava le pietre del cortile, e nessuno aveva ancora aperto le finestre. «Perché no?», disse: così è più facile — città, caffè. '
P=$(for i in 1 2 3 4 5 6; do echo "<p>$L$L$L$L</p>"; done)
R=$(for i in $(seq 1 45); do echo "<tr><td>Articolo $i</td><td>$((i*7%13))</td><td>$((i*3)),50 €</td></tr>"; done)
echo "<html><meta charset=utf-8><h1>Relazione</h1>$P<img src=foto.png><table border=1>$R</table><p>日本語 中文 한국어 Русский Ελληνικά</p></html>" > lo-testo.html
soffice --headless --convert-to odt:writer8 lo-testo.html >/dev/null 2>&1; soffice --headless --convert-to 'docx:MS Word 2007 XML' lo-testo.odt >/dev/null 2>&1
soffice --headless --convert-to pdf lo-testo.docx >/dev/null 2>&1; mv lo-testo.pdf /o/lo-docx.pdf
soffice --headless --convert-to 'pdf:writer_pdf_Export:{"SelectPdfVersion":{"type":"long","value":"2"},"UseTaggedPDF":{"type":"boolean","value":"true"}}' lo-testo.odt >/dev/null 2>&1; mv lo-testo.pdf /o/lo-pdfa2.pdf
(echo 'Voce,Quantità,Prezzo'; for i in $(seq 1 120); do echo "Articolo $i,$((i%9)),$((i*3)).5"; done) > lo-calc.csv; soffice --headless --convert-to pdf lo-calc.csv >/dev/null 2>&1; mv lo-calc.pdf /o/
cat > d.svg <<'S'
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="500" height="600"><defs><linearGradient id="a"><stop offset="0" stop-color="red"/><stop offset=".5" stop-color="gold" stop-opacity=".4"/><stop offset="1" stop-color="blue"/></linearGradient><radialGradient id="b" fx=".3" fy=".3"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#083"/></radialGradient><pattern id="p" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(25)"><rect width="9" height="9" fill="teal"/></pattern><filter id="f"><feGaussianBlur stdDeviation="4"/></filter><clipPath id="c"><circle cx="380" cy="300" r="70"/></clipPath><mask id="m"><rect width="500" height="600" fill="url(#g)"/></mask><linearGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect x="20" y="20" width="200" height="120" fill="url(#a)"/><circle cx="340" cy="80" r="60" fill="url(#b)"/><rect x="20" y="170" width="200" height="120" fill="url(#p)" stroke="#000" stroke-dasharray="9 4"/><g clip-path="url(#c)"><rect x="300" y="220" width="200" height="200" fill="crimson"/><rect x="300" y="300" width="200" height="90" fill="navy" opacity=".5"/></g><rect x="20" y="330" width="200" height="80" fill="purple" filter="url(#f)"/><g mask="url(#m)"><rect x="20" y="430" width="460" height="60" fill="#222"/></g><g opacity=".5" style="mix-blend-mode:multiply"><circle cx="90" cy="540" r="40" fill="red"/><circle cx="130" cy="540" r="40" fill="blue"/></g><text x="200" y="560" font-family="DejaVu Serif" font-size="30" fill="url(#a)" stroke="#333" stroke-width=".4">Testo sfumato</text></svg>
S
soffice --headless --convert-to pdf:draw_pdf_Export d.svg >/dev/null 2>&1; mv d.pdf /o/lo-draw.pdf
inkscape d.svg --export-filename=/o/inkscape.pdf >/dev/null 2>&1; rsvg-convert -f pdf d.svg -o /o/rsvg-cairo.pdf; rsvg-convert -f pdf1.4 d.svg -o /o/rsvg-14.pdf 2>/dev/null
cat > t.tex <<'T'
\documentclass{article}\usepackage{iftex}\ifPDFTeX\usepackage[T1]{fontenc}\usepackage[utf8]{inputenc}\usepackage{lmodern}\else\usepackage{fontspec}\setmainfont{Latin Modern Roman}\fi
\usepackage{amsmath,amssymb,tikz,graphicx,hyperref,booktabs}\usetikzlibrary{shadings,patterns,shadows,fadings}\begin{document}\section{Prova}Perché la città è così: \textbf{grassetto}, \textit{corsivo}, \textsc{Maiuscoletto}, \texttt{codice}, \emph{affilato fi fl ffi}.
\[\int_0^\infty e^{-x^2}\,dx=\frac{\sqrt\pi}{2},\qquad \sum_{n=1}^\infty\frac1{n^2}=\frac{\pi^2}{6},\quad \begin{pmatrix}a&b\\c&d\end{pmatrix}\in\mathbb{R}^{2\times2}\]
\begin{tikzpicture}\shade[left color=red,right color=blue](0,0)rectangle(3,2);\shade[ball color=green](5,1)circle(1);\fill[pattern=north east lines](7,0)rectangle(9,2);\draw[->,thick,dashed](0,-1)..controls(3,-3)..(8,-1);\fill[orange,opacity=.5](1,1)circle(1.2);\fill[blue,opacity=.5](2,1)circle(1.2);\node[drop shadow,fill=white,draw]at(4,-3){ombra};\shade[upper left=red,upper right=green,lower left=blue,lower right=yellow](6,-4)rectangle(9,-2.5);\end{tikzpicture}

\includegraphics[width=6cm]{foto.jpg}\includegraphics[width=4cm]{trasp.png}\begin{tabular}{lr}\toprule A&1\\\midrule B&2\\\bottomrule\end{tabular}\href{https://example.com}{collegamento}\end{document}
T
for e in pdflatex xelatex lualatex; do $e -interaction=batchmode -jobname=tex-$e t.tex >/dev/null 2>&1; cp tex-$e.pdf /o/; done
cat > b.tex <<'T'
\documentclass{beamer}\usetheme{Warsaw}\begin{document}\title{Presentazione}\author{Prova}\frame{\titlepage}\begin{frame}{Elenco}\begin{itemize}\item<1-> Uno \item<2-> Due\end{itemize}\begin{block}{Nota}Testo con ombra\end{block}\end{frame}\end{document}
T
pdflatex -interaction=batchmode -jobname=tex-beamer b.tex >/dev/null 2>&1; cp tex-beamer.pdf /o/
pdftops /o/tex-pdflatex.pdf t.ps; ps2pdf t.ps /o/gs-ps2pdf.pdf; G='gs -q -dNOPAUSE -dBATCH -sDEVICE=pdfwrite'
$G -sOutputFile=/o/gs-13.pdf -dCompatibilityLevel=1.3 /o/lo-docx.pdf; $G -sOutputFile=/o/gs-cmyk.pdf -sColorConversionStrategy=CMYK -dProcessColorModel=/DeviceCMYK /o/rsvg-cairo.pdf; $G -sOutputFile=/o/gs-cmyk-foto.pdf -sColorConversionStrategy=CMYK -dProcessColorModel=/DeviceCMYK /o/tex-pdflatex.pdf; $G -sOutputFile=/o/gs-grigio.pdf -sColorConversionStrategy=Gray -dProcessColorModel=/DeviceGray /o/inkscape.pdf; $G -dPDFA=2 -sColorConversionStrategy=RGB -sOutputFile=/o/gs-pdfa.pdf /o/tex-lualatex.pdf
for n in colorcir tiger golfer escher doretree vasarely; do f=$(find /usr/share -name "$n.*ps*" | head -1); [ -n "$f" ] && (gzip -dcf "$f" > e.eps; ps2pdf -dEPSCrop e.eps /o/gs-$n.pdf); done
cat > r.py <<'Y'
from reportlab.pdfgen import canvas; from reportlab.lib.pagesizes import A4; from reportlab.lib import colors; from reportlab.graphics.barcode import code128,qr; from reportlab.graphics.shapes import Drawing; from reportlab.graphics import renderPDF
from reportlab.pdfbase import pdfmetrics; from reportlab.pdfbase.cidfonts import UnicodeCIDFont; import cairo
c=canvas.Canvas('/o/reportlab.pdf',pagesize=A4)
for i,f in enumerate(['Helvetica','Helvetica-BoldOblique','Times-Roman','Times-BoldItalic','Courier','Symbol','ZapfDingbats']): c.setFont(f,18); c.drawString(50,780-i*28,'Prova di scrittura 123')
for i,(n,t) in enumerate([('HeiseiMin-W3','日本語の文章'),('STSong-Light','中文段落'),('HYSMyeongJo-Medium','한국어 문장'),('MSung-Light','繁體中文')]): pdfmetrics.registerFont(UnicodeCIDFont(n)); c.setFont(n,18); c.drawString(320,780-i*28,t)
c.linearGradient(50,400,250,540,(colors.red,colors.yellow,colors.blue),extend=False); c.radialGradient(400,470,70,(colors.white,colors.green),extend=False)
code128.Code128('TASSELLO-123',barHeight=40).drawOn(c,50,330); d=Drawing(100,100); d.add(qr.QrCodeWidget('tassello')); renderPDF.draw(d,c,300,290)
c.setFillColorCMYK(1,.5,0,.1); c.rect(50,200,100,60,fill=1); c.setFillColor(colors.PCMYKColorSep(0,90,80,0,spotName='Rosso')); c.rect(170,200,100,60,fill=1); c.drawImage('trasp.png',300,120,200,140,mask='auto')
c.acroForm.textfield(value='Mario',x=50,y=120,width=150,height=24); c.acroForm.checkbox(checked=True,x=220,y=120); c.acroForm.choice(value='Uno',options=['Uno','Due'],x=50,y=80,width=100,height=24); c.save()
s=cairo.PDFSurface('/o/cairo.pdf',400,400); x=cairo.Context(s); m=cairo.MeshPattern(); m.begin_patch(); m.move_to(20,20); m.curve_to(80,-10,140,60,200,20); m.curve_to(230,80,170,140,200,200); m.curve_to(140,230,80,170,20,200); m.curve_to(-10,140,60,80,20,20)
for i,k in enumerate([(1,0,0),(0,1,0),(0,0,1),(1,1,0)]): m.set_corner_color_rgb(i,*k)
m.end_patch(); x.set_source(m); x.paint()
for i,o in enumerate([cairo.OPERATOR_OVER,cairo.OPERATOR_XOR,cairo.OPERATOR_MULTIPLY,cairo.OPERATOR_HSL_HUE]): x.push_group(); x.set_source_rgb(.9,.4,0); x.arc(60+i*90,300,30,0,7); x.fill(); x.set_operator(o); x.set_source_rgba(0,.3,.9,.7); x.rectangle(60+i*90,290,40,40); x.fill(); x.pop_group_to_source(); x.paint()
s.finish()
Y
python3 r.py
convert foto.jpg -interlace JPEG prog.jpg; convert foto.jpg -colorspace CMYK cmyk.jpg; convert foto.jpg -colorspace Gray grigio.jpg; convert foto.jpg f.ppm; opj_compress -i f.ppm -o f.jp2 -r 20 >/dev/null; convert foto.jpg -colorspace Gray -threshold 50% -compress Group4 f.tif; convert foto.png -colors 16 pal.png; convert foto.jpg -resize 400x -depth 16 -define png:bit-depth=16 p16.png
for k in prog.jpg cmyk.jpg grigio.jpg f.jp2 f.tif pal.png p16.png; do img2pdf --imgsize 400x $k -o /o/img2pdf-${k%.*}-${k#*.}.pdf; done
convert foto.jpg -quality 70 /o/magick.pdf; convert foto.jpg -compress JPEG2000 /o/magick-jp2.pdf 2>/dev/null
convert -density 200 -size 1654x2339 xc:white -font DejaVu-Serif -pointsize 14 -annotate +150+300 "Documento passato allo scanner\nseconda riga: 12345" -rotate .6 +noise Gaussian -colorspace Gray -background white -alpha remove -alpha off -depth 8 scan.png; convert scan.png -units PixelsPerInch -density 200 scan2.png
img2pdf scan2.png -o scan.pdf; ocrmypdf -q -l ita --force-ocr --output-type pdfa scan.pdf /o/ocr-pdfa.pdf 2>/dev/null || ocrmypdf -q --force-ocr scan.pdf /o/ocr-pdfa.pdf; convert scan2.png -threshold 60% -units PixelsPerInch -density 200 s1.png; img2pdf s1.png -o s1.pdf; ocrmypdf -q --optimize 1 --force-ocr s1.pdf /o/ocr-jbig2.pdf
qpdf --linearize /o/tex-pdflatex.pdf /o/qpdf-linear.pdf; qpdf --object-streams=generate --recompress-flate --compression-level=9 /o/reportlab.pdf /o/qpdf-oggetti.pdf; qpdf --encrypt prova prova 256 -- /o/lo-docx.pdf /o/qpdf-password.pdf; pdfunite /o/reportlab.pdf /o/tex-beamer.pdf /o/poppler-unito.pdf
pdftocairo -pdf /o/reportlab.pdf /o/pdftocairo.pdf; mutool clean -gggz /o/lo-docx.pdf /o/mutool.pdf
ls /o/*.pdf | wc -l
