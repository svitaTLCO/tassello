#!/bin/bash
# PDF fatti da altri programmi (LibreOffice, LaTeX, Ghostscript, Cairo, Inkscape, ReportLab, OCRmyPDF, qpdf): altri.sh CARTELLA [FOTO.jpg]
# Gira in un container senza rete; la cartella riceve i PDF.
QUI=$(cd "$(dirname "$0")" && pwd); mkdir -p "$1"; FUORI=$(cd "$1" && pwd)
docker image inspect pdf-raccolta >/dev/null 2>&1 || docker build -t pdf-raccolta "$QUI"
[ -n "$2" ] && cp "$2" "$FUORI/_foto.jpg"
docker run --rm --network none -v "$FUORI":/o -v "$QUI":/q:ro pdf-raccolta bash /q/altri-dentro.sh; rm -f "$FUORI/_foto.jpg"
