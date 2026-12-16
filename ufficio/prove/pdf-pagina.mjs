// Pagina di prova del motore PDF: node ufficio/prove/pdf-pagina.mjs CARTELLA scrive CARTELLA/pdf-prova.html.
// Contiene i quattro sorgenti e la stessa regola di sicurezza di Tassello. Si apre con il browser da disco e non entra nella build.
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2]; if (!dir) { console.error('Uso: node ufficio/prove/pdf-pagina.mjs CARTELLA'); process.exit(2); }
const src = new URL('../src/', import.meta.url), read = n => fs.readFileSync(new URL(n, src), 'utf8');
const csp = /<meta http-equiv="Content-Security-Policy"[^>]*>/.exec(read('01-head.html'))[0];
const code = ['14-pdf-core.js', '14b-pdf-filters.js', '14c-pdf-fonts.js', '14d-pdf-render.js', '14e-pdf-images.js', '14f-pdf-color.js'].map(read).join('\n');
const page = `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8">${csp}<title>Prova del motore PDF</title>
<style>body{font:16px system-ui;margin:1.5rem;background:#eee;color:#111}label{margin-right:1rem}canvas{display:block;background:#fff;box-shadow:0 1px 6px #0005;margin:.5rem 0}#esito{white-space:pre-wrap}</style></head><body>
<h1>Prova del motore PDF</h1>
<p><label>PDF <input type="file" id="file" accept=".pdf,application/pdf"></label><label>Password <input id="password" type="password" autocomplete="off"></label><label>Scala <input id="scala" type="number" value="1.5" min=".1" max="8" step=".1"></label><label>Pagine al massimo <input id="massimo" type="number" value="20" min="1"></label></p>
<div id="esito" role="status"></div><div id="pagine"></div>
<script>
${code}
</script>
<script>
const $=id=>document.getElementById(id),csp=[];document.addEventListener('securitypolicyviolation',e=>csp.push(e.violatedDirective+' '+e.blockedURI));
// Il blocco più lungo dell'interfaccia: il tempo più lungo fra due giri del ciclo degli eventi.
const beat=new MessageChannel();let last=0,worst=0,beating=false;beat.port1.onmessage=()=>{const t=performance.now();worst=Math.max(worst,t-last);last=t;if(beating)beat.port2.postMessage(0)};
async function prova(){const f=$('file').files[0];if(!f)return null;const out={nome:f.name,byte:f.size,pagine:0,errore:null,avvisi:[],tempi:[],testo:[],csp};$('pagine').replaceChildren();$('esito').textContent='Apro…';
 last=performance.now();worst=0;beating=true;beat.port2.postMessage(0);const t0=performance.now();
 try{const doc=await pdfOpen(new Uint8Array(await f.arrayBuffer()),{password:$('password').value});out.pagine=doc.pages.length;out.apertura=Math.round(performance.now()-t0);
  for(let i=0;i<Math.min(doc.pages.length,+$('massimo').value);i++){const t=performance.now(),v=pdfViewport(doc.pages[i],+$('scala').value),c=document.createElement('canvas');c.width=Math.ceil(v.w);c.height=Math.ceil(v.h);$('pagine').append(c);const r=await pdfRender(doc,doc.pages[i],c.getContext('2d'),{scale:+$('scala').value});out.tempi.push(Math.round(performance.now()-t));out.testo.push(r.texts.map(x=>x.text).join(' ').slice(0,2000));if(!i)out.prima=Math.round(performance.now()-t0)}
  out.avvisi=doc.warnings.map(w=>w.code+(w.detail?' ('+w.detail+')':'')+(w.page==null?'':' pagina '+(w.page+1)))}catch(e){out.errore=e.code||String(e)}
 beating=false;out.blocco=Math.round(worst);$('esito').textContent=out.errore?'Errore: '+out.errore:out.pagine+' pagine. Prima pagina in '+out.prima+' ms, blocco più lungo '+out.blocco+' ms.\\nTempi: '+out.tempi.join(', ')+' ms\\nAvvisi: '+(out.avvisi.join('; ')||'nessuno')+(csp.length?'\\nVIOLAZIONI CSP: '+csp.join('; '):'');return out}
$('file').onchange=prova;
</script></body></html>`;
fs.mkdirSync(dir, { recursive: true }); const to = path.join(dir, 'pdf-prova.html'); fs.writeFileSync(to, page); console.log(to);
