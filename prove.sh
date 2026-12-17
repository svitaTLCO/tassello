#!/bin/bash
# Tutte le prove di Tassello, solo in locale: ./prove.sh  (con "pdf" solo quelle del motore PDF)
cd "$(dirname "$0")" || exit 1
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; bad=0
for f in ufficio/prove/pdf-*.mjs; do case "$f" in */pdf-base.mjs|*/pdf-pagina.mjs) continue;; esac; node "$f" || bad=1; done
if [ "$1" != pdf ]; then
  node ufficio/prove/misure.mjs | tail -1; [ "${PIPESTATUS[0]}" = 0 ] || bad=1
  for p in ufficio media grafica; do python3 $p/build.py --prova "$T" | tail -1; [ "${PIPESTATUS[0]}" = 0 ] || bad=1; done
fi
[ $bad = 0 ] && echo "Tutto riuscito." || echo "CI SONO PROVE FALLITE."; exit $bad
