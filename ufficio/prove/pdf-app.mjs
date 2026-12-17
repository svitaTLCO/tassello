// Prove dell'app PDF dentro Tassello Ufficio costruito, in Chrome vero: node ufficio/prove/pdf-app.mjs
// NOME=parte-del-nome esegue solo le prove che lo contengono. Senza Chrome le prove si saltano, e lo si dice.
import { test, eq, ok, run, makePdf, onePage, bytes } from './pdf-base.mjs';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { chrome, ufficio, wait } from './chrome.mjs';
if (!chrome) { console.log('App PDF in Chrome: SALTATA, Chrome non trovato (si può indicare con CHROME=percorso)'); process.exit(0); }
const U = await ufficio();
const prova = (name, fn, opt) => { if (!process.env.NOME || name.includes(process.env.NOME)) test(name, async () => { const a = await U.app(opt); try { await fn(a); a.clean(); } finally { await a.close(); } }); };

// Un documento di prova: una pagina per colore, con una scritta.
const HELV = '/Font<</F 9 0 R>>', FONT = { 9: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>' };
const pages = (list, extra = {}) => { const o = { 1: '<</Type/Catalog/Pages 2 0 R>>', ...FONT, ...extra }; const kids = list.map((p, i) => { const { c = '1 1 1', t = 'Pagina ' + (i + 1), box = '0 0 300 400', more = '', s = '' } = p, n = 20 + i * 2;
  o[n] = `<</Type/Page/Parent 2 0 R/MediaBox[${box}]/Contents ${n + 1} 0 R/Resources<<${HELV}>>${more}>>`; o[n + 1] = { s: `${c} rg 0 0 2000 2000 re f 0 g BT /F 24 Tf 40 300 Td (${t}) Tj ET ${s}` }; return n + ' 0 R'; });
  o[2] = `<</Type/Pages/Kids[${kids.join(' ')}]/Count ${kids.length}>>`; return o; };
const rosso = () => makePdf(pages([{ c: '1 0 0' }, { c: '1 .5 0' }])), blu = () => makePdf(pages([{ c: '0 0 1' }]));
// Colore al centro della prima tela visibile.
const COLORE = `const c=document.querySelector('#pdfPages canvas');if(!c)return null;return [...c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data].slice(0,3)`;

for (const [mode, nome] of [['word', 'Testo'], ['excel', 'Calcolo'], ['impagina', 'Impagina']]) prova(`un PDF aperto da ${nome} lascia intatto il lavoro di tutte le app`, async a => {
  await a.eval(`$('wordEditor').innerHTML='<p>Lettera <b>importante</b></p>';state.wordHTML='<p>Lettera <b>importante</b></p>';commitValue(2,3,'=1+2');return 1`);
  if (mode === 'impagina') await a.eval(`setMode('impagina');pgTplOpen(newPub(PG_PRESETS[0][0]),'');return 1`).then(() => a.until('!!Pg.p'));
  if (mode === 'excel') await a.eval(`setMode('excel');return 1`);
  const stato = `return JSON.stringify([sanitizeHTML($('wordEditor').innerHTML),state.sheets,state.wordTitle,state.excelTitle,Pg.p])`, prima = await a.eval(stato);
  await a.open(rosso(), 'relazione.pdf'); eq(await a.eval(COLORE), [255, 0, 0]);
  eq(await a.eval(`return [$('docTitle').value,document.title,$('switchPdf').getAttribute('aria-pressed'),document.documentElement.dataset.mode,$('pdfPane').classList.contains('hidden')]`), ['relazione', 'relazione — PDF · Tassello Ufficio', 'true', 'pdf', false]);
  ok((await a.said()).some(t => /relazione/.test(t) && /2 pagine/.test(t)), 'l’apertura non si annuncia');
  await a.eval(`setMode(arg)`, mode); eq(await a.eval(stato), prima); await a.key('Ctrl+Alt+p'); eq(await a.eval(`state.mode`), 'pdf'); eq(await a.eval(`Pv.doc.pages.length`), 2);
});
prova('un PDF trascinato in Impagina si apre nel lettore, non come immagine', async a => {
  await a.eval(`setMode('impagina');pgTplOpen(newPub(PG_PRESETS[0][0]),'');return 1`); await a.until('!!Pg.p'); const prima = await a.eval(`JSON.stringify(Pg.p)`);
  await a.drop([['volantino.pdf', rosso()]]); await a.until(`state.mode==='pdf'&&Pv.ready`); eq(await a.eval(COLORE), [255, 0, 0]); eq(await a.eval(`JSON.stringify(Pg.p)`), prima);
});
prova('un PDF compresso con Brotli, in un browser che non lo sa aprire, dice dove si apre', async a => {
  const f = Buffer.from('%PDF-2.0\n1 0 obj\n<</Type/XRef/W[1 2 1]/Size 5/Filter/BrotliDecode/Length 4/Root 2 0 R>>\nstream\nabcd\nendstream\nendobj\nstartxref\n9\n%%EOF', 'latin1');
  await a.pick(f, 'brotli.pdf'); await a.until(`/Errore/.test($('statusText').textContent)`); const t = await a.eval(`$('statusText').textContent`); ok(/Brotli/.test(t) && /Firefox/.test(t) && /Safari/.test(t), t);
});
prova('un PDF senza estensione giusta si riconosce dal contenuto', async a => { await a.pick(rosso(), 'scansione'); await a.until(`state.mode==='pdf'&&Pv.ready`); eq(await a.eval(`Pv.name`), 'scansione'); });
prova('un secondo PDF aperto mentre il primo si disegna resta da solo', async a => {
  const lento = makePdf(pages([{ c: '1 0 0', s: '1 0 0 rg ' + '0 0 300 400 re f '.repeat(400000) }, {}, {}]));
  await a.pick(lento, 'lento.pdf'); await a.until(`state.mode==='pdf'&&!!Pv.doc`); await a.open(blu(), 'svelto.pdf'); await wait(700);
  eq(await a.eval(`return [Pv.name,Pv.doc.pages.length,document.querySelectorAll('#pdfPages .pdf-page').length]`), ['svelto', 1, 1]); eq(await a.eval(COLORE), [0, 0, 255]);
});
prova('due PDF scelti uno dopo l’altro: vale l’ultimo', async a => { await a.drop([['uno.pdf', rosso()]]); await a.drop([['due.pdf', blu()]]); await a.until(`Pv.name==='due'&&Pv.ready`); await wait(300); eq(await a.eval(COLORE), [0, 0, 255]); });
prova('un file che non si apre dice perché e lascia aperto quello di prima', async a => {
  await a.open(rosso(), 'buono.pdf'); await a.said();
  for (const [b, re] of [[bytes('ciao'), /non è un PDF/], [bytes(''), /vuoto/], [makePdf({ 1: '<</Type/Catalog/Pages 2 0 R>>', 2: '<</Type/Pages/Kids[]/Count 0>>' }), /pagine/]]) {
    await a.pick(b, 'rotto.pdf'); await a.until(`window.detti.some(t=>/rotto/.test(t)&&!/…$/.test(t))`); const d = (await a.said()).join(' '); ok(re.test(d), d); eq(await a.eval(`Pv.name`), 'buono'); eq(await a.eval(COLORE), [255, 0, 0]);
  }
  a.clean();
});
prova('senza documento l’app PDF invita ad aprirne uno, anche da tastiera', async a => { await a.key('Ctrl+Alt+p'); eq(await a.eval(`return [state.mode,$('pdfStart').hidden,$('pdfWork').hidden,document.activeElement.id]`), ['pdf', false, true, 'pdfOpenBtn']); });
prova('ogni comando del registro, in PDF, non tocca le altre app e non fa errori', async a => {
  await a.eval(`window.print=()=>{};HTMLInputElement.prototype.click=function(){};HTMLAnchorElement.prototype.click=function(){};$('wordEditor').innerHTML='<p>Testo</p>';commitValue(0,0,'5');return 1`);
  for (const doc of [false, true]) { if (doc) await a.open(rosso(), 'r.pdf'); else await a.eval(`setMode('pdf')`);
    const bad = await a.eval(`const snap=()=>JSON.stringify([sanitizeHTML($('wordEditor').innerHTML),state.sheets,Pg.p]),was=snap(),out=[];
      for(const id of Object.keys(C)){if(/^switch/.test(id))continue;const p=handleAction(id);await new Promise(r=>setTimeout(r,0));if(!$('modalbg').hidden)$('modalbg').querySelector('#cancelDlg,.modal-actions button')?.click();closeMenu(false);if(!$('palettebg').hidden)closePalette?.(false);closeFilePanel(false);closeDrawer(false);
       await Promise.race([p,new Promise(r=>setTimeout(r,300))]);if(snap()!==was){out.push(id);break}if(state.mode!=='pdf'){out.push('app:'+id);setMode('pdf')}}return out`); eq(bad, []);
    const lost = await a.eval(`return Object.values(C).filter(c=>c.modes.includes('d')&&!c.native&&!PDF_ACTIONS[c.id]&&!ALL_APPS.has(c.id)).map(c=>c.id)`); eq(lost, []); }
});
prova('la copia scaricata è identica all’originale', async a => { const b = rosso(); await a.open(b, 'orig.pdf'); eq(await a.eval(`let got=null;const was=URL.createObjectURL;URL.createObjectURL=x=>{got=x;return was(x)};HTMLAnchorElement.prototype.click=function(){window.nome=this.download};handleAction('pdCopy');await new Promise(r=>setTimeout(r,50));URL.createObjectURL=was;const u=new Uint8Array(await got.arrayBuffer());return [window.nome,u.length,u.every((x,i)=>x===Pv.bytes[i]),got.type]`), ['orig.pdf', b.length, true, 'application/pdf']); });
// Le pagine a schermo.
const MAC = process.platform === 'darwin';
const molte = (n, more = false) => { const o = { 1: '<</Type/Catalog/Pages 2 0 R>>', 2: `<</Type/Pages/MediaBox[0 0 595 842]/Resources<<>>/Count ${n}/Kids[${Array.from({ length: n }, (_, i) => `${10 + i} 0 R`).join(' ')}]>>`, 3: { s: '1 0 0 rg 0 0 595 842 re f' }, 4: { s: '0 0 1 rg 0 0 595 842 re f' } }; for (let i = 0; i < n; i++) o[10 + i] = `<</Type/Page/Parent 2 0 R/Contents ${i % 2 ? 4 : 3} 0 R>>`; return more ? o : makePdf(o); };
const FERMA = `!Pv.pumping&&!Pv.timer`, TELE = `const l=[...document.querySelectorAll('#pdfPages canvas')];return {pagine:new Set(l.map(c=>c.parentNode)).size,punti:l.reduce((a,c)=>a+c.width*c.height,0),lato:Math.max(0,...l.map(c=>Math.max(c.width,c.height)))}`;
// Il punto del PDF (pagina, x, y) che sta al centro della vista, e dove sta a schermo un punto del PDF.
const DOVE = `const b=$('pdfScroll').getBoundingClientRect(),p=$('pdfPages').children[arg[0]].getBoundingClientRect(),page=Pv.doc.pages[arg[0]],v=pdfViewport(page,p.width/pdfViewport(page,1,false,Pv.turn).w,false,Pv.turn),m=v.matrix;return [p.left-b.left+m[0]*arg[1]+m[2]*arg[2]+m[4],p.top-b.top+m[1]*arg[1]+m[3]*arg[2]+m[5],$('pdfScroll').clientWidth/2,$('pdfScroll').clientHeight/2]`;
prova('2000 pagine: si apre subito e la memoria non cresce', async a => {
  const b = molte(2000); await a.eval(`window.t0=0;$('fileInput').addEventListener('change',()=>{window.t0=performance.now();const i=setInterval(()=>{if(Pv.ready){clearInterval(i);window.t1=performance.now()-window.t0}},5)},true);return 1`);
  await a.open(b, 'lungo.pdf'); await wait(60); const t = await a.eval('window.t1'); ok(t < 1000, `prima pagina dopo ${t} ms`);
  eq(await a.eval(`Pv.boxes.length`), 2000); await a.until(`$('pdfPages').querySelectorAll('.pdf-page').length===2000`, 8000);
  const max = await a.eval(`let worst=[0,0];const seen=()=>{const l=[...document.querySelectorAll('#pdfPages canvas')];worst=[Math.max(worst[0],new Set(l.map(c=>c.parentNode)).size),Math.max(worst[1],l.reduce((a,c)=>a+c.width*c.height,0))]};for(let i=0;i<200;i++){pdfGoTo(i*7919%2000);await new Promise(r=>setTimeout(r,i%5?4:60));seen()}return worst`);
  ok(max[0] <= 5 && max[1] < 96e6, `tele ${max}`); await a.eval(`pdfGoTo(1001)`); await a.until(FERMA); eq(await a.eval(`[Pv.page,$('pdfPageNo').value]`), [1001, '1002']);
  eq(await a.eval(`const c=pdfBoxOf(1001).querySelector('canvas');return [...c.getContext('2d').getImageData(9,9,1,1).data].slice(0,3)`), [0, 0, 255]);
});
prova('30.000 pagine: aprire, ingrandire e girare non bloccano oltre 100 ms', async a => {
  await a.eval(`window.lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.lt.push(Math.round(e.duration))}).observe({entryTypes:['longtask']});return 1`);
  await a.open(molte(30000), 'enorme.pdf'); await a.until(FERMA, 15000); await wait(400); const l = await a.eval(`window.lt.splice(0)`);
  const z = []; for (const c of ['pdfZoom(1.5)', 'pdfZoom(.5)', 'pdfRotate(90)', 'pdfGoTo(20000)', 'pdfRotate(-90)', 'pdfZoom(1)']) z.push(Math.round(await a.eval(`const t=performance.now();${c};$('pdfScroll').offsetHeight;return performance.now()-t`)));
  await wait(400); const m = await a.eval(`window.lt.splice(0)`); ok(Math.max(0, ...l, ...m) < 100 && Math.max(...z) < 100, `aprire: ${l} — dopo: ${m} — comandi: ${z}`);
  ok(Math.abs(await a.eval(`Pv.page`) - 19999) <= 1, 'la vista non è più alla pagina 20000'); await a.until(`$('pdfPages').querySelectorAll('.pdf-page').length===30000`, 12000); eq(await a.eval(`window.lt.filter(x=>x>=100)`), []);
});
prova('30.000 pagine: anche al massimo zoom si arriva all’ultima', async a => {
  await a.open(molte(30000), 'enorme.pdf'); await a.eval(`pdfZoom(4)`); await a.eval(`runCommand('pdLast')`); await wait(150); await a.until(FERMA, 15000);
  ok(await a.eval(`const s=$('pdfScroll'),r=pdfBoxOf(29999).getBoundingClientRect(),b=s.getBoundingClientRect();return Pv.page===29999&&r.top<b.bottom&&r.bottom>b.top&&r.height>50&&!!pdfBoxOf(29999).querySelector('canvas')`), 'l’ultima pagina non si raggiunge');
  const t = await a.eval(`const t=performance.now();pdfZoom(.5);const u=performance.now();pdfGoTo(15000);return [u-t,performance.now()-u]`); ok(t[0] < 700 && t[1] < 200, 'lento: ' + t);
});
prova('al 400% su uno schermo a doppia densità le linee restano nitide', async a => {
  await a.open(makePdf(onePage('.25 w 297.5 0 m 297.5 842 l 0 421 m 595 421 l S', '', {}, '/MediaBox[0 0 595 842]')), 'linee.pdf'); await a.eval(`pdfZoom(4)`); await wait(250); await a.until(FERMA);
  const r = await a.eval(`const b=$('pdfScroll').getBoundingClientRect(),x=b.left+$('pdfScroll').clientWidth/2,y=b.top+$('pdfScroll').clientHeight/2-40,l=[...document.querySelectorAll('#pdfPages canvas')].filter(c=>{const r=c.getBoundingClientRect();return r.left<x-30&&r.right>x+30&&r.top<y&&r.bottom>y}),c=l.at(-1),k=c.getBoundingClientRect(),d=c.getContext('2d').getImageData(Math.round((x-k.left)*2)-40,Math.round((y-k.top)*2),80,1).data,g=[];for(let i=0;i<80;i++)g.push(d[4*i]);return {g,scala:c.width/k.width,note:Object.values(Pv.notes).flat().map(n=>n.code)}`);
  eq(r.scala, 2); eq(r.note, []); const dark = r.g.filter(v => v < 60).length, soft = r.g.filter(v => v >= 60 && v < 250).length; ok(dark >= 2 && dark <= 3 && soft <= 2, 'linea sfocata: ' + r.g.filter(v => v < 250)); const t = await a.eval(TELE); ok(t.punti < 96e6 && t.lato <= 16384, JSON.stringify(t));
}, { scale: 2 });
prova('zoom, rotazione e finestra nuova non perdono il punto che si stava guardando', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0' }, { c: '0 1 0', box: '0 0 842 595' }, { c: '0 0 1' }, { c: '1 1 0' }])), 'punto.pdf');
  for (const [pg, x, y] of [[1, 421, 290], [2, 150, 250]]) { await a.eval(`const f=async()=>{${DOVE}};const [X,Y,cx,cy]=await f();$('pdfScroll').scrollTop+=Y-cy;$('pdfScroll').scrollLeft+=X-cx;return 1`, [pg, x, y]); await wait(80); const same = async why => { await wait(60); const p = await a.eval(DOVE, [pg, x, y]); ok(Math.abs(p[1] - p[3]) <= 4, `${why}, in verticale: ${p}`); return p; }, side = p => ok(Math.abs(p[0] - p[2]) <= 4, 'in orizzontale: ' + p);
    await same('inizio'); await a.eval(`pdfZoom(3)`); await same('zoom 3'); await a.eval(`pdfZoom(1.5)`); await same('zoom 1,5'); await a.eval(`pdfRotate(90)`); await same('a destra'); await a.eval(`pdfRotate(-90)`); await same('a sinistra'); await a.resize(900, 700); await same('finestra'); await a.resize(1280, 860); await same('finestra di prima'); await a.eval(`pdfZoom(1)`); }
  await a.eval(`setMode('word')`); await a.eval(`setMode('pdf')`); const p = await a.eval(DOVE, [2, 150, 250]); ok(Math.abs(p[1] - p[3]) <= 4, 'tornando da Testo: ' + p);
});
prova('lo zoom con la rotella tiene fermo il punto sotto il puntatore', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0' }, { c: '0 1 0' }])), 'rotella.pdf'); await a.eval(`pdfZoom(3.5)`); await a.eval(`$('pdfScroll').scrollLeft=90`); const q = await a.eval(`const b=$('pdfScroll').getBoundingClientRect();return [b.left+200,b.top+150,b.left,b.top]`), at = `const p=$('pdfPages').children[0].getBoundingClientRect();return [(arg[0]-p.left)/p.width,(arg[1]-p.top)/p.height,Pv.zoom]`;
  const was = await a.eval(at, q); await a.wheel(q[0], q[1], 0, -60, 2); await wait(120); const now = await a.eval(at, q); ok(now[2] > 3.6, 'zoom fermo a ' + now[2]); ok(Math.abs(now[1] - was[1]) < .004 && Math.abs(now[0] - was[0]) < .004, `${was} → ${now}`);
});
prova('pagine di misure e rotazioni diverse', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0', box: '0 0 300 400' }, { c: '0 1 0', box: '0 0 300 400', more: '/Rotate 90' }, { c: '0 0 1', box: '50 50 250 150' }, { c: '1 1 0', box: '0 0 100 100', more: '/UserUnit 2' }])), 'misure.pdf'); await a.eval(`pdfZoom(.75)`); await a.until(FERMA);
  eq(await a.eval(`[...$('pdfPages').children].map(p=>[p.getBoundingClientRect().width,p.getBoundingClientRect().height].map(Math.round))`), [[300, 400], [400, 300], [200, 100], [200, 200]]); await a.eval(`pdfRotate(90)`); eq(await a.eval(`[...$('pdfPages').children].map(p=>[p.getBoundingClientRect().width,p.getBoundingClientRect().height].map(Math.round))`), [[400, 300], [300, 400], [100, 200], [200, 200]]);
});
prova('scorrendo in fretta si disegna per prima la pagina su cui ci si ferma', async a => {
  const heavy = '1 0 0 rg ' + '0 0 300 300 re f 10 10 200 200 re f '.repeat(3000), n = 120, o = pages(Array.from({ length: n }, () => ({ c: '1 0 0' }))); for (const k in o) if (o[k]?.s) o[k] = { s: heavy };
  await a.open(makePdf(o), 'svelto.pdf'); await a.until(FERMA);
  const r = await a.eval(`const g=[],m=new MutationObserver(l=>{for(const x of l)for(const c of x.addedNodes)if(c.tagName==='CANVAS')g.push([[...$('pdfPages').children].indexOf(c.parentNode),stop,!!$('pdfPages').children[90].querySelector('canvas')])});let stop=false;m.observe($('pdfPages'),{childList:true,subtree:true});const s=$('pdfScroll'),P=$('pdfPages').children;for(let i=3;i<=90;i++){if(i===90)stop=true;s.scrollTop=P[i].offsetTop-8;await new Promise(r=>requestAnimationFrame(r))}while(Pv.pumping||Pv.timer||!P[90].querySelector('canvas'))await new Promise(r=>setTimeout(r,20));await new Promise(r=>setTimeout(r,200));m.disconnect();return g`);
  // Dopo la fermata nessun'altra pagina comincia prima della 90. La 90 può essere già partita prima, se si vedeva già dal fotogramma precedente.
  const dopo = r.filter(x => x[1] && x[0] !== 90 && !x[2]); eq(dopo, [], JSON.stringify(r)); ok(r.filter(x => !x[1]).length < 20, `disegnate ${r.filter(x => !x[1]).length} pagine per strada`);
});
prova('ostile: pagina enorme e pagina invisibile', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0', box: '0 0 14400 14400' }, { c: '0 1 0', box: '0 0 .02 .02' }, { c: '0 0 1' }, { c: '0 0 1', box: '0 0 14400 3' }])), 'strane.pdf');
  for (const z of [4, .25, 1]) for (const p of [0, 1, 3, 2]) { await a.eval(`pdfZoom(arg[0]),pdfGoTo(arg[1])`, [z, p]); await wait(200); await a.until(FERMA, 15000); const t = await a.eval(TELE); ok(t.lato <= 16384 && t.punti < 96e6, `${z} ${p} ${JSON.stringify(t)}`); }
  for (const f of ['width', 'page']) for (const p of [1, 3, 0]) { await a.eval(`pdfGoTo(arg[1]),pdfZoom(arg[0])`, [f, p]); await wait(150); await a.until(FERMA, 15000); ok(await a.eval(`Pv.zoom>=.005&&Pv.zoom<=8`)); }
}, { scale: 2 });
// La regione in cui sta il focus: è lei a dire la pagina allo screen reader.
const QUI = `document.activeElement.getAttribute('aria-label')`;
prova('comandi di pagina: barra, tasti, numero scritto e annunci', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0' }, { c: '0 1 0' }, { c: '0 0 1' }])), 'tre.pdf'); await a.said(400); const page = () => a.eval('Pv.page+1');
  await a.eval(`runCommand('pdNext')`); eq(await page(), 2); eq(await a.eval(QUI), 'Pagina 2 di 3'); eq(await a.said(500), []); await a.eval(`runCommand('pdLast')`); eq(await page(), 3); await a.said(500); await a.eval(`runCommand('pdNext')`); eq(await a.said(500), ['Pagina 3 di 3, l’ultima']);
  await a.eval(`runCommand('pdFirst')`); await a.said(400); await a.eval(`runCommand('pdPrev')`); eq(await a.said(500), ['Pagina 1 di 3, la prima']);
  await a.key('Ctrl+g'); eq(await a.eval(`document.activeElement.id`), 'pdfPageNo'); await a.eval(`document.activeElement.value='3'`); await a.key('Enter'); eq(await page(), 3); eq(await a.eval(QUI), 'Pagina 3 di 3'); eq(await a.said(500), []);
  for (const v of ['99', 'x', '']) { await a.key('Ctrl+g'); await a.eval(`document.activeElement.value=arg`, v); await a.key('Enter'); eq(await page(), 3); ok((await a.said(500)).some(t => /da 1 a 3/.test(t)), 'manca la spiegazione'); eq(await a.eval(`document.activeElement.id`), 'pdfPageNo'); await a.key('Escape'); eq(await a.eval(`[document.activeElement.id,$('pdfPageNo').value]`), ['pdfScroll', '3']); }
  await a.eval(`runCommand('zoomUp')`); ok((await a.said(400)).some(t => /^Zoom \d+%$/.test(t))); await a.eval(`runCommand('pdFitPage')`); ok(await a.eval(`const p=$('pdfPages').children[Pv.page].getBoundingClientRect(),s=$('pdfScroll');return p.height<=s.clientHeight&&p.width<=s.clientWidth`)); await a.eval(`runCommand('pdFitWidth')`); ok(await a.eval(`const p=$('pdfPages').children[Pv.page].getBoundingClientRect(),s=$('pdfScroll');return p.width<=s.clientWidth&&p.width>s.clientWidth-60`)); await a.eval(`runCommand('zoomReset')`); eq(await a.eval('Pv.zoom'), 1); await a.eval(`runCommand('pdTurnRight')`); eq(await a.eval('Pv.turn'), 90); ok((await a.said(400)).some(t => /ruotat/i.test(t)));
  // Ogni pulsante della barra fa davvero ciò che dice.
  const stato = () => a.eval(`JSON.stringify([Pv.page,Pv.zoom,Pv.fit,Pv.turn])`); await a.eval(`pdfGoTo(1)`); for (const k of await a.eval(`[...$('pdfBar').querySelectorAll('[data-action]')].map(b=>b.dataset.action)`)) { const prima = await stato(); await a.eval(`document.querySelector('#pdfBar [data-action='+arg+']').click()`, k); await wait(30); ok(await stato() !== prima, `il pulsante ${k} non fa nulla`); }
  await a.open(blu(), 'altro.pdf'); eq(await a.eval(`[Pv.page,Pv.turn,$('pdfPages').children.length,$('pdfPageNo').value]`), [0, 0, 1, '1']);
});
// Tastiera e screen reader.
prova('PagGiù, PagSu, Home e Fine portano il focus sulla pagina, che si dice una volta sola', async a => {
  await a.open(makePdf(pages([{}, {}, {}, {}])), 'q.pdf'); await a.eval(`pdfZoom('page')`); await a.said(500);
  for (const [k, n] of [['PageDown', 2], ['PageDown', 3], ['PageUp', 2], ['End', 4], ['Home', 1]]) { await a.key(k); eq(await a.eval(QUI), `Pagina ${n} di 4`, k); eq(await a.said(250), [], k); }
  await a.key('PageUp'); eq(await a.said(250), ['Pagina 1 di 4, la prima']);
  // Dal pulsante della barra il focus resta sul pulsante, e la pagina si annuncia.
  await a.eval(`const b=document.querySelector('#pdfBar [data-action=pdNext]');b.focus();b.click();return 1`); await wait(50); eq(await a.eval(`document.activeElement.dataset.action`), 'pdNext'); eq(await a.said(250), ['Pagina 2 di 4']);
});
prova('F6 gira fra barra, pagine, vista e stato senza trappole', async a => {
  await a.open(rosso(), 'giro.pdf'); const dove = () => a.eval(`regions().find(r=>r.contains(document.activeElement))?.id`), l = [await dove()]; eq(l[0], 'pdfScroll');
  for (let i = 0; i < 5; i++) { await a.key('F6'); l.push(await dove()); } eq(l[5], 'pdfScroll'); eq([...new Set(l)].sort(), ['bar', 'pdSidePaneTes', 'pdfBar', 'pdfScroll', 'statusbar']); for (let i = 4; i >= 0; i--) { await a.key('Maiusc+F6'); eq(await dove(), l[i]); }
  // Tab esce dalle pagine, in avanti e all'indietro.
  await a.eval(`$('pdfScroll').focus()`); await a.key('Tab'); eq(await dove(), 'pdfBar'); await a.key('Maiusc+Tab'); eq(await dove(), 'pdfScroll'); await a.key('Maiusc+Tab'); ok(await dove() !== 'pdfScroll', 'Maiusc+Tab non esce');
});
const DUE = { 20: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 21 0 R/Resources<</Font<</F 9 0 R>>>>/StructParents 0>>' };
const foto = { more: '', s: '' }, immagine = () => { const o = pages([{}]); o[20] = '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 21 0 R/Resources<</XObject<</I 30 0 R>>>>>>'; o[21] = { s: 'q 300 0 0 400 0 0 cm /I Do Q' }; o[30] = { d: '/Type/XObject/Subtype/Image/Width 2/Height 2/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'abcd' }; return makePdf(o); };
prova('descrizione della pagina: con tag, senza tag, immagine, vuota, con avvisi', async a => {
  const say = async () => { await a.until(TESTO, 8000, 0); await a.until(FERMA); await a.said(400); await a.eval(`document.activeElement.blur();$('pdfScroll').focus();return 1`); await a.key('Alt+Maiusc+i'); await wait(150); const d = await a.eval(`const b=$('modalbg');if(b.hidden)return null;const t=[...$('dlgBody').querySelectorAll('p:not(.hint)')].map(p=>p.textContent).join(' ');return t`); if (d !== null) await a.key('Escape'); return d ?? (await a.said(300)).join(' '); };
  await a.open(makePdf(brani()), 'senza.pdf'); eq(await say(), 'Pagina 1 di 2. Un titolo e 2 paragrafi. Ordine di lettura ricavato dalla posizione del testo.');
  const t = pages([{ t: '', s: `/H1 <</MCID 0>> BDC ${riga(40, 300, 'Capitolo')} EMC /P <</MCID 1>> BDC ${riga(40, 250, 'Testo')} EMC` }]); t[1] = '<</Type/Catalog/Pages 2 0 R/StructTreeRoot 50 0 R>>'; t[50] = '<</K[<</S/H1/Pg 20 0 R/K 0>><</S/P/Pg 20 0 R/K 1>>]>>'; await a.open(makePdf(t), 'con.pdf'); eq(await say(), 'Pagina 1 di 1. Un titolo e un paragrafo. Ordine di lettura indicato dal documento.');
  await a.open(immagine(), 'foto.pdf'); eq(await say(), 'Pagina 1 di 1. La pagina è un’immagine: non c’è testo da leggere.'); ok(await a.eval(`$('pdfPages').textContent.includes('La pagina è un’immagine')`), 'lo screen reader trova un vuoto');
  await a.open(molte(1), 'vuota.pdf'); eq(await say(), 'Pagina 1 di 1. La pagina non contiene testo.');
  await a.open(makePdf(pages([{ s: '/Manca Do /X sh' }])), 'rotta.pdf'); ok(/^Pagina 1 di 1\. Un paragrafo\. .*Avvisi: Manca una parte della pagina, come un’immagine o un tipo di carattere\.$/.test(await say().then(s => (globalThis.ultimo = s))), globalThis.ultimo);
});
prova('titolo dopo e titolo prima, anche in pagine non ancora lette', async a => {
  const l = Array.from({ length: 30 }, (_, i) => ({ t: i === 24 ? 'Lontano' : '', s: Array.from({ length: 12 }, (_, k) => riga(40, 280 - k * 14, `Riga ${k} della pagina ${i + 1} di testo normale`)).join('') })); l[0].t = 'Inizio';
  await a.open(makePdf(pages(l)), 'titoli.pdf'); await a.until(TESTO, 8000, 0); const qui = () => a.eval(`const e=document.activeElement;return [e.tagName,e.textContent,Pv.page]`);
  await a.key('Alt+Maiusc+PageDown'); await a.until(`document.activeElement.tagName==='H1'`); eq(await qui(), ['H1', 'Inizio', 0]); await a.key('Alt+Maiusc+PageDown'); await a.until(`document.activeElement.textContent==='Lontano'`); eq(await qui(), ['H1', 'Lontano', 24]); await a.said(400);
  await a.key('Alt+Maiusc+PageDown'); await wait(300); ok((await a.said(400)).some(t => /nessun altro titolo/i.test(t))); eq((await qui())[1], 'Lontano'); await a.key('Alt+Maiusc+PageUp'); await a.until(`document.activeElement.textContent==='Inizio'`); eq((await qui())[2], 0);
  // PagGiù funziona anche con il focus su un titolo.
  await a.eval(`pdfZoom('page')`); await a.key('PageDown'); eq(await a.eval(QUI), 'Pagina 2 di 30');
});
prova('panoramica del documento: pagine, lingua, titoli su cui andare', async a => {
  const l = [{ t: 'Uno', s: riga(40, 250, 'Testo che segue il primo titolo della prova') }, { t: '' }, { t: 'Due', s: riga(40, 250, 'Testo che segue il secondo titolo della prova') }], o = pages(l); o[1] = '<</Type/Catalog/Pages 2 0 R/Lang(en-GB)>>'; await a.open(makePdf(o), 'pano.pdf'); await a.key('Alt+Maiusc+d'); await a.until(`!$('modalbg').hidden`);
  const t = await a.eval(`$('dlgBody').textContent`); for (const w of ['3 pagine', 'inglese', 'Ordine di lettura ricavato dalla posizione del testo', 'Senza testo: pagina 2']) ok(t.includes(w), `manca «${w}» in: ${t}`); eq(await a.eval(`[...$('dlgBody').querySelectorAll('button')].map(b=>b.textContent)`), ['Uno, pagina 1', 'Due, pagina 3']);
  await a.eval(`[...$('dlgBody').querySelectorAll('button')].at(-1).click()`); await a.until(`$('modalbg').hidden`); await wait(100); eq(await a.eval(`[document.activeElement.textContent,Pv.page]`), ['Due', 2]);
});
prova('tutte le pagine arrivano allo screen reader, senza spostare focus e selezione', async a => {
  const l = Array.from({ length: 60 }, (_, i) => ({ s: riga(40, 250, `Parola${i + 1} della pagina`) })); await a.open(makePdf(pages(l)), 'sessanta.pdf'); await a.until(TESTO, 8000, 0);
  await a.eval(`const h=$('pdfPages').children[0].querySelector('h1'),p=$('pdfPages').children[0].querySelector('p');h.tabIndex=-1;h.focus();getSelection().selectAllChildren(p);return 1`); const prima = await a.eval(`getSelection().toString().trim()`);
  await a.until(`Pv.texts.size===60`, 15000); eq(await a.eval(`[document.activeElement.textContent,getSelection().toString().trim(),Pv.page]`), ['Pagina 1', prima, 0]);
  eq(await a.eval(`[...$('pdfPages').children].slice(0,3).map(e=>[e.getAttribute('role'),e.getAttribute('aria-label')])`), [1, 2, 3].map(n => ['group', `Pagina ${n} di 60`])); const { nodes } = await a.send('Accessibility.getFullAXTree'), t = nodes.filter(n => !n.ignored).map(n => n.name?.value || '').join('\n'); for (const n of [1, 30, 60]) ok(t.includes(`Parola${n} `), `la pagina ${n} non arriva allo screen reader`);
});
prova('documento lungo: oltre il limite c’è un pulsante nelle pagine vicine e al confine', async a => {
  const l = Array.from({ length: 260 }, (_, i) => ({ s: riga(40, 250, `Parola${i + 1} della pagina`) })); await a.open(makePdf(pages(l)), 'lungo.pdf'); await a.until(`Pv.full&&!Pv.reading`, 15000); ok(await a.eval(`Pv.texts.size<=63`), 'troppe pagine tenute'); ok(await a.eval(`!!$('pdfPages').children[Math.max(...Pv.texts.keys())+1].querySelector('.pdf-load')`), 'al confine manca');
  await a.eval(`pdfGoTo(240);return 1`); await wait(400); eq(await a.eval(`$('pdfPages').children[250].querySelector('button').textContent`), 'Carica il testo della pagina 251'); eq(await a.eval(`$('pdfPages').children[250].querySelector('button').tabIndex`), -1);
  await a.eval(`const b=$('pdfPages').children[250].querySelector('button');b.focus({preventScroll:true});b.click();return 1`); await a.until(`$('pdfPages').children[250].textContent.includes('Parola251')`); eq(await a.eval(QUI), 'Pagina 251 di 260'); ok(await a.eval(`!$('pdfPages').children[250].querySelector('button')`));
  // Andando in giro non si accumulano pagine, e quelle tolte ritrovano il pulsante.
  for (let p = 255; p > 204; p -= 5) { await a.eval(`pdfGoTo(arg)`, p); await a.until(TESTO, 8000, p); } ok(await a.eval(`Pv.texts.size<=66`), 'troppe pagine tenute'); ok(await a.eval(`const l=[...$('pdfPages').children],has=i=>!!l[i]?.querySelector('.pdf-text');return l.every((e,i)=>e.querySelector('.pdf-text,button')||Math.abs(i-Pv.page)>25&&has(i-1)===has(i)&&has(i+1)===has(i))`), 'una pagina vicina o di confine senza testo e senza pulsante');
});
prova('con axe-core nessun difetto A o AA, con tutti i temi', async a => {
  const { AXE } = process.env, fs = await import('node:fs'); if (!AXE || !fs.existsSync(AXE)) { console.log('  axe-core: SALTATA, si indica con AXE=percorso di axe.min.js'); return; } await a.send('Runtime.evaluate', { expression: fs.readFileSync(AXE, 'utf8') });
  const t = async dove => { for (const [theme, contrast] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) { await a.eval(`prefs.theme=arg[0];prefs.contrast=arg[1];applyPrefs();return 1`, [theme, contrast]); await wait(350); const r = await a.send('Runtime.evaluate', { expression: `axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}).then(r=>JSON.stringify(r.violations.map(v=>[v.id,v.nodes.length,v.nodes[0].html.slice(0,160),v.nodes[0].failureSummary])))`, awaitPromise: true, returnByValue: true }); eq(r.result.value, '[]', `${dove}, ${theme}${contrast ? ', contrasto' : ''}`); } };
  await a.eval(`setMode('pdf')`); await t('senza documento'); await a.open(makePdf(brani()), 'axe.pdf'); await a.until(TESTO, 8000, 1); await t('con documento'); await a.key('Ctrl+f'); await scrivi(a, 'pagina'); await t('ricerca'); await a.key('Escape'); await a.eval(`runCommand('pdOverview');return 1`); await a.until(`!$('modalbg').hidden`); await t('panoramica');
});
prova('a 320 pixel si usa tutto senza scorrere di lato', async a => {
  await a.open(makePdf(brani()), 'stretto.pdf'); await a.until(TESTO, 8000, 0); ok(await a.eval(`document.documentElement.scrollWidth<=innerWidth`), 'la finestra scorre di lato');
  eq(await a.eval(`return [...$('pdfBar').querySelectorAll('button,input')].filter(b=>b.offsetWidth).filter(b=>{const r=b.getBoundingClientRect();return r.left<0||r.right>innerWidth||r.width<24||r.height<24}).map(b=>b.getAttribute('aria-label')||b.textContent||b.id)`), []);
}, { width: 320, height: 640 });
// Il testo sopra le pagine.
const riga = (x, y, t, n = 11) => `BT /F ${n} Tf ${x} ${y} Td (${t}) Tj ET `;
const brani = () => pages([{ t: 'Titolo grande', s: riga(40, 250, 'Questa riga arriva quasi fino al bordo e la pa-') + riga(40, 236, 'rola divisa continua qui sotto, con la fine.') + riga(40, 200, 'Secondo paragrafo della pagina.') }, { t: 'Altra pagina', s: riga(40, 250, 'Testo della pagina due.') }]);
const TESTO = `Pv.texts.get(arg)?.el.isConnected`, COPIA = `const d=new DataTransfer(),e=new ClipboardEvent('copy',{clipboardData:d,bubbles:true,cancelable:true});(getSelection().anchorNode?.parentElement||document.body).dispatchEvent(e);return e.defaultPrevented?d.getData('text/plain'):null`;
// Dove sta a schermo un punto della pagina i, dato in coordinate del PDF.
const PUNTO = `const p=$('pdfPages').children[arg[0]].getBoundingClientRect(),m=pdfView(arg[0]).matrix;return [p.left+m[0]*arg[1]+m[2]*arg[2]+m[4],p.top+m[1]*arg[1]+m[3]*arg[2]+m[5]]`;
const tira = async (a, da, fin) => { const [x, y] = await a.eval(PUNTO, da), [X, Y] = await a.eval(PUNTO, fin), m = (type, x, y, buttons = 1) => a.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }); await m('mousePressed', x, y); for (let i = 1; i <= 8; i++) await m('mouseMoved', x + (X - x) * i / 8, y + (Y - y) * i / 8); await m('mouseReleased', X, Y, 0); };
prova('il testo si seleziona trascinando e si copia con gli spazi e i paragrafi giusti', async a => {
  await a.open(makePdf(brani()), 'brani.pdf'); await a.until(TESTO, 8000, 0); await a.until(TESTO, 8000, 1);
  eq(await a.eval(`[...$('pdfPages').children[0].querySelectorAll('h1,h2,h3,p')].map(e=>[e.tagName,e.textContent])`), [['H1', 'Titolo grande'], ['P', 'Questa riga arriva quasi fino al bordo e la parola divisa continua qui sotto, con la fine.'], ['P', 'Secondo paragrafo della pagina.']]);
  await tira(a, [0, 41, 253], [0, 290, 239]); eq(await a.eval(COPIA), 'Questa riga arriva quasi fino al bordo e la parola divisa continua qui sotto, con la fine.'); await tira(a, [0, 218, 239], [0, 133, 203]); const t = await a.eval(COPIA); ok(/^fine\.\nSecondo paragrafo$/.test(t) || /^ ?(la )?fine\.\nSecondo paragraf?o?$/.test(t), 'copiato: ' + t);
  await a.eval(`$('pdfScroll').scrollTop=150`); await wait(100); await tira(a, [0, 41, 203], [1, 160, 253]); const u = await a.eval(COPIA); ok(/^Secondo paragrafo della pagina\.\nAltra pagina\nTesto della pagina du?e?\.?$/.test(u), 'fra due pagine: ' + u);
  const [x, y] = await a.eval(PUNTO, [1, 60, 253]); await a.click(x, y, 1); await a.click(x, y, 2); eq((await a.eval(COPIA)).trim(), 'Testo'); await a.click(x, y, 3); eq(await a.eval(COPIA), 'Testo della pagina due.'); await a.click(x, y, 1); eq(await a.eval(`getSelection().isCollapsed`), true); eq(await a.eval(COPIA), null);
});
prova('a ogni zoom e rotazione lo strato di testo sta sopra le lettere', async a => {
  const o = pages([{ t: 'Posizione', s: riga(40, 250, 'Una riga di testo lunga a sufficienza per controllare') + 'BT /F 14 Tf 0 1 -1 0 280 60 Tm (di lato) Tj ET ' }]); await a.open(makePdf(o), 'posto.pdf'); await a.until(TESTO, 8000, 0);
  for (const [z, t] of [[1, 0], [.5, 0], [4, 0], [1.1, 90], [1.1, 180], [1.1, 270]]) { await a.eval(`pdfZoom(arg)`, z); await a.eval(`pdfRotate(arg-Pv.turn)`, t); await wait(60);
    for (const [frase, x, y, w, size, up] of [['Posizione', 40, 300, 104.04, 24, 0], ['Una riga di testo lunga a sufficienza per controllare', 40, 250, 0, 11, 0], ['di lato', 280, 60, 37.35, 14, 1]]) {
      const r = await a.eval(`const l=[];let on=null;const want=arg[0],w=document.createTreeWalker($('pdfPages').children[0].querySelector('.pdf-text'),4);let all='',nodes=[];while(w.nextNode()){nodes.push([all.length,w.currentNode]);all+=w.currentNode.data}const i=all.indexOf(want),at=k=>{for(let j=nodes.length;j--;)if(nodes[j][0]<=k)return [nodes[j][1],k-nodes[j][0]]};if(i<0)return 'manca: '+all;const g=document.createRange();g.setStart(...at(i));g.setEnd(...at(i+want.length));const b=g.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]`, [frase]);
      if (typeof r === 'string') throw Error(r); const end = w || await a.eval(`const t=Pv.texts.get(0).read.blocks.flatMap(b=>b.runs).find(r=>r.text.startsWith('Una riga')).t;return t.width`);
      const p1 = await a.eval(PUNTO, up ? [0, x, y] : [0, x, y]), p2 = await a.eval(PUNTO, up ? [0, x, y + end] : [0, x + end, y]), box = [Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.max(p1[0], p2[0]), Math.max(p1[1], p2[1])], k = z * 4 / 3, flat = Math.abs(p1[1] - p2[1]) < 1;
      // Lungo la riga i due estremi coincidono; di traverso la linea di base sta dentro.
      const e = flat ? [r[0] - box[0], r[2] - box[2]] : [r[1] - box[1], r[3] - box[3]], c = flat ? [r[1], box[1], r[3]] : [r[0], box[0], r[2]]; ok(e.every(v => Math.abs(v) <= 2), `${frase} a ${z}, ${t}°: ${e}`); ok(c[0] < c[1] + 1 && c[2] > c[1] - 1 && c[2] - c[0] < size * k * 1.5 + 2, `${frase} di traverso a ${z}, ${t}°: ${c}`); } }
});
prova('ostile: 150.000 scritte in una pagina non fermano l’app', async a => {
  const s = Array.from({ length: 150000 }, (_, i) => `BT /F 5 Tf ${i * 37 % 280} ${i * 91 % 390} Td (a${i}) Tj ET`).join('\n'); await a.open(makePdf(pages([{ t: 'x', s }, {}])), 'fitto.pdf'); await a.eval(`window.worst=0;let t=performance.now();const f=()=>{const n=performance.now();window.worst=Math.max(window.worst,n-t);t=n;setTimeout(f,0)};f();return 1`);
  await a.until(TESTO, 18000, 0); await wait(200); const w = await a.eval('window.worst'); ok(w < 1500, `ferma per ${Math.round(w)} ms`); ok(await a.eval(`$('pdfPages').querySelectorAll('*').length`) < 60000, 'troppi elementi'); ok(await a.eval(`$('pdfPages').textContent.includes('a149999')`), 'testo perso');
});
prova('con i tag: testo alternativo, lingua, spiegazioni e tabelle arrivano nel DOM', async a => {
  const m = (n, s) => `/P<</MCID ${n}>>BDC ${s} EMC `, o = { ...pages([{ t: '', s: '' }]), 1: '<</Type/Catalog/Pages 2 0 R/Lang(it)/StructTreeRoot 50 0 R>>', 21: { s: m(0, '0 0 9 9 re f') + m(1, riga(40, 300, 'Hello there')) + m(2, riga(40, 280, 'ONU')) + m(3, riga(40, 260, 'Nome')) + m(4, riga(90, 260, 'Anni')) + m(5, riga(40, 245, 'Anna')) + m(6, riga(90, 245, '30')) + m(7, riga(40, 200, 'uno')) + m(8, riga(40, 185, 'due')) }, 50: '<</K[51 0 R]>>' };
  const k = (s, n, more = '') => `<</S/${s}/Pg 20 0 R/K[${n}]${more}>>`; o[51] = k('Document', k('Figure', 0, '/Alt(Un gatto <b>grasso</b>)') + k('P', 1, '/Lang(en)') + k('P', k('Span', 2, '/E(Nazioni Unite)')) + k('Table', k('TR', k('TH', 3) + k('TH', 4)) + k('TR', k('TD', 5) + k('TD', 6))) + k('L', k('LI', 7) + k('LI', 8)));
  await a.open(makePdf(o), 'tag.pdf'); await a.until(TESTO, 8000, 0);
  eq(await a.eval(`const t=$('pdfPages').querySelector('.pdf-text'),q=s=>t.querySelector(s);return [t.lang,q('[role=img]').getAttribute('aria-label'),q('[lang=en]').textContent,q('abbr').title,q('abbr').textContent.trim(),[...t.querySelectorAll('tr')].map(r=>[...r.children].map(c=>c.getAttribute('role')+':'+c.textContent)),[...t.querySelectorAll('ul>li')].map(l=>l.textContent),!!q('b')]`), ['it', 'Un gatto <b>grasso</b>', 'Hello there', 'Nazioni Unite', 'ONU', [['columnheader:Nome', 'columnheader:Anni'], ['cell:Anna', 'cell:30']], ['uno', 'due'], false]);
  const { nodes } = await a.send('Accessibility.getFullAXTree'), say = nodes.filter(n => !n.ignored).map(n => n.role?.value + ':' + (n.name?.value || '')); for (const want of ['image:Un gatto <b>grasso</b>', 'columnheader:Nome', 'cell:30']) ok(say.includes(want), want + ' non arriva allo screen reader: ' + say.filter(s => /img|image|cell|table|column/i.test(s)).join(' | '));
  await a.open(makePdf(brani()), 'dopo.pdf'); await a.until(TESTO, 8000, 0); eq(await a.eval(`$('pdfPages').textContent.includes('Hello')`), false);
});
// Pagina con tag fatta di pezzi: [contenuto, elemento]. Ogni elemento è [tipo, figli o numero, altro].
const conTag = (parti, albero, more = '', page = '') => { const o = { ...pages([{ t: '', s: '', more: page }]), 1: `<</Type/Catalog/Pages 2 0 R/StructTreeRoot 50 0 R${more}>>`, 21: { s: parti.map((c, n) => c.startsWith('!') ? c.slice(1) : `/P<</MCID ${n}>>BDC ${c} EMC `).join('') } }; const el = ([t, k, m = '']) => `<</S/${t}/Pg 20 0 R/K[${(Array.isArray(k) ? k : [k]).map(x => Array.isArray(x) ? el(x) : x).join(' ')}]${m}>>`; o[50] = `<</K[${albero.map(el).join('')}]>>`; return o; };
const FOGLIO = `const t=$('pdfPages').querySelector('.pdf-text'),q=s=>t.querySelector(s),all=s=>[...t.querySelectorAll(s)];`;
prova('parole intere allo screen reader anche se il PDF le scrive a lettere', async a => {
  let x = 40, s = ''; const w = { i: 2.442, l: 2.442 }; for (const c of 'Molto vicine') { s += riga(x.toFixed(3), 250, c); x += { M: 9.163, o: 6.116, l: 2.442, t: 3.058, v: 5.5, i: 2.442, c: 5.5, n: 6.116, e: 6.116, ' ': 3.058 }[c]; }
  await a.open(makePdf(pages([{ t: '', s: s + riga(40, 200, 'Testo normale') }])), 'lettere.pdf'); await a.until(TESTO, 8000, 0);
  eq(await a.eval(FOGLIO + `return [t.getAttribute('lang'),all('p')[0].textContent.trim(),all('p')[0].querySelectorAll('.b').length]`), ['', 'Molto vicine', 1]);
  // Le lettere trasparenti restano sopra quelle vere.
  const r = await a.eval(FOGLIO + `const n=all('p')[0].querySelector('.b').firstChild,g=document.createRange(),p=$('pdfPages').children[0].getBoundingClientRect(),k=pdfPx();return [0,5,11].map(i=>{g.setStart(n,i);g.setEnd(n,i+1);const b=g.getBoundingClientRect();return Math.round((b.left+b.right)/2/k-p.left/k)})`); for (const [i, v] of [[0, 44.6], [1, 68], [2, 99]]) ok(Math.abs(r[i] - v) < 7, r.join());
  await tira(a, [0, 41, 253], [0, 110, 253]); eq(await a.eval(COPIA), 'Molto vicine');
});
prova('tabelle con tag: intestazioni di riga, celle unite e vuote, campi dentro le celle', async a => {
  const o = conTag([riga(40, 300, 'Anno'), riga(120, 300, 'Vendite'), riga(40, 280, 'Nord'), riga(120, 280, '12'), riga(180, 280, '15'), riga(40, 260, 'Sud'), riga(180, 260, '9')], [['Table', [['TR', [['TH', 0], ['TH', 1, '/A<</O/Table/ColSpan 2/Scope/Column>>']]], ['TR', [['TH', 2], ['TD', 3], ['TD', 4]]], ['TR', [['TH', 5, '/A<</O/Table/Scope/Row>>'], ['TD', []], ['TD', 6]]]]]]);
  await a.open(makePdf(o), 'celle.pdf'); await a.until(TESTO, 8000, 0);
  eq(await a.eval(FOGLIO + `return all('tr').map(r=>[...r.children].map(c=>[c.getAttribute('role'),c.colSpan,c.textContent.trim()]))`), [[['columnheader', 1, 'Anno'], ['columnheader', 2, 'Vendite']], [['rowheader', 1, 'Nord'], ['cell', 1, '12'], ['cell', 1, '15']], [['rowheader', 1, 'Sud'], ['cell', 1, ''], ['cell', 1, '9']]]);
  await a.eval(`getSelection().selectAllChildren($('pdfPages'))`); eq(await a.eval(COPIA), 'Anno\tVendite\nNord\t12\t15\nSud\t\t9');
});
prova('elenchi annidati, codice con i suoi a capo, titoli oltre il sesto livello', async a => {
  const o = conTag([riga(40, 300, 'Uno'), riga(60, 285, 'Dentro'), riga(40, 270, 'Due'), riga(40, 250, 'if x:') + riga(60, 238, 'y'), riga(40, 200, 'Settimo')], [['L', [['LI', [['LBody', [0, ['L', [['LI', 1]]]]]]], ['LI', 2]]], ['Code', 3], ['H7', 4]]);
  await a.open(makePdf(o), 'vario.pdf'); await a.until(TESTO, 8000, 0);
  eq(await a.eval(FOGLIO + `return [all(':scope>ul>li').length,all('ul ul>li').map(l=>l.textContent.trim()),all('pre').map(p=>p.textContent.trim()),all('[role=heading]').map(h=>[h.getAttribute('aria-level'),h.textContent.trim()])]`), [2, ['Dentro'], ['if x:\ny'], [['7', 'Settimo']]]);
  await a.eval(`getSelection().selectAllChildren($('pdfPages'))`); eq(await a.eval(COPIA), 'Uno\nDentro\nDue\nif x:\ny\nSettimo'); await a.key('Alt+Maiusc+PageDown'); await a.until(`document.activeElement.textContent.trim()==='Settimo'`);
});
prova('immagini senza descrizione, campi e testi dell’app: nome, lingua e posto giusti', async a => {
  const img = 'q 80 0 0 60 40 100 cm /I Do Q', o = conTag([img, riga(40, 300, 'The text')], [['Figure', 0, '/A<</O/Layout/BBox[40 100 120 160]>>'], ['P', 1]], '/Lang(en)/AcroForm<</Fields[60 0 R 61 0 R]>>', '/Annots[60 0 R 61 0 R]'); o[30] = { d: '/Type/XObject/Subtype/Image/Width 2/Height 2/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'abcd' }; o[20] = o[20].replace('<</Font', '<</XObject<</I 30 0 R>>/Font');
  o[60] = '<</Type/Annot/Subtype/Widget/FT/Tx/T(NOM)/V(Smith)/Rect[40 40 140 60]/P 20 0 R>>'; o[61] = '<</Type/Annot/Subtype/Widget/FT/Tx/T(undefined)/Rect[40 10 140 30]/P 20 0 R>>';
  await a.open(makePdf(o), 'campi.pdf'); await a.until(TESTO, 8000, 0);
  eq(await a.eval(FOGLIO + `const f=q('[role=img]');return [t.lang,f.getAttribute('aria-label'),f.lang,all('p.say').map(p=>p.textContent),all('.say .mute').map(p=>p.lang)]`), ['en', 'Immagine senza descrizione', 'it', ['Campo NOM: Smith', 'Campo senza nome: vuoto'], ['it', 'it']]);
  // Ogni scritta che si sente sta dove sta la cosa nella pagina, e non intralcia il mouse.
  const qui = await a.eval(FOGLIO + `const p=$('pdfPages').children[0].getBoundingClientRect(),k=pdfPx();return [q('[role=img]'),all('p.say')[0]].map(e=>{const r=e.getBoundingClientRect();return [r.left-p.left,r.top-p.top,r.width,r.height].map(v=>Math.round(v/k)).concat(getComputedStyle(e).pointerEvents)})`); eq(qui, [[40, 240, 80, 60, 'none'], [40, 340, 100, 20, 'none']]);
  await a.said(300); await a.key('Alt+Maiusc+i'); await wait(150); ok((await a.eval(`$('dlgBody').textContent`)).includes('un’immagine senza descrizione'), 'la descrizione tace le immagini');
});
prova('spiegazioni, testo in parte illeggibile, scritte di contorno', async a => {
  const o = conTag([riga(40, 300, 'ON') + riga(54, 300, 'U') , riga(40, 280, 'Corpo del testo'), '!/Artifact BMC ' + riga(40, 20, 'Riservato') + 'EMC '], [['P', [['Span', 0, '/E(Nazioni Unite)']]], ['P', 1]]);
  await a.open(makePdf(o), 'contorno.pdf'); await a.until(TESTO, 8000, 0);
  eq(await a.eval(FOGLIO + `return [all('abbr').length,q('abbr').title,all('[aria-hidden=true]').map(e=>e.textContent.trim())]`), [1, 'Nazioni Unite', ['Riservato']]);
  await a.eval(`getSelection().selectAllChildren($('pdfPages'))`); ok(!(await a.eval(COPIA)).includes('Riservato'), 'Ctrl+A copia anche il contorno'); await tira(a, [0, 39, 23], [0, 100, 23]); eq(await a.eval(COPIA), 'Riservato');
  const { nodes } = await a.send('Accessibility.getFullAXTree'); ok(!nodes.some(n => !n.ignored && /Riservato/.test(n.name?.value || '')), 'lo screen reader legge il contorno');
  const strano = pages([{ t: 'Si legge', s: 'BT /G 11 Tf 40 250 Td <F100F101F102F103F104F105F106F107F108F109F10AF10BF10CF10DF10EF10F> Tj ET ' }], { 30: '<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/X/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/DW 500>>]>>' }); strano[20] = strano[20].replace('<</Font<<', '<</Font<</G 30 0 R');
  await a.open(makePdf(strano), 'strano.pdf'); await a.until(TESTO, 8000, 0); eq(await a.eval(FOGLIO + `return [q('.why').textContent,q('.why').lang]`), ['Una parte del testo di questa pagina non si può leggere.', 'it']);
});
// Segnalibri, miniature e link.
const libro = () => { const l = Array.from({ length: 5 }, (_, i) => ({ t: 'Capitolo ' + (i + 1), s: riga(40, 250, 'Testo del capitolo ' + (i + 1)) + (i ? '' : riga(40, 200, 'Vedi il capitolo quattro oppure il sito web') + riga(40, 180, 'Vedi lo script e altro')) })); const o = pages(l), a = (n, box, s) => { o[n] = `<</Type/Annot/Subtype/Link/Rect[${box}]${s}>>`; };
  o[1] = '<</Type/Catalog/Pages 2 0 R/Outlines 50 0 R/PageLabels<</Nums[0<</S/r>>2<</S/D>>]>>>>'; o[50] = '<</First 51 0 R>>'; o[51] = '<</Title(Primo <b>capitolo</b>)/Dest[20 0 R/Fit]/First 53 0 R/Count -1/Next 52 0 R>>'; o[52] = '<</Title(Quarto)/Dest[26 0 R/XYZ 0 265 0]>>'; o[53] = '<</Title(Sotto il primo)/Dest[22 0 R/Fit]>>';
  a(60, '64 197 152 211', '/Dest[26 0 R/XYZ 0 265 0]'); a(61, '198 197 250 211', '/A<</S/URI/URI(https://xn--pple-43d.com/a?b=1)>>'); a(62, '64 177 104 191', '/A<</S/JavaScript/JS(app.alert(1))>>'); a(63, '200 20 260 60', '/Dest[24 0 R/Fit]/Contents(Al terzo)'); o[20] = o[20].replace('/Parent', '/Annots[60 0 R 61 0 R 62 0 R 63 0 R]/Parent'); return makePdf(o); };
const QUALE = `$(document.activeElement.getAttribute('aria-activedescendant')).querySelector('.n').textContent`;
const LINK = `return [...$('pdfPages').children[0].querySelectorAll('[role=link]')].map(e=>[e.getAttribute('aria-label')||e.textContent.trim(),e.getAttribute('aria-disabled'),e.tabIndex])`;
prova('link: nome, clic, Invio e ritorno', async a => {
  await a.open(libro(), 'libro.pdf'); await a.until(TESTO, 8000, 0); await a.until(`Pv.texts.size===5`); eq(await a.eval(LINK), [['il capitolo quattro', null, 0], ['sito web', null, 0], ['lo script, collegamento non disponibile: esegue uno script', 'true', 0], ['Al terzo', null, 0]]);
  // Con il mouse, nel punto in cui si vede.
  const [x, y] = await a.eval(PUNTO, [0, 100, 203]); await a.click(x, y); await a.until('Pv.page===3'); await wait(100); eq(await a.eval(`document.activeElement.textContent`), 'Testo del capitolo 4'); await a.key('Alt+ArrowLeft'); await a.until('Pv.page===0'); await wait(60);
  eq(await a.eval(`document.activeElement.textContent.trim()`), 'il capitolo quattro'); await a.key('Enter'); await a.until('Pv.page===3'); await a.key('Alt+ArrowLeft'); await a.until('Pv.page===0');
  // Trascinando sopra un link si sceglie il testo, senza aprirlo.
  await tira(a, [0, 41, 203], [0, 150, 203]); await wait(80); eq([await a.eval('Pv.page'), /^Vedi il capitolo/.test(await a.eval(COPIA))], [0, true]);
  await a.eval(`window.aperti=[];window.open=(...l)=>{window.aperti.push(l);return null};document.querySelector('.pdf-text [role=link]:nth-of-type(1)');return 1`);
  const clic = async (n) => { await a.eval(`const e=$('pdfPages').children[0].querySelectorAll('[role=link]')[arg];e.focus();e.click();return 1`, n); await wait(120); };
  await clic(1); eq(await a.eval(`[$('modalbg').hidden,window.aperti.length]`), [false, 0]); const t = await a.eval(`$('dlgBody').textContent`); for (const w of ['https://xn--pple-43d.com/a?b=1', 'Sito: xn--pple-43d.com', 'imitarne']) ok(t.includes(w), `manca ${w} in ${t}`); await a.key('Escape'); eq(await a.eval(`[window.aperti.length,document.activeElement.textContent.trim()]`), [0, 'sito web']);
  await clic(1); await a.eval(`$('okDlg').click()`); await wait(50); eq(await a.eval('window.aperti'), [['https://xn--pple-43d.com/a?b=1', '_blank', 'noopener,noreferrer']]); await a.said(300); await clic(2); ok((await a.said(400)).some(t => /esegue uno script/.test(t))); eq(await a.eval('window.aperti.length'), 1);
});
prova('numero di pagina sbagliato: l’errore resta scritto vicino al campo e cita i numeri del documento', async a => {
  await a.open(libro(), 'libro.pdf'); await a.until('Pv.ready'); await a.eval(`$('pdfPageNo').focus();$('pdfPageNo').value='zz';return 1`); await a.key('Enter'); await wait(4500);
  const e = await a.eval(`const e=$('pdfPageErr'),r=e.getBoundingClientRect(),c=getComputedStyle(e);return [e.textContent,r.width>40&&r.height>8&&c.clip!=='rect(0px, 0px, 0px, 0px)',getComputedStyle($('pdfPageNo')).outlineStyle+'|'+getComputedStyle($('pdfPageNo')).borderColor]`);
  ok(/stampato sulla pagina, per esempio i$/.test(e[0]) && /1 a 5/.test(e[0]), e[0]); ok(e[1], 'non si vede'); ok(!/none\|/.test(e[2]) || /rgb\((1[5-9]\d|2\d\d), \d{1,2}, /.test(e[2]), 'il campo non cambia: ' + e[2]);
  await a.eval(`$('pdfPageNo').value='2';return 1`); await a.key('Enter'); eq(await a.eval(`$('pdfPageErr').textContent`), '');
});
prova('avvisi: arrivando su una pagina con avvisi lo si sente, e un file riparato lo dice all’apertura', async a => {
  await a.open(makePdf(pages([{}, { s: '/Manca Do' }, {}])), 'av.pdf'); await a.until('Pv.ready'); await a.eval(`$('pdfScroll').focus();return 1`); await a.said();
  await a.key('Alt+PageDown'); await a.until('Pv.page===1'); await wait(600); ok((await a.said(400)).some(t => /1 avviso in questa pagina/.test(t)), 'l’avviso non si sente');
  await a.key('Alt+PageDown'); await a.until('Pv.page===2'); await wait(400); await a.said(); await a.key('Alt+PageUp'); await a.until('Pv.page===1'); await wait(600); ok((await a.said(400)).some(t => /avviso/.test(t)), 'tornando non si sente');
  const rotto = Buffer.from(makePdf(pages([{}]))).toString('latin1').replace(/startxref\s+\d+/, 'startxref 999999'); await a.said(); await a.open(Buffer.from(rotto, 'latin1'), 'rotto.pdf'); await a.until('Pv.ready');
  ok((await a.said(600)).some(t => /riparato/.test(t)), 'il file riparato non si dice');
});
prova('segnalibri e miniature: la voce attiva si vede bene anche col tema scuro e con i colori forzati', async a => {
  await a.open(libro(), 'libro.pdf'); await a.until(TESTO, 8000, 0); await a.eval(`$('pdSidePaneTes').click();return 1`); await a.until(`!$('pdSidePane').hidden`); await a.eval(`$('pdfMarks').focus();return 1`); await a.key('ArrowDown');
  const stile = `const e=document.querySelector('#pdfMarks .lb-item.active'),c=getComputedStyle(e);return [c.outlineStyle,parseFloat(c.outlineWidth)>=2,e.getAttribute('aria-selected')]`;
  eq(await a.eval(stile), ['solid', true, 'true']); await a.eval(`document.documentElement.dataset.theme='dark';return 1`); eq(await a.eval(stile), ['solid', true, 'true']);
  await a.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); eq(await a.eval(stile), ['solid', true, 'true']);
  const tabs = await a.eval(`return [...document.querySelectorAll('.pdf-tabs [role=tab]')].map(t=>{const c=getComputedStyle(t);return c.outlineStyle+' '+c.borderTopWidth+' '+c.textDecorationLine})`); ok(tabs[0] !== tabs[1], 'le linguette si confondono: ' + tabs.join(' | '));
  await a.send('Emulation.setEmulatedMedia', { features: [] });
});
prova('anello del fuoco nel testo: almeno 2 punti sullo schermo, anche dopo aver cambiato lo zoom', async a => {
  await a.open(libro(), 'libro.pdf'); await a.until(TESTO, 8000, 0); await a.eval(`$('pdfScroll').focus();return 1`); await a.key('Alt+Maiusc+PageDown'); await a.until(`document.querySelector('.pdf-ring')`);
  const spessore = `const r=document.querySelector('.pdf-ring');if(!r)return 0;const s=r.getBoundingClientRect().width/r.offsetWidth,c=getComputedStyle(r),m=c.boxShadow.match(/0px 0px 0px ([\\d.]+)px/),b=c.borderTopStyle==='solid'?parseFloat(c.borderTopWidth):0;return Math.max(m?+m[1]:0,b)*s`;
  ok(await a.eval(spessore) >= 1.95, 'al 100%: ' + await a.eval(spessore)); for (let i = 0; i < 4; i++) await a.key('-'); await wait(400); await a.until(`document.querySelector('.pdf-ring')`); const t = await a.eval(spessore); ok(t >= 1.95, 'dopo lo zoom: ' + t);
});
prova('ricerca: il risultato corrente si distingue anche per la forma, non solo per il colore', async a => {
  await a.open(libro(), 'libro.pdf'); await a.until(TESTO, 8000, 0); await a.eval(`openFind();$('findText').value='capitolo';runFind();return 1`); await a.until(`CSS.highlights.get('pdf-cur')?.size`, 8000);
  const st = await a.eval(`const e=document.querySelector('.pdf-text span'),c=getComputedStyle(e,'::highlight(pdf-cur)'),d=getComputedStyle(e,'::highlight(pdf-all)');return [c.textDecorationLine,d.textDecorationLine]`);
  eq(st, ['underline', 'none']);
});
prova('titoli trovati: compaiono mentre si legge, senza dire il falso, e la voce scelta resta', async a => {
  const body = Array.from({ length: 30 }, (_, k) => riga(40, 280 - k * 8, `Riga ${k} con un po di testo normale da leggere`, 7)).join('');
  await a.open(makePdf(pages(Array.from({ length: 260 }, (_, i) => ({ t: 'Capitolo ' + (i + 1), s: body })))), 'lungo.pdf'); await a.eval(`$('pdSidePaneTes').click();return 1`); await wait(100);
  ok(!/non si trovano titoli/.test(await a.eval(`$('pdfMarkNote').textContent`)), 'dice che non ci sono titoli mentre legge');
  // Nello stesso istante: l'elenco c'è già ma non è completo, quindi i titoli arrivano mentre si legge.
  eq(await a.until(`PDF_TREE.list.length>0&&String(PDF_TREE.list.length<200&&Pv.headsDone!==Pv.doc)`, 20000), 'true', 'i titoli arrivano solo alla fine');
  await a.until(`!Pv.reading&&PDF_TREE.list.length>=200`, 60000); await a.eval(`$('pdfMarks').focus();return 1`); for (let i = 0; i < 5; i++) await a.key('ArrowDown'); eq(await a.eval(`PDF_TREE.at`), 5);
  await a.eval(`pdfSideTab('thumbs');$('pdfThumbs').focus();return 1`); await a.key('End'); await a.key('Enter'); await wait(1500); await a.until(`!Pv.reading`, 20000); eq(await a.eval(`PDF_TREE.at`), 5);
});
prova('riquadro ridotto: i titoli trovati non si chiamano segnalibri', async a => {
  await a.open(makePdf(brani()), 'senza.pdf'); await a.until(`/titoli trovati/.test($('pdfMarkNote').textContent)`); const l = await a.eval(`$('pdSidePaneTes').getAttribute('aria-label')`); ok(/2 titoli trovati/.test(l) && !/segnalib.*2|2 segnalib/.test(l), l);
  await a.open(libro(), 'libro.pdf'); await a.until(`Pv.own`); ok(/3 segnalibri/.test(await a.eval(`$('pdSidePaneTes').getAttribute('aria-label')`)));
});
prova('il testo del documento si legge nella sua lingua: cursore, ricerca, titoli trovati', async a => {
  await a.open(makePdf(Object.assign(brani(), { 1: '<</Type/Catalog/Pages 2 0 R/Lang(en-GB)>>' })), 'en.pdf'); await a.until('Pv.texts.size===2'); await a.until(`/titoli trovati/.test($('pdfMarkNote').textContent)`);
  await a.key('F7'); await a.key((MAC ? 'Alt' : 'Ctrl') + '+ArrowRight'); await wait(200); eq(await a.eval(`[...$('srLive').querySelectorAll('[lang]')].map(e=>e.lang+':'+e.textContent)`), ['en-GB:Titolo']); await a.key('Escape');
  await a.eval(`openFind();$('findText').value='riga';runFind();return 1`); await a.until(`/di/.test($('findCount').textContent)`, 8000); ok(await a.eval(`$('findCount').querySelector('[lang=en-GB]')?.textContent.includes('riga')`), 'il contesto della ricerca non ha la lingua');
  await a.eval(`closeFind(false);$('pdSidePaneTes').click();return 1`); await a.until(`!$('pdSidePane').hidden&&$('pdfMarks').querySelector('[role=treeitem]')`); eq(await a.eval(`[...$('pdfMarks').querySelectorAll('[role=treeitem] .n')].map(e=>e.closest('[lang]')?.lang)`), ['en-GB', 'en-GB']);
});
prova('F6 sul documento: un nome solo; panoramica senza doppioni; lo zoom si trova nella barra', async a => {
  await a.open(rosso(), 'r.pdf'); await a.until('Pv.ready'); await a.eval(`$('pdfBar').querySelector('button').focus();return 1`); await a.said();
  for (let i = 0; i < 6 && !(await a.eval(`document.activeElement.id==='pdfScroll'`)); i++) await a.key('F6'); eq(await a.eval(`document.activeElement.id`), 'pdfScroll'); const d = await a.said(300);
  ok(!d.some(t => /Documento PDF/.test(t)) || await a.eval(`$('pdfViewTitle').textContent==='Documento PDF'`), 'due nomi: ' + d.join(' | '));
  await a.eval(`runCommand('pdOverview');return 1`); await a.until(`$('pdfSum')`); await wait(100); ok(await a.eval(`const d=$('modal').getAttribute('aria-describedby'),e=d&&document.getElementById(d);return !e||!e.contains(document.activeElement)`), 'riassunto letto due volte'); await a.key('Escape');
  const z = await a.eval(`const e=$('pdfZoomInfo');return [e.getAttribute('aria-hidden'),e.textContent]`); ok(z[0] !== 'true' && /Zoom.*100%/.test(z[1]), JSON.stringify(z));
});
prova('copia di molte pagine: si ferma con Esc, e altrimenti arriva tutta', async a => {
  await a.open(fitte(400), 'f.pdf'); await a.until('Pv.ready'); await a.eval(`window.scritto=null;navigator.clipboard.write=async l=>{window.scritto=await (await l[0].getType('text/plain')).text()};return 1`);
  const copia = `runCommand('pdSelAll');const ev=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});Pv.texts.get(0).el.dispatchEvent(ev);return 1`;
  await a.eval(copia); await wait(60); await a.said(); await a.key('Escape'); await wait(500); ok((await a.said(400)).some(t => /Copia interrotta/.test(t)), 'Esc non ferma la copia'); eq(await a.eval(`window.scritto`), null);
  await a.eval(copia); await a.until('window.scritto', 60000); const t = await a.eval(`window.scritto`); ok(t.includes('Pagina 1 riga 0') && t.includes('Pagina 400 riga 59'), 'manca del testo');
});
prova('ricerca aperta mentre si scorre tutto: le evidenziazioni non crescono e non trattengono strati tolti', async a => {
  await a.open(fitte(400, 8), 'f.pdf'); await a.until('Pv.ready'); await a.eval(`openFind();$('findText').value='riga 1';runFind();return 1`); await a.until(`Pv.find&&!Pv.find.busy`, 15000);
  const giro = async () => { for (let i = 0; i < 400; i += 20) { await a.eval(`pdfGoTo(arg);return 1`, i); await wait(40); } await a.eval(`pdfGoTo(0);return 1`); await wait(300); return a.eval(`const F=Pv.find;return [F.all.size,[...F.done.keys()].filter(t=>!t.el.isConnected).length]`); };
  const p = await giro(), q = await giro(), r = await giro(); eq([q[1], r[1]], [0, 0], 'strati tolti trattenuti'); ok(r[0] <= p[0] * 1.05 + 50, `evidenziazioni: ${p[0]} → ${q[0]} → ${r[0]}`);
});
prova('pagine senza testo caricato: pulsanti solo vicino alla vista, non uno per pagina', async a => {
  await a.open(fitte(600, 4), 'f.pdf'); await a.until('Pv.full&&!Pv.reading', 15000); await a.eval(`pdfGoTo(450);return 1`); await wait(400);
  const r = await a.eval(`const l=document.querySelectorAll('.pdf-load'),near=[...Array(20)].map((_,k)=>Pv.page-25+k).filter(i=>i>=0&&!Pv.texts.has(i));return [l.length,near.length,near.every(i=>pdfBoxOf(i).querySelector('.pdf-load'))]`);
  ok(r[0] <= 120, 'pulsanti: ' + r[0]); ok(r[1] > 0 && r[2], 'vicino alla vista mancano: ' + JSON.stringify(r));
});
prova('documento di molto testo: nel DOM solo una parte, i fatti di tutte le pagine, Trova senza blocchi', async a => {
  await a.open(fitte(150, 40), 'f.pdf'); await a.until(`!Pv.reading&&Pv.facts.filter(Boolean).length===150`, 18000).catch(() => {});
  const r = await a.eval(`return [Pv.facts.filter(Boolean).length,Pv.texts.size,Pv.chars]`); eq(r[0], 150, 'i fatti non arrivano a tutte le pagine'); ok(r[2] <= 4.2e5, 'troppo testo nel DOM: ' + r[2]);
  await a.eval(`window.lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.lt.push(Math.round(e.duration))}).observe({entryTypes:['longtask']});return 1`);
  for (const c of ['openFind()', 'closeFind(false)', 'openFind()', 'closeFind(true)']) { await a.eval(c + ';return 1'); await wait(250); } const lt = await a.eval(`window.lt`); ok(lt.every(x => x < 100), 'blocchi: ' + lt.join('+'));
});
const posta = () => { const o = pages([{ t: 'Contatti', s: riga(40, 250, 'Sito posta telefono') }]), a = (n, box, s) => { o[n] = `<</Type/Annot/Subtype/Link/Rect[${box}]${s}>>`; };
  a(60, '40 247 70 261', '/A<</S/URI/URI(https://esempio.it/)>>'); a(61, '72 247 110 261', '/A<</S/URI/URI(mailto:noi@esempio.it)>>'); a(62, '112 247 170 261', '/A<</S/URI/URI(tel:+390612345)>>'); o[20] = o[20].replace('/Parent', '/Annots[60 0 R 61 0 R 62 0 R]/Parent'); return makePdf(o); };
prova('link esterni: la conferma parte da Annulla, la posta ha la sua finestra, il telefono no', async a => {
  await a.open(posta(), 'p.pdf'); await a.until(TESTO, 8000, 0); await a.eval(`window.aperti=[];window.open=(...l)=>{window.aperti.push(l);return null};window.ancore=[];const c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(/^mailto:/.test(this.href))window.ancore.push([this.href,this.target]);else c.call(this)};return 1`);
  const clic = async (n) => { await a.eval(`const e=$('pdfPages').children[0].querySelectorAll('[role=link]')[arg];e.focus();e.click();return 1`, n); await wait(150); };
  await clic(0); eq(await a.eval(`document.activeElement.id`), 'cancelDlg'); await a.key('Enter'); await wait(100); eq(await a.eval(`[$('modalbg').hidden,window.aperti.length]`), [true, 0]);
  await clic(1); const t = await a.eval(`$('dlgTitle').textContent+' | '+$('dlgBody').textContent+' | '+$('okDlg').textContent`); ok(/posta/i.test(t) && /noi@esempio\.it/.test(t) && !/Sito:/.test(t) && !/scheda/.test(t), t);
  await a.eval(`$('okDlg').click();return 1`); await wait(100); eq(await a.eval(`[window.aperti.length,window.ancore]`), [0, [['mailto:noi@esempio.it', '']]]);
  eq(await a.eval(`$('pdfPages').children[0].querySelectorAll('[role=link]')[2]?.getAttribute('aria-disabled')`), 'true', 'il link tel: resta apribile');
});
prova('segnalibri: albero da tastiera, numeri di pagina, titoli se mancano', async a => {
  await a.open(libro(), 'libro.pdf'); await a.until(TESTO, 8000, 0); eq(await a.eval(`$('pdSidePaneTes').hidden`), false); await a.eval(`$('pdSidePaneTes').click()`); await a.until(`!$('pdSidePane').hidden`); const voci = () => a.eval(`[...$('pdfMarks').querySelectorAll('[role=treeitem]')].filter(e=>e.offsetHeight).map(e=>[e.getAttribute('aria-level'),e.getAttribute('aria-expanded'),e.querySelector('.n').textContent])`);
  eq(await voci(), [['1', 'false', 'Primo <b>capitolo</b>'], ['1', null, 'Quarto']]); eq(await a.eval(QUALE), 'Primo <b>capitolo</b>'); await a.key('ArrowRight'); eq((await voci()).length, 3); await a.key('ArrowDown'); await a.key('Enter'); await a.until('Pv.page===1'); eq(await a.eval(QUALE), 'Sotto il primo'); await a.key('End'); await a.key('Enter'); await a.until('Pv.page===3'); await a.key('ArrowLeft'); await a.key('Home'); await a.key('ArrowLeft'); eq((await voci()).length, 2);
  eq(await a.eval(`$('pdfPages').children[1].getAttribute('aria-label')`), 'Pagina 2 di 5, numerata ii'); await a.key('Ctrl+g'); await a.eval(`document.activeElement.value='ii'`); await a.key('Enter'); eq(await a.eval('Pv.page'), 1); await a.key('Ctrl+g'); await a.eval(`document.activeElement.value='5'`); await a.key('Enter'); eq(await a.eval('Pv.page'), 4);
  await a.open(makePdf(brani()), 'senza.pdf'); await a.until(`/titoli trovati/.test($('pdfMarks').parentNode.textContent)`); eq((await voci()).map(v => v[2]), ['Titolo grande', 'Altra pagina']); await a.eval(`$('pdfMarks').querySelectorAll('[role=treeitem]')[1].click()`); await a.until('Pv.page===1');
});
prova('miniature: solo quelle visibili, e il secondo documento non mostra quelle del primo', async a => {
  await a.open(molte(2000), 'mini.pdf'); await a.eval(`paneSet('pdSidePane','open');$('pdfThumbTab').click();return 1`); await a.until(`$('pdfThumbs').querySelectorAll('canvas').length>3&&${FERMA}`); ok(await a.eval(`$('pdfThumbs').querySelectorAll('[role=option]').length`) < 40); eq(await a.eval(`const o=$('pdfThumbs').querySelector('[role=option]');return [o.getAttribute('aria-setsize'),o.getAttribute('aria-posinset'),o.getAttribute('aria-label')]`), ['2000', '1', 'Pagina 1']);
  await a.eval(`$('pdfThumbs').focus()`); await a.key('End'); await wait(200); eq(await a.eval(`[document.activeElement.id,$(document.activeElement.getAttribute('aria-activedescendant')).getAttribute('aria-posinset')]`), ['pdfThumbs', '2000']); await a.key('Enter'); await a.until('Pv.page===1999'); ok(await a.eval(`$('pdfThumbs').querySelectorAll('canvas').length`) < 80); await a.until(`[...$('pdfThumbs').querySelectorAll('[role=option]')].at(-1).querySelector('canvas')`); eq(await a.eval(`const c=[...$('pdfThumbs').querySelectorAll('[role=option]')].at(-1).querySelector('canvas');return [...c.getContext('2d').getImageData(9,9,1,1).data].slice(0,3)`), [0, 0, 255]);
  await a.open(rosso(), 'due.pdf'); await a.until(`$('pdfThumbs').querySelectorAll('canvas').length===2`); eq(await a.eval(`[$('pdfThumbs').querySelectorAll('[role=option]').length,[...$('pdfThumbs').querySelector('canvas').getContext('2d').getImageData(5,5,1,1).data].slice(0,3)]`), [2, [255, 0, 0]]);
});
// Difetti trovati dai revisori a metà strada.
const BORDI = `const s=$('pdfScroll'),p=$('pdfPages').children[Pv.page].getBoundingClientRect(),r=s.getBoundingClientRect();return [Pv.page,Math.round(p.top-r.top),Math.round(r.bottom-p.bottom)]`;
const campo = (n, s) => pages([{ more: '/Annots[60 0 R]', t: 'Modulo' }], { 60: `<</Type/Annot/Subtype/Widget/Rect[40 200 140 220]/T(Nome)/FT/Tx${s}>>` });
prova('il secondo documento si apre dall’inizio', async a => {
  await a.open(molte(30), 'uno.pdf'); await a.eval(`handleAction('pdLast')`); await a.until(`Pv.page===29&&$('pdfScroll').scrollTop>9000`); await a.open(molte(20), 'due.pdf'); await wait(150); eq(await a.eval(`[Pv.page,$('pdfScroll').scrollTop<20]`), [0, true]);
  await a.eval(`handleAction('pdLast')`); await a.eval(`setMode('word')`); await a.open(molte(25), 'tre.pdf'); await wait(150); eq(await a.eval(`[Pv.page,$('pdfScroll').scrollTop<20]`), [0, true]);
});
prova('con una finestra bassa le pagine scorrono nel loro riquadro', async a => {
  for (const [w, h] of [[1280, 450], [740, 360], [320, 256]]) { await a.resize(w, h); await a.open(molte(60), `bassa${h}.pdf`); await a.until(FERMA); ok(await a.eval(`$('pdfScroll').clientHeight`) < 460, 'riquadro troppo alto'); ok((await a.eval(TELE)).pagine <= 5, 'troppe tele'); await a.eval(`handleAction('pdLast')`); await a.until(`Pv.page===59`); const r = await a.eval(`const r=$('pdfPages').lastChild.getBoundingClientRect();return [r.top,r.bottom,innerHeight]`); ok(r[0] < r[2] && r[1] > 0, w + 'x' + h + ': l’ultima pagina non si vede ' + r); }
});
prova('la copia oltre il limite del testo prende tutte le pagine', async a => {
  const n = 230, o = { 1: '<</Type/Catalog/Pages 2 0 R>>', ...FONT, 2: `<</Type/Pages/MediaBox[0 0 300 400]/Resources<<${HELV}>>/Count ${n}/Kids[${Array.from({ length: n }, (_, i) => `${1000 + i} 0 R`).join(' ')}]>>` }; for (let i = 0; i < n; i++) { o[1000 + i] = `<</Type/Page/Parent 2 0 R/Contents ${3000 + i} 0 R>>`; o[3000 + i] = { s: riga(40, 250, `Testo numero ${i + 1}.`) }; }
  await a.open(makePdf(o), 'lungo.pdf'); await a.until('Pv.full', 30000); await a.eval(`window.preso=null;navigator.clipboard.write=async l=>{window.preso=await (await l[0].getType('text/plain')).text()};return 1`); await a.key('Ctrl+a'); await a.eval(COPIA); await a.until('!!window.preso', 20000); const t = (await a.eval('window.preso')).split('\n'); eq([t.length, t[0], t[215], t[229]], [230, 'Testo numero 1.', 'Testo numero 216.', 'Testo numero 230.']); ok((await a.said(300)).some(t => /copiat/i.test(t)));
});
prova('pagina intera sta davvero tutta nella vista, anche dopo aver cambiato finestra', async a => {
  await a.open(molte(12), 'intera.pdf'); await a.eval(`pdfGoTo(5);$('pdfScroll').scrollTop+=300;return 1`); await wait(60); const tutta = async () => { await wait(120); const [i, su, giu] = await a.eval(BORDI); ok(su >= 0 && giu >= 0, `pagina ${i}: ${su} ${giu}`); return i; };
  await a.eval(`handleAction('pdFitPage')`); const i = await tutta(); await a.resize(1000, 600); eq(await tutta(), i); await a.resize(1280, 900); eq(await tutta(), i);
});
prova('zoom: più ingrandisce sempre, meno torna sempre indietro', async a => {
  await a.open(makePdf(pages([{ box: '0 0 100 60' }])), 'biglietto.pdf'); await a.eval(`handleAction('pdFitWidth')`); const z = () => a.eval('Pv.zoom'), l = await z(); ok(l > 4); await a.eval(`handleAction('zoomUp')`); ok(await z() >= l, 'rimpicciolisce'); await a.eval(`handleAction('zoomDown')`); ok(await z() < l);
  await a.open(makePdf(pages([{ box: '0 0 14000 14000' }])), 'enorme.pdf'); await a.eval(`handleAction('pdFitPage')`); const m = await z(); ok(m < .1); for (let i = 0; i < 12; i++) await a.eval(`handleAction('zoomUp')`); ok(await z() > .25); for (let i = 0; i < 20; i++) await a.eval(`handleAction('zoomDown')`); ok(await z() <= m + .001, `resta a ${await z()}`);
});
prova('un PDF lento non porta via da un’altra app', async a => {
  await a.eval(`const was=File.prototype.arrayBuffer;File.prototype.arrayBuffer=async function(){await new Promise(r=>setTimeout(r,600));return was.call(this)};setMode('pdf');return 1`); await a.pick(rosso(), 'lento.pdf'); await wait(100); await a.eval(`setMode('word')`); await a.type('ciao'); await a.until(`Pv.name==='lento'`); await wait(100); eq(await a.eval(`[state.mode,document.activeElement.id]`), ['word', 'wordEditor']); ok((await a.said()).some(t => /lento/.test(t) && /pront/.test(t))); await a.key('Ctrl+Alt+p'); await a.until('Pv.ready'); eq(await a.eval(COLORE), [255, 0, 0]);
});
const tabella = () => pages([{ t: '', s: [['Voce', 'Gennaio', 'Febbraio', 'Marzo'], ['Affitto', '500', '', '520'], ['', '70', '80', '90'], ['Totale', '570', '80', '610']].map((r, i) => r.map((c, j) => c ? riga(30 + j * 70, 250 - i * 18, c) : '').join('')).join('') }]);
prova('copiando una tabella le celle vuote restano al loro posto', async a => { await a.open(makePdf(tabella()), 'spese.pdf'); await a.until(TESTO, 8000, 0); await a.key('Ctrl+a'); eq(await a.eval(COPIA), 'Voce\tGennaio\tFebbraio\tMarzo\nAffitto\t500\t\t520\n\t70\t80\t90\nTotale\t570\t80\t610'); });
prova('Ctrl+A sceglie il documento, non i pulsanti', async a => { await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); await a.key('Ctrl+a'); eq(await a.eval(`const s=getSelection();return [$('pdfPages').contains(s.anchorNode),$('pdfPages').contains(s.focusNode),/Larghezza|File/.test(s.toString())]`), [true, true, false]); await a.key('Ctrl+g'); await a.key('Ctrl+a'); eq(await a.eval(`document.activeElement.id`), 'pdfPageNo'); });
prova('nome e suggerimenti dei pulsanti comuni parlano del PDF', async a => {
  await a.key('Ctrl+Alt+p'); eq(await a.eval(`[$('docTitle').disabled,$('saveTop').disabled]`), [true, false]); await a.open(rosso(), 'r.pdf'); eq(await a.eval(`[$('docTitle').disabled,$('saveTop').textContent.trim(),/DOCX/.test($('saveTop').dataset.tip)]`), [false, 'Scarica copia', false]); await a.key('Alt+q'); eq(await a.eval(`/grassetto|somma/.test($('palInput').placeholder)`), false); await a.key('Escape'); await a.eval(`setMode('word')`); eq(await a.eval(`[$('docTitle').disabled,$('saveTop').textContent.trim(),/DOCX/.test($('saveTop').dataset.tip)]`), [false, 'Salva file', true]);
});
const CLIC = (type, x, y, n, buttons = 1) => ({ type, x, y, button: 'left', buttons, clickCount: n });
prova('doppio clic: parola intera anche se è in due pezzi, poi parola per parola, e mai lontano dal testo', async a => {
  await a.open(makePdf(pages([{ t: '', s: riga(40, 250, 'Te') + 'BT /F 11 Tf 52.8 250 Td (chnical) Tj ET ' + riga(110, 250, 'primo secondo terzo') }])), 'p.pdf'); await a.until(TESTO, 8000, 0); const scelto = () => a.eval(`getSelection().toString().trim()`), m = (...l) => a.send('Input.dispatchMouseEvent', CLIC(...l));
  const [x, y] = await a.eval(PUNTO, [0, 70, 253]); await a.click(x, y); await a.click(x, y, 2); eq(await scelto(), 'Technical'); const [X, Y] = await a.eval(PUNTO, [0, 148, 253]); await a.click(x, y); await m('mousePressed', x, y, 2); await m('mouseMoved', (x + X) / 2, Y); await m('mouseMoved', X, Y); ok(/^Technical primo secondo$/.test(await scelto()), await scelto()); await m('mouseReleased', X, Y, 2, 0);
  await a.eval(`getSelection().removeAllRanges()`); const [u, v] = await a.eval(PUNTO, [0, 200, 100]); await a.click(u, v); await a.click(u, v, 2); eq(await scelto(), '');
});
prova('trascinando verso il lato la vista scorre anche in orizzontale', async a => { await a.open(makePdf(brani()), 'b.pdf'); await a.until(TESTO, 8000, 0); await a.eval(`pdfZoom(4);pdfGoTo(0,[0,290]);$('pdfScroll').scrollLeft=0;return 1`); await wait(100); const [x, y] = await a.eval(PUNTO, [0, 60, 252]), r = await a.eval(`$('pdfScroll').getBoundingClientRect().toJSON()`), m = (type, x, y, b = 1) => a.send('Input.dispatchMouseEvent', CLIC(type, x, y, 1, b)); await m('mousePressed', x, y); await m('mouseMoved', x + 50, y); await m('mouseMoved', r.right - 6, y); await wait(400); ok(await a.eval(`$('pdfScroll').scrollLeft`) > 40); await m('mouseReleased', r.right - 6, y, 0); });
prova('la copia contiene i valori dei campi, non i nomi che a schermo non ci sono', async a => { await a.open(makePdf(campo(1, '/V(Lucia)')), 'c.pdf'); await a.until(TESTO, 8000, 0); await a.key('Ctrl+a'); eq(await a.eval(COPIA), 'Modulo\nLucia'); await a.open(makePdf(campo(1, '')), 'v.pdf'); await a.until(TESTO, 8000, 0); await a.key('Ctrl+a'); eq(await a.eval(COPIA), 'Modulo'); ok(/Nome: vuoto/.test(await a.eval(`$('pdfPages').textContent`))); });
prova('larghezza adattata di nuovo andando a una pagina di altra misura', async a => { await a.open(makePdf(pages([{}, { box: '0 0 1200 400' }, {}])), 'misure.pdf'); await a.eval(`handleAction('pdFitWidth')`); await a.eval(`handleAction('pdNext')`); await wait(60); const l = () => a.eval(`pdfBoxOf(Pv.page).offsetWidth/$('pdfScroll').clientWidth`); ok(Math.abs(await l() - .98) < .03, 'pagina 2: ' + await l()); await a.eval(`handleAction('pdNext')`); await wait(60); ok(Math.abs(await l() - .98) < .03, 'pagina 3: ' + await l()); });
prova('pizzico con due dita: ingrandisce le pagine e le ridisegna nitide', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); const t = (type, d) => a.send('Input.dispatchTouchEvent', { type, touchPoints: d === null ? [] : [{ x: 640 - d, y: 300, id: 0 }, { x: 640 + d, y: 300, id: 1 }] }), z = await a.eval('Pv.zoom'); await t('touchStart', 40); for (let d = 50; d <= 80; d += 10) { await t('touchMove', d); await wait(20); } await t('touchEnd', null); await wait(60); const n = await a.eval('Pv.zoom'); ok(n > z * 1.6 && n < z * 2.4, `${z} → ${n}`); eq(await a.eval('visualViewport.scale'), 1); await a.until(FERMA); ok(await a.eval(`Math.abs(Pv.shown.get(0).k-pdfPx()*devicePixelRatio)<.01`));
}, { touch: true });
prova('a 320 pixel il nome del file si legge e i pulsanti dello zoom stanno insieme', async a => { await a.resize(320, 700); await a.open(rosso(), 'relazione.pdf'); await wait(100); ok(await a.eval(`$('docTitle').clientWidth`) >= 90, 'nome: ' + await a.eval(`$('docTitle').clientWidth`)); eq(await a.eval(`const t=['[data-action=zoomDown]','#pdfZoomInfo','[data-action=zoomUp]'].map(q=>{const r=$('pdfBar').querySelector(q).getBoundingClientRect();return Math.round((r.top+r.bottom)/2/8)});return new Set(t).size`), 1); ok(await a.eval(`document.documentElement.scrollWidth<=innerWidth`)); });
// Ricerca nell'app.
const scrivi = async (a, t) => { await a.eval(`$('findText').value=arg;$('findText').dispatchEvent(new Event('input'));return 1`, t); await wait(250); await a.until(`!Pv.find?.busy`, 15000); };
const CONTO = `$('findCount').textContent`;
prova('ricerca: annuncio, avanti e indietro, evidenziazione al posto giusto', async a => {
  await a.open(makePdf(pages([{ s: riga(40, 250, 'La casa rossa in collina') }, { t: 'Casa due', s: riga(40, 100, 'e un’altra casa qui'.replace('’', "'")) }, {}])), 'cerca.pdf'); await a.until(TESTO, 8000, 0);
  await a.key('Ctrl+f'); eq(await a.eval(`[document.activeElement.id,$('replaceText').offsetWidth,$('findRegex').offsetWidth,$('findbar').getAttribute('aria-label')]`), ['findText', 0, 0, 'Trova']); await scrivi(a, 'casa'); eq(await a.eval(CONTO), '1 di 3, pagina 1: …La casa rossa in collina'.replace('…', ''));
  await a.key('Enter'); await a.until(`/^2 di 3/.test(${CONTO})`); eq(await a.eval(CONTO), '2 di 3, pagina 2: Casa due'); eq(await a.eval(`document.activeElement.id`), 'findText'); await a.key('F3'); await a.until(`/^3 di 3/.test(${CONTO})`); await a.key('F3'); await a.until(`/^1 di 3/.test(${CONTO})`); await a.key('Maiusc+F3'); await a.until(`/^3 di 3/.test(${CONTO})`);
  for (const [z, t] of [[1, 0], [4, 0], [1, 90], [4, 270]]) { await a.eval(`pdfZoom(arg[0]);pdfRotate(arg[1]-Pv.turn);return 1`, [z, t]); await a.key('F3'); await a.key('Maiusc+F3'); await wait(250); const r = await a.eval(`const g=[...CSS.highlights.get('pdf-cur')][0],q=document.createRange();q.setStart(g.startContainer,g.startOffset);q.setEnd(g.endContainer,g.endOffset);const b=q.getBoundingClientRect(),s=$('pdfScroll').getBoundingClientRect();return [q.toString(),b.left,b.top,b.right,b.bottom,b.top>=s.top&&b.bottom<=s.bottom&&b.left>=s.left&&b.right<=s.right]`);
    eq(r[0], 'casa'); ok(r[5], `fuori vista a ${z}, ${t}°: ${r}`); const [x, y] = await a.eval(PUNTO, [1, 40 + await a.eval(`const b=Pv.texts.get(1).bits.find(b=>b.t.text.startsWith('e un')),i=b.t.text.indexOf('casa');return b.t.steps[2*i]`), 100]); const near = [[r[1], r[4]], [r[1], r[2]], [r[3], r[4]], [r[3], r[2]]].some(([X, Y]) => Math.hypot(X - x, Y - y) < 5 * z + 3); ok(near, `evidenziato altrove a ${z}, ${t}°: ${r} invece di ${[x, y]}`); }
  ok(await a.eval(`[...CSS.highlights.get('pdf-all')].length`) >= 2);
  // Esc porta al risultato: si legge e si copia da lì.
  await a.key('Escape'); eq(await a.eval(`[$('findbar').hidden,document.activeElement.closest('.pdf-page').getAttribute('aria-label'),document.activeElement.textContent,CSS.highlights.has('pdf-cur')]`), [true, 'Pagina 2 di 3', "e un'altra casa qui", false]); eq(await a.eval(COPIA), 'casa');
});
prova('ricerca: nessun risultato, pagine senza testo, opzioni, secondo documento', async a => {
  const o = pages([{ s: riga(40, 250, 'Casa casale') }, {}]); o[22] = '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 23 0 R/Resources<</XObject<</I 30 0 R>>>>>>'; o[23] = { s: 'q 300 0 0 400 0 0 cm /I Do Q' }; o[30] = { d: '/Type/XObject/Subtype/Image/Width 2/Height 2/BitsPerComponent 8/ColorSpace/DeviceGray', s: 'abcd' };
  await a.open(makePdf(o), 'mista.pdf'); await a.key('Ctrl+f'); await scrivi(a, 'zebra'); eq(await a.eval(CONTO), 'Nessun risultato. In una pagina non si può cercare: non ha testo.'); await scrivi(a, 'casa'); ok(/^1 di 2,/.test(await a.eval(CONTO))); await a.eval(`$('findWord').click()`); await wait(200); ok(/^1 di 1,/.test(await a.eval(CONTO)), await a.eval(CONTO)); await a.eval(`$('findWord').click()`);
  await a.open(blu(), 'nuovo.pdf'); eq(await a.eval(`[$('findbar').hidden,CSS.highlights.has('pdf-all')]`), [true, false]); await a.key('Ctrl+f'); await wait(400); ok(/^Nessun risultato/.test(await a.eval(CONTO)), await a.eval(CONTO)); await scrivi(a, ''); eq(await a.eval(CONTO), '');
  // In Testo la barra torna completa.
  await a.eval(`setMode('word')`); await a.key('Ctrl+h'); ok(await a.eval(`$('replaceText').offsetWidth>0&&$('findbar').getAttribute('aria-label')==='Trova e sostituisci'`));
});
prova('ricerca in 400 pagine: mostra subito il primo, cambia parola senza mescolare', async a => {
  const l = Array.from({ length: 400 }, (_, i) => ({ s: riga(40, 250, `Parola comune numero ${i + 1}`) })); await a.open(makePdf(pages(l)), 'lungo.pdf'); await a.eval(`pdfGoTo(350)`); await a.key('Ctrl+f'); await a.eval(`window.worst=0;new PerformanceObserver(l=>{for(const e of l.getEntries())window.worst=Math.max(window.worst,e.duration)}).observe({entryTypes:['longtask']});$('findText').value='comune';$('findText').dispatchEvent(new Event('input'));return 1`);
  await a.until(`CSS.highlights.has('pdf-cur')`); eq(await a.eval('Pv.page'), 350); await scrivi(a, 'numero 399'); eq(await a.eval(CONTO), '1 di 1, pagina 399: Parola comune numero 399'); eq(await a.eval(`Pv.page`), 398); await scrivi(a, 'comune'); ok(/^399 di 400, pagina 399/.test(await a.eval(CONTO)), await a.eval(CONTO)); await a.key('F3'); await a.key('F3'); await a.until(`/^1 di 400, pagina 1:/.test(${CONTO})`); ok(await a.eval(`window.worst`) < 150, 'ferma per ' + await a.eval('window.worst'));
});
prova('un file ostile non chiude la scheda', async a => {
  const d = deflateSync(Buffer.from('[' + '()'.repeat(32e6))); await a.pick(makePdf(onePage('', '', { 4: { d: '/Filter/FlateDecode', s: d } })), 'ostile.pdf'); await a.until(`state.mode==='pdf'&&Pv.ready`, 18000); await a.eval(`setMode('word')`); eq(await a.eval(`state.mode`), 'word'); await a.open(blu(), 'dopo.pdf'); eq(await a.eval(COLORE), [0, 0, 255]);
});
prova('ostile: curve lunghissime e tratteggi fitti non bloccano la scheda', async a => {
  const misura = `window.M={w:0};let l=performance.now();const c=new MessageChannel();c.port1.onmessage=()=>{const n=performance.now();M.w=Math.max(M.w,n-l);l=n;setTimeout(()=>c.port2.postMessage(0),0)};c.port2.postMessage(0);return 1`;
  for (const [n, s] of [['curve', '1 w ' + '0 0 m 40000000 10 30 40000000 500 500 c S '.repeat(20)], ['piene', '0 1 0 rg ' + '0 0 m 40000000 10 30 40000000 500 500 c f '.repeat(20)], ['ritagli', '0 0 m 40000000 10 30 40000000 500 500 c W n '.repeat(10) + '0 0 9 9 re f'], ['tratti', '1 w [2 2] 0 d 0 0 m 4000000 10 30 4000000 500 500 c S'], ['fitti', '1 w [.001 .001] 0 d ' + '0 0 m 300 400 l 10 300 l S '.repeat(50)]]) {
    if (n === 'curve') { await a.open(rosso(), 'r.pdf'); await a.eval(misura); }
    await a.eval(`M.w=0`); const t = Date.now(); await a.pick(makePdf(pages([{ s }])), n + '.pdf'); await a.until(`Pv.name==='${n}'&&Pv.ready`, 15000); await a.eval(`const c=document.querySelector('#pdfPages canvas');c.getContext('2d').getImageData(5,5,1,1);await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));return 1`);
    const ms = Date.now() - t; ok(ms < 4000, `${n}: ${ms} ms`);
  }
});
prova('una curva che esce di molto dal foglio si vede dove deve', async a => {
  // Le stesse curve con i punti di controllo lontani: spezzate e intere devono dare lo stesso disegno.
  await a.open(makePdf(pages([{ s: '8 w 0 0 1 RG 20 20 m 900000 30 900000 350 20 380 c S 1 0 0 rg 60 100 m 60 900000 250 900000 250 100 c f' }])), 'c.pdf');
  const at = (x, y) => a.eval(`const c=document.querySelector('#pdfPages canvas'),k=c.width/300;return [...c.getContext('2d').getImageData(${x}*k,(400-${y})*k,1,1).data].slice(0,3)`);
  eq(await at(155, 250), [255, 0, 0]); eq(await at(155, 60), [255, 255, 255]); eq(await at(280, 250), [255, 255, 255]); eq(await at(100, 20), [0, 0, 255]); eq(await at(40, 380), [0, 0, 255]); eq(await at(55, 200), [255, 255, 255]);
});
prova('ricerca nei campi: trova il valore al suo posto, non le parole dell’app', async a => {
  await a.open(makePdf(campo(1, '/V(Lucia Verdi)')), 'm.pdf'); await a.until('Pv.texts.size===1'); await a.key('Ctrl+f'); await scrivi(a, 'Verdi'); await a.until(`/^1 di 1/.test($('findCount').textContent)`); eq(await a.eval(`[Pv.find.range.toString(),!!Pv.find.range.startContainer.parentElement.closest('.say')]`), ['Verdi', true]);
  await a.open(makePdf(campo(1, '')), 'v.pdf'); await a.until('Pv.texts.size===1'); await a.key('Ctrl+f'); await scrivi(a, 'vuoto'); await a.until(`/Nessun risultato/.test($('findCount').textContent)`);
});
// Password, proprietà e avvisi.
// Cifra i flussi con RC4 a 128 bit (revisione 3): password dell'utente user, del proprietario owner, permessi P.
const md5 = b => createHash('md5').update(b).digest(), PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex'), ID = Buffer.from('0123456789abcdef');
const rc4 = (k, d) => { const S = [...Array(256).keys()]; for (let i = 0, j = 0; i < 256; i++) { j = (j + S[i] + k[i % k.length]) & 255; [S[i], S[j]] = [S[j], S[i]]; } const o = Buffer.alloc(d.length); for (let n = 0, i = 0, j = 0; n < d.length; n++) { i = (i + 1) & 255; j = (j + S[i]) & 255; [S[i], S[j]] = [S[j], S[i]]; o[n] = d[n] ^ S[(S[i] + S[j]) & 255]; } return o; };
function chiudi(objs, { user = '', owner = 'Gufo7xq', P = -44 } = {}) {
  const pad = p => Buffer.concat([Buffer.from(p, 'latin1'), PAD]).subarray(0, 32); let k = md5(pad(owner)); for (let i = 0; i < 50; i++) k = md5(k); k = k.subarray(0, 16);
  let O = pad(user); for (let i = 0; i < 20; i++) O = rc4(k.map(x => x ^ i), O); const p = Buffer.alloc(4); p.writeInt32LE(P);
  let key = md5(Buffer.concat([pad(user), O, p, ID])); for (let i = 0; i < 50; i++) key = md5(key.subarray(0, 16)); key = key.subarray(0, 16);
  let U = md5(Buffer.concat([PAD, ID])); for (let i = 0; i < 20; i++) U = rc4(key.map(x => x ^ i), U); U = Buffer.concat([U, Buffer.alloc(16)]);
  const out = {}; for (const [n, o] of Object.entries(objs)) out[n] = typeof o === 'string' ? o : { ...o, s: rc4(md5(Buffer.concat([key, Buffer.from([+n & 255, +n >> 8, 0, 0, 0])])), Buffer.from(o.s, 'latin1')) };
  out[90] = `<</Filter/Standard/V 2/R 3/Length 128/P ${P}/O<${O.toString('hex')}>/U<${U.toString('hex')}>>>`;
  return makePdf(out, { trailer: `/Root 1 0 R/Encrypt 90 0 R/ID[<${ID.toString('hex')}><${ID.toString('hex')}>]` });
}
const segreto = (o = {}) => chiudi(pages([{ t: 'Testo riservato' }, { t: 'Seconda pagina' }]), o);
const SPIA = `window.spia=[];for(const k of ['log','info','warn','error','debug'])console[k]=(...a)=>window.spia.push(a.map(String).join(' '));return 1`;
prova('password: sbagliata, Esc, poi giusta; il documento di prima resta e la password non resta da nessuna parte', async a => {
  await a.eval(SPIA); await a.open(rosso(), 'r.pdf'); await a.eval(`$('pdfScroll').focus();return 1`); await a.pick(segreto({ user: 'segreta' }), 'chiuso.pdf'); await a.until(`!$('modalbg').hidden&&$('dlg_pw')?.type==='password'`);
  eq(await a.eval(`document.activeElement.id`), 'dlg_pw'); ok(/chiuso\.pdf/.test(await a.eval(`$('dlgBody').textContent`)));
  await a.type('no'); await a.key('Enter'); await a.until(`/non è giusta/.test($('dlgErr').textContent)`); eq(await a.eval(`[!$('modalbg').hidden,$('dlg_pw').getAttribute('aria-invalid'),$('dlg_pw').value,document.activeElement.id]`), [true, 'true', 'no', 'dlg_pw']);
  await a.key('Escape'); await wait(100); eq(await a.eval(`[$('modalbg').hidden,Pv.name,document.activeElement.id,Pv.doc.pages.length]`), [true, 'r', 'pdfScroll', 2]);
  await a.pick(segreto({ user: 'segreta' }), 'chiuso.pdf'); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`); await a.type('segreta'); await a.key('Enter'); await a.until(`Pv.name==='chiuso'&&Pv.ready`); await a.until('Pv.texts.size===2'); ok((await a.eval(`Pv.texts.get(0).el.textContent`)).includes('Testo riservato'));
  // Anche la password del proprietario apre.
  await a.pick(segreto({ user: 'segreta' }), 'altro.pdf'); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`); await a.type('Gufo7xq'); await a.key('Enter'); await a.until(`Pv.name==='altro'&&Pv.ready`);
  const tutto = await a.eval(`const s=[...window.spia,document.title,document.documentElement.outerHTML,JSON.stringify(localStorage),JSON.stringify(sessionStorage),...window.detti,$('statusText').textContent].join(' ');return s`);
  ok(!/segreta|Gufo7xq/.test(tutto), 'la password è rimasta da qualche parte'); eq(await a.eval(`Object.keys(Pv).filter(k=>/pass|pw/i.test(k)).length+(Pv.doc.password?1:0)`), 0);
});
prova('ogni avviso del motore ha la sua frase', async a => {
  const fs = await import('node:fs'), dir = new URL('../src/', import.meta.url), codes = new Set();
  for (const f of fs.readdirSync(dir).filter(f => /^14.*\.js$/.test(f))) for (const m of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/\b(?:warn|pdfError|pdfNote)\(\s*'([a-z0-9-]+)'/g)) codes.add(m[1]);
  ok(codes.size > 40, 'troppo pochi codici: ' + codes.size); const r = await a.eval(`return arg.filter(c=>!(typeof PDF_SAY!=='undefined'&&/^[A-ZÈ].{8,}\\.$/.test(PDF_SAY[c]||'')))`, [...codes]); eq(r, []);
});
const info = (d, extra = {}) => makePdf(pages([{}], { 50: `<<${d}>>`, ...extra }), { trailer: '/Root 1 0 R/Info 50 0 R' });
prova('proprietà del documento: i nomi con HTML sono testo, le date si leggono, quelle senza senso no', async a => {
  await a.open(info(`/Title(<img src=x onerror="window.preso=1">Rapporto)/Author(Anna <b>Verdi)/Subject(Bilancio)/CreationDate(D:20240315103000+01'00')/ModDate(D:99999999zzz)/Producer(Prova 1.0)`), 'i.pdf');
  await a.eval(`runCommand('pdInfo');return 1`); await a.until(`!$('modalbg').hidden&&/Proprietà del documento/.test($('dlgTitle').textContent)`); await wait(100);
  const t = await a.eval(`$('dlgBody').textContent`); eq(await a.eval(`[!!$('dlgBody').querySelector('img,b'),!!window.preso]`), [false, false]);
  for (const w of ['<img src=x', 'Anna <b>Verdi', 'Bilancio', '15 marzo 2024', 'Prova 1.0', 'PDF 1.7', '1 pagina', 'Non protetto']) ok(t.includes(w), 'manca ' + w + ' in ' + t.slice(0, 300)); ok(!/9999|zzz|Invalid|NaN/.test(t), 'data senza senso mostrata: ' + t.slice(0, 300));
  await a.key('Escape'); eq(await a.eval(`document.activeElement.id`), 'pdfScroll');
});
prova('proprietà: un titolo da 10 MB non blocca e non riempie la finestra', async a => {
  await a.open(info(`/Title(${'Titolo lungo '.repeat(8e5)})`), 't.pdf'); const t0 = Date.now(); await a.eval(`runCommand('pdInfo');return 1`); await a.until(`!$('modalbg').hidden&&/Proprietà/.test($('dlgTitle').textContent)`); ok(Date.now() - t0 < 2000, 'lento'); ok(await a.eval(`$('dlgBody').textContent.length`) < 6000);
});
prova('firmato, cifrato e con tag: le proprietà lo dicono', async a => {
  const o = pages([{ more: '/Annots[60 0 R]' }], { 60: '<</Type/Annot/Subtype/Widget/FT/Sig/T(Firma)/Rect[0 0 10 10]/V 61 0 R>>', 61: '<</Type/Sig/Filter/Adobe.PPKLite>>' }); o[1] = '<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[60 0 R]/SigFlags 3>>/MarkInfo<</Marked true>>/StructTreeRoot 62 0 R>>'; o[62] = '<</Type/StructTreeRoot>>';
  await a.open(makePdf(o), 'f.pdf'); await a.eval(`runCommand('pdInfo');return 1`); await a.until(`!$('modalbg').hidden&&/Proprietà/.test($('dlgTitle').textContent)`); const t = await a.eval(`$('dlgBody').textContent`); ok(/firmato, firma non verificata/i.test(t), t.slice(0, 400)); ok(/con tag/i.test(t), t.slice(0, 400)); await a.key('Escape');
  await a.open(segreto({ P: -64 }), 's.pdf'); await a.eval(`runCommand('pdInfo');return 1`); await a.until(`!$('modalbg').hidden&&/Proprietà/.test($('dlgTitle').textContent)`); const u = await a.eval(`$('dlgBody').textContent`); ok(/Protetto/.test(u) && /stampa: vietata/i.test(u) && /copia del testo: vietata/i.test(u), u.slice(0, 500));
});
const rotto = n => makePdf(pages([{}, { s: '/Nulla Do' }, {}].concat(Array.from({ length: n }, () => ({})))));
prova('avvisi: la barra di stato dice quanti sono nella pagina e l’elenco porta alla pagina', async a => {
  await a.open(rotto(0), 'w.pdf'); await a.until('Pv.texts.size===3'); eq(await a.eval(`$('pdfWarn').hidden`), true);
  await a.key('PageDown'); await a.until(`Pv.page===1&&!$('pdfWarn').hidden`); eq(await a.eval(`$('pdfWarn').textContent`), '1 avviso in questa pagina'); await a.eval(`$('pdfWarn').click();return 1`); await a.until(`!$('modalbg').hidden&&/Avvisi/.test($('dlgTitle').textContent)`);
  const t = await a.eval(`$('dlgBody').textContent`); ok(/Pagina 2/.test(t) && /manca/i.test(t), t); await a.eval(`runCommand('pdFirst');return 1`); await a.eval(`$('dlgBody').querySelector('[data-go]').click();return 1`); await a.until(`$('modalbg').hidden&&Pv.page===1`);
  await a.key('Home'); await a.until(`Pv.page===0&&$('pdfWarn').hidden`);
});
prova('avvisi: 200.000 operatori sconosciuti non bloccano nulla', async a => {
  const o = pages([{ s: Array.from({ length: 2e5 }, (_, i) => 'zz' + i.toString(36)).join(' ') }]); const t0 = Date.now(); await a.open(makePdf(o), 'molti.pdf'); await a.until('Pv.texts.size===1&&!$("pdfWarn").hidden', 20000); ok(Date.now() - t0 < 15000);
  await a.eval(`$('pdfWarn').click();return 1`); await a.until(`!$('modalbg').hidden&&/Avvisi/.test($('dlgTitle').textContent)`); ok(await a.eval(`$('dlgBody').querySelectorAll('li').length`) <= 60); ok(await a.eval(`$('dlgBody').textContent.length`) < 8000);
});
prova('copia e stampa vietate: comandi spenti con il motivo, testo ancora leggibile', async a => {
  await a.open(segreto({ P: -64 }), 'v.pdf'); await a.until('Pv.texts.size===2'); ok((await a.eval(`Pv.texts.get(0).el.textContent`)).includes('Testo riservato'));
  await a.eval(`window.copiato=null;navigator.clipboard.writeText=async t=>{window.copiato=t};window.stampato=0;window.print=()=>{window.stampato++};return 1`); await a.said();
  for (const c of ['pdCopyPage', 'pdCopyPar']) { await a.eval(`runCommand(arg);return 1`, c); await wait(150); } await a.eval(`runCommand('print');return 1`); await wait(150); eq(await a.eval(`[window.copiato,window.stampato]`), [null, 0]);
  const d = (await a.said(300)).join(' '); ok(/non permette di copiare/.test(d) && /non permette di stampar/.test(d), d);
  eq(await a.eval(`const ev=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});getSelection().selectAllChildren(Pv.texts.get(0).el);Pv.texts.get(0).el.dispatchEvent(ev);return ev.defaultPrevented`), true);
  await a.eval(`openDrawer('Vista');runCommand('pdFitPage');return 1`); await wait(150); eq(await a.eval(`[...document.querySelectorAll('[data-action=pdCopyPage]')].map(b=>b.getAttribute('aria-disabled')+'|'+/non permette/.test(b.dataset.tip||b.title||''))`).then(l => [...new Set(l)]), ['true|true']);
  // Un documento senza divieti torna normale.
  await a.open(rosso(), 'r.pdf'); await a.until('Pv.texts.size===2'); await a.eval(`openDrawer('Vista');runCommand('pdCopyPage');return 1`); await a.until('window.copiato'); await wait(100); eq(await a.eval(`[...document.querySelectorAll('[data-action=pdCopyPage]')].some(b=>b.hasAttribute('aria-disabled'))`), false);
});
// Stampa, copia e bozza.
const tre = () => makePdf(pages([{ c: '1 0 0', box: '0 0 300 400' }, { c: '0 .5 1', box: '0 0 500 250' }, { c: '0 1 0', box: '0 0 200 200' }]));
const PRONTO = `window.pronto=0;window.print=()=>{window.pronto++};return 1`;
const DB = (code) => `return await new Promise((ok,no)=>{const q=indexedDB.open('tassello-ufficio',1);q.onerror=no;q.onsuccess=()=>{const db=q.result,tx=db.transaction('docs','readwrite'),st=tx.objectStore('docs');let out;const r=(${code})(st);if(r)r.onsuccess=()=>{out=r.result};tx.oncomplete=()=>{db.close();ok(out)};tx.onerror=no}})`;
const salvato = async a => { await a.until(`!Pv.dt`, 8000); await a.eval(`await Pv.draft;return 1`); };
prova('stampa: tre pagine, una orizzontale: tre fogli con le misure e i colori giusti', async a => {
  await a.open(tre(), 't.pdf'); await a.eval(PRONTO); await a.eval(`runCommand('print');return 1`); await a.until('window.pronto===1', 15000);
  eq(await a.eval(`$('pdfPrint').querySelectorAll('img').length`), 3); const { data } = await a.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
  const r = await a.eval(`const d=await pdfOpen(Uint8Array.from(atob(arg),c=>c.charCodeAt(0))),out=[];for(let i=0;i<d.pages.length;i++){const v=pdfViewport(d.pages[i],.5),c=document.createElement('canvas');c.width=Math.ceil(v.w);c.height=Math.ceil(v.h);const x=c.getContext('2d');await pdfRender(d,i,x,{scale:.5});out.push([Math.round(v.w*2),Math.round(v.h*2),[...x.getImageData(c.width>>1,c.height>>1,1,1).data].slice(0,3)])}return out`, data);
  eq(r.length, 3); const want = [[300, 400, [255, 0, 0]], [500, 250, [0, 128, 255]], [200, 200, [0, 255, 0]]];
  r.forEach(([w, h, c], i) => { ok(Math.abs(w - want[i][0]) <= 2 && Math.abs(h - want[i][1]) <= 2, `foglio ${i + 1}: ${w}x${h}`); ok(c.every((v, k) => Math.abs(v - want[i][2][k]) <= 8), `foglio ${i + 1}: colore ${c}`); });
  await a.eval(`dispatchEvent(new Event('afterprint'));return 1`); await wait(50); eq(await a.eval(`$('pdfPrint').childElementCount`), 0);
});
prova('stampa annullata a metà: niente resta e niente si stampa', async a => {
  await a.open(makePdf(pages(Array.from({ length: 40 }, (_, i) => ({ c: '.2 .4 .6', s: Array.from({ length: 300 }, (_, k) => `${k} ${i} m ${k + 50} 300 l S`).join(' ') })))), 'lunga.pdf'); await a.eval(PRONTO); await a.eval(`runCommand('print');return 1`);
  await a.until(`!$('modalbg').hidden&&/stampa/i.test($('dlgTitle').textContent)`); await wait(150); await a.key('Escape'); await a.until(`$('modalbg').hidden`); await wait(300);
  eq(await a.eval(`[window.pronto,$('pdfPrint').childElementCount,document.querySelectorAll('canvas:not(.pdf-page canvas)').length]`), [0, 0, 0]); ok((await a.said(300)).some(t => /annullata/i.test(t)));
});
prova('stampa: con la vista ruotata i fogli restano come nel PDF', async a => {
  await a.open(tre(), 't.pdf'); await a.eval(`pdfRotate(90);return 1`); await a.eval(PRONTO); await a.eval(`runCommand('print');return 1`); await a.until('window.pronto===1', 15000);
  eq(await a.eval(`[...$('pdfPrint').querySelectorAll('img')].map(m=>m.naturalWidth<m.naturalHeight)`), [true, false, false]);
});
prova('stampa: una pagina senza spazio per disegnarla lo dice, le altre si stampano', async a => {
  await a.open(tre(), 't.pdf'); await a.eval(PRONTO); await a.eval(`const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(...r){return this.width>1300&&this.width<1500?null:g.apply(this,r)};return 1`); await a.said();
  await a.eval(`runCommand('print');return 1`); await a.until('window.pronto===1', 15000); const d = (await a.said(300)).join(' '); ok(/pagina 2/i.test(d) && /bianc/.test(d), d); eq(await a.eval(`$('pdfPrint').querySelectorAll('.pdf-pp').length`), 3);
});
prova('stampa: un tetto di pagine per volta, e le immagini non si decodificano tutte insieme', async a => {
  await a.open(molte(150), 'm.pdf'); await a.eval(PRONTO); await a.eval(`window.dec=0;const w=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){window.dec++;return w.call(this)};runCommand('print');return 1`); await a.until(`!$('modalbg').hidden&&$('dlg_to')`);
  const to = +(await a.eval(`$('dlg_to').value`)); ok(to < 150 && to >= 60, 'proposta ' + to); ok(/al massimo/i.test(await a.eval(`$('dlgBody').textContent`)), 'non dice il limite');
  await a.eval(`$('dlg_from').value='1';$('dlg_to').value='150';$('okDlg').click();return 1`); await a.until(`$('dlg_to').getAttribute('aria-invalid')==='true'`);
  await a.eval(`$('dlg_from').value='1';$('dlg_to').value='3';$('okDlg').click();return 1`); await a.until('window.pronto===1', 15000); eq(await a.eval(`window.dec`), 0);
});
prova('stampa di molte pagine: prima si sceglie l’intervallo', async a => {
  await a.open(molte(60), 'm.pdf'); await a.eval(PRONTO); await a.eval(`runCommand('print');return 1`); await a.until(`!$('modalbg').hidden&&$('dlg_from')&&$('dlg_to')`); eq(await a.eval(`[$('dlg_from').value,$('dlg_to').value]`), ['1', '60']);
  await a.eval(`$('dlg_from').value='3';$('dlg_to').value='4';$('okDlg').click();return 1`); await a.until('window.pronto===1', 15000); eq(await a.eval(`$('pdfPrint').querySelectorAll('img').length`), 2);
  await a.eval(`dispatchEvent(new Event('afterprint'));runCommand('print');return 1`); await a.until(`!$('modalbg').hidden&&$('dlg_from')`); await a.eval(`$('dlg_from').value='9';$('dlg_to').value='2';$('okDlg').click();return 1`); await a.until(`$('dlg_to').getAttribute('aria-invalid')==='true'||$('dlg_from').getAttribute('aria-invalid')==='true'`); await a.key('Escape');
});
prova('la copia scaricata è identica al file aperto, anche con la password', async a => {
  const b = segreto({ user: 'Lince42zz' }); await a.eval(`window.blobs=[];const o=URL.createObjectURL;URL.createObjectURL=x=>{window.blobs.push(x);return o.call(URL,x)};return 1`);
  await a.pick(b, 'chiuso.pdf'); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`); await a.type('Lince42zz'); await a.key('Enter'); await a.until(`Pv.name==='chiuso'&&Pv.ready`);
  await a.eval(`window.blobs=[];return 1`); await a.key('Ctrl+s'); await a.until('window.blobs.length'); eq(await a.eval(`const u=new Uint8Array(await window.blobs[0].arrayBuffer());let s='';for(const x of u)s+=String.fromCharCode(x);return btoa(s)`), Buffer.from(b).toString('base64'));
});
prova('ricaricando si torna allo stesso PDF, alla stessa pagina e allo stesso zoom', async a => {
  await a.open(molte(8), 'otto.pdf'); await a.eval(`pdfZoom(1.5);pdfGoTo(5);return 1`); await salvato(a); ok(/Bozza salvata/.test(await a.eval(`$('saveState').textContent`)));
  await a.reload(); await a.until(`state.mode==='pdf'&&Pv.ready&&Pv.name==='otto'`, 15000); await a.until(`Pv.page===5`); eq(await a.eval(`Math.round(Pv.zoom*100)`), 150);
  await a.eval(`runCommand('backup');return 1`); ok((await a.said(300)).some(t => /non è disponibile in PDF/.test(t)), 'il progetto JSON si può fare dal PDF');
});
prova('ricaricando un PDF con password: la si chiede di nuovo; con Esc il file non resta nella bozza', async a => {
  await a.pick(segreto({ user: 'Lince42zz' }), 'chiuso.pdf'); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`); await a.type('Lince42zz'); await a.key('Enter'); await a.until(`Pv.name==='chiuso'&&Pv.ready`); await salvato(a);
  await a.reload(); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`, 15000); await a.key('Escape'); await a.until(`$('modalbg').hidden`); eq(await a.eval(`[state.mode,!!Pv.doc,$('pdfStart').hidden]`), ['pdf', false, false]);
  await a.until(`!$('modalbg').hidden||true`); await wait(300); eq((await a.eval(DB(`st=>st.getAllKeys()`))).filter(x => /^pdf/.test(x)), []);
  await a.reload(); await wait(2500); eq(await a.eval(`[$('modalbg').hidden,!!Pv.doc]`), [true, false]);
});
prova('ricaricando mentre si lavora in Testo: il PDF torna in sottofondo e l\'app resta Testo', async a => {
  await a.open(molte(3), 'tre.pdf'); await salvato(a); await a.eval(`setMode('word');schedulePersist();return 1`); await wait(1500);
  await a.reload(); await a.until(`Pv.doc&&Pv.name==='tre'`, 15000); eq(await a.eval(`[state.mode,!!document.activeElement.closest('#pdfPane')]`), ['word', false]); ok(!(await a.said(200)).some(t => /^PDF/.test(t)), 'annuncia il PDF');
  await a.eval(`setMode('pdf');return 1`); eq(await a.eval(`[state.mode,Pv.doc.pages.length]`), ['pdf', 3]);
});
prova('ricaricando in Testo con un PDF protetto: la password si chiede solo passando a PDF', async a => {
  await a.pick(segreto({ user: 'Lince42zz' }), 'chiuso.pdf'); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`); await a.type('Lince42zz'); await a.key('Enter'); await a.until(`Pv.name==='chiuso'&&Pv.ready`); await salvato(a);
  await a.eval(`setMode('word');schedulePersist();return 1`); await wait(1500); await a.reload(); await wait(2500); eq(await a.eval(`[state.mode,$('modalbg').hidden]`), ['word', true]);
  await a.eval(`setMode('pdf');return 1`); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`, 8000); await a.type('Lince42zz'); await a.key('Enter'); await a.until(`Pv.name==='chiuso'&&Pv.ready`);
});
prova('«Chiudi il PDF»: il documento sparisce dalla vista e dalla bozza', async a => {
  await a.open(rosso(), 'r.pdf'); await salvato(a); await a.eval(`runCommand('pdClose');return 1`); await a.until(`!Pv.doc`); ok((await a.said(300)).some(t => /chiuso/i.test(t)), 'non dice che è chiuso');
  eq(await a.eval(`[$('pdfStart').hidden,state.mode]`), [false, 'pdf']); eq((await a.eval(DB(`st=>st.getAllKeys()`))).filter(x => /^pdf/.test(x)), []);
  await a.reload(); await wait(2000); eq(await a.eval(`!!Pv.doc`), false);
});
prova('copia vietata: niente copia neanche con una finestra aperta, da «Trova» o dai titoli della panoramica', async a => {
  await a.open(segreto({ P: -64 }), 'v.pdf'); await a.until('Pv.texts.size===2');
  const prova = `const ev=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});(arg?document.querySelector(arg):document).dispatchEvent(ev);return ev.defaultPrevented`;
  await a.eval(`getSelection().selectAllChildren(Pv.texts.get(0).el);runCommand('pdInfo');return 1`); await a.until(`!$('modalbg').hidden`); eq(await a.eval(prova, '#dlgBody'), true, 'con le proprietà aperte'); await a.key('Escape'); await a.until(`$('modalbg').hidden`);
  await a.eval(`getSelection().selectAllChildren(Pv.texts.get(0).el);runCommand('find');return 1`); await wait(150); eq(await a.eval(`$('findText').value`), '', 'Trova si riempie col testo vietato'); await a.eval(`closeFind(false);return 1`);
  await a.eval(`runCommand('pdOverview');return 1`); await a.until(`!$('modalbg').hidden&&$('pdfSum')`, 8000);
  eq(await a.eval(`const b=$('pdfSum');getSelection().selectAllChildren(b);const ev=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});b.dispatchEvent(ev);return ev.defaultPrevented`), true, 'dalla panoramica');
});
prova('il nome cambiato nel titolo resta dopo una ricarica', async a => {
  await a.open(rosso(), 'r.pdf'); await salvato(a); await a.eval(`const t=$('docTitle');t.value='Bilancio';t.dispatchEvent(new Event('input',{bubbles:true}));return 1`); await wait(1500); await salvato(a);
  await a.reload(); await a.until(`Pv.doc&&Pv.ready`, 15000); eq(await a.eval(`[Pv.name,$('docTitle').value]`), ['Bilancio', 'Bilancio']);
});
prova('menu File in PDF: stampa e chiudi ci sono, e dice che il PDF resta nella bozza', async a => {
  await a.open(rosso(), 'r.pdf'); await a.eval(`openFilePanel();return 1`); await a.until(`!$('filepanel').hidden`);
  eq(await a.eval(`['print','pdClose'].map(k=>[...document.querySelectorAll('#filepanel .file-side [data-file-action='+k+']')].some(b=>b.offsetParent))`), [true, true]); ok(/bozza/.test(await a.eval(`$('fileIntro').textContent`)), 'non parla della bozza');
  await a.eval(`document.querySelector('#filepanel .file-side [data-file-action=pdClose]').click();return 1`); await a.until(`!Pv.doc`);
});
prova('i suggerimenti di pagina prima e dopo dicono la scorciatoia vera', async a => {
  eq(await a.eval(`['pdPrev','pdNext'].map(k=>/Alt\\+Pg(Su|Giù)/.test(document.querySelector('#pdfBar [data-action='+k+']').dataset.tip))`), [true, true]);
});
prova('Esc mentre si prepara la panoramica dice che si ferma la lettura, non la ricerca', async a => {
  await a.open(fitte(200, 400, true), 'f.pdf'); await a.eval(`runCommand('pdOverview');return 1`); await wait(100); ok(await a.eval(`!!Pv.task`), 'la panoramica è già pronta: serve un documento più pesante'); await a.said(); await a.key('Escape');
  const d = (await a.said(300)).join(' '); ok(/Lettura.*interrotta/.test(d) && !/Ricerca/.test(d), d);
});
prova('Ctrl e + o − sulle pagine ingrandiscono il PDF, Ctrl+0 lo rimette al 100%', async a => {
  await a.open(rosso(), 'r.pdf'); await a.until('Pv.ready'); await a.eval(`$('pdfScroll').focus();return 1`); const m = MAC ? 'Meta' : 'Ctrl';
  await a.key(m + '+='); await wait(200); ok(await a.eval(`Pv.zoom>1`), 'non ingrandisce'); await a.key(m + '+-'); await a.key(m + '+-'); await wait(200); ok(await a.eval(`Pv.zoom<1`), 'non riduce'); await a.key(m + '+0'); await wait(200); eq(await a.eval(`Pv.zoom`), 1);
});
prova('due documenti: nella bozza resta solo il secondo', async a => {
  await a.open(rosso(), 'r.pdf'); await salvato(a); await a.open(blu(), 'b.pdf'); await salvato(a);
  eq(await a.eval(DB(`st=>st.getAllKeys()`)).then(k => k.filter(x => /^pdf/.test(x)).sort()), ['pdf', 'pdf-file']); eq(await a.eval(DB(`st=>st.get('pdf-file')`).replace('ok(out)', 'ok(out&&out.name)')), 'b.pdf');
});
prova('bozza rovinata: Ufficio parte lo stesso, con Testo e Calcolo intatti', async a => {
  await a.eval(`$('wordEditor').innerHTML='<p>Lettera importante</p>';state.wordHTML='<p>Lettera importante</p>';setMode('pdf');await persist();return 1`);
  await a.eval(DB(`st=>{st.put({bytes:'rotto',name:5},'pdf-file');return st.put({page:'x',zoom:-4,turn:7},'pdf')}`)); await a.reload(); await a.until(`state.mode==='pdf'`); await wait(500);
  eq(await a.eval(`[!!Pv.doc,$('pdfStart').hidden,state.wordHTML.includes('Lettera importante')]`), [false, false, true]);
  await a.eval(DB(`st=>{st.put({bytes:new Blob(['%PDF-rotto']),name:'x.pdf'},'pdf-file');return st.put({page:1e9,zoom:1e9,turn:45},'pdf')}`)); await a.reload(); await a.until(`state.mode==='pdf'`); await wait(800); eq(await a.eval(`[!!Pv.doc,state.wordHTML.includes('Lettera importante')]`), [false, true]);
});
prova('spazio esaurito o file troppo grande: il PDF non entra nella bozza e lo si dice', async a => {
  await a.eval(`const p=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){if(k==='pdf-file')throw new DOMException('pieno','QuotaExceededError');return p.call(this,v,k)};return 1`); await a.said();
  await a.open(rosso(), 'r.pdf'); await salvato(a); ok((await a.said(400)).some(t => /non .*conservat/i.test(t)), 'non lo dice'); ok(/senza il PDF/.test(await a.eval(`$('saveState').textContent`)));
  await a.eval(`setMode('word');return 1`); await a.until(`state.mode==='word'`); await wait(1300); ok(/Bozza salvata/.test(await a.eval(`$('saveState').textContent`)));
  await a.reload(); await a.eval(`PDF_DRAFT.max=100;return 1`); await a.said(); await a.open(blu(), 'b.pdf'); await salvato(a); ok((await a.said(400)).some(t => /troppo grande per la bozza/i.test(t)), 'non dice che è troppo grande'); eq(await a.eval(DB(`st=>st.getAllKeys()`)).then(k => k.includes('pdf-file')), false);
});
// Accessibilità: rilievi della revisione.
prova('cursore nel testo: si sceglie e si copia con la sola tastiera', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); await a.said(); await a.key('F7'); ok((await a.said(300)).some(t => /cursore nel testo/i.test(t)), 'non lo dice'); ok(await a.eval(`const c=document.querySelector('.pdf-caret')?.getBoundingClientRect(),s=$('pdfScroll').getBoundingClientRect();return c&&c.height>8&&c.left>s.left&&c.top>s.top&&c.bottom<s.bottom`), 'il cursore non si vede');
  await a.key((MAC ? 'Alt' : 'Ctrl') + '+Maiusc+ArrowRight'); eq(await a.eval(`getSelection().toString().trim()`), 'Titolo'); eq(await a.eval(COPIA), 'Titolo'); ok((await a.said(300)).some(t => /Titolo/.test(t)), 'non legge la parola');
  await a.key('ArrowDown');
  await a.key('Home'); await a.key('Maiusc+End'); eq(await a.eval(COPIA), 'Questa riga arriva quasi fino al bordo e la pa'); await a.key('ArrowDown'); await a.key('Home'); await a.key('Maiusc+ArrowRight'); await a.key('Maiusc+ArrowRight'); eq(await a.eval(COPIA), 'ro'); await a.key('Maiusc+ArrowLeft'); eq(await a.eval(COPIA), 'r');
  // Oltre l'ultima riga si passa alla pagina dopo, e indietro.
  await a.key('End'); for (let i = 0; i < 4; i++) await a.key('ArrowDown'); await a.until(`Pv.page===1||pdfPageOfNode(Pv.caret.node)===1`); await a.key('Escape'); eq(await a.eval(`[!!Pv.caret,!!document.querySelector('.pdf-caret')]`), [false, false]); await a.key('ArrowRight'); eq(await a.eval(`!!Pv.caret`), false);
});
prova('cursore nel testo: con Maiusc si sente solo ciò che si aggiunge o si toglie', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); await a.key('F7'); await a.key('ArrowDown'); await a.key('Home'); await a.said();
  const d = []; for (const k of ['Maiusc+ArrowRight', 'Maiusc+ArrowRight', 'Maiusc+ArrowLeft']) { await a.key(k); d.push((await a.said(300)).at(-1)); } eq(d, ['Q, scelto', 'u, scelto', 'u, tolto dalla scelta']);
  await a.key('Maiusc+End'); ok((await a.said(300)).at(-1).startsWith('uesta riga'), 'rilegge dall’inizio');
});
prova('cursore nel testo sul Mac: Opzione+frecce di parola in parola, Cmd+frecce a inizio e fine riga', async a => {
  if (!MAC) return; await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); await a.key('F7'); await a.said();
  await a.key('Alt+ArrowRight'); let d = (await a.said(300)).join(' '); ok(/Titolo/.test(d) && !/tornare/.test(d), d);
  await a.key('Meta+ArrowRight'); ok((await a.said(300)).some(t => /fine riga/.test(t)), 'Cmd+→ non va a fine riga'); await a.key('Meta+ArrowLeft'); ok((await a.said(300)).some(t => /inizio riga/.test(t)), 'Cmd+← non va a inizio riga');
});
prova('copia il testo della pagina, copia il paragrafo, seleziona tutto', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); await a.eval(`window.copiato=null;navigator.clipboard.writeText=async t=>{window.copiato=t};runCommand('pdCopyPage');return 1`); await a.until('window.copiato'); eq(await a.eval(`window.copiato.split('\\n').length`), 3);
  await a.eval(`window.copiato=null;const p=Pv.texts.get(0).leaves[2];p.tabIndex=-1;p.focus();runCommand('pdCopyPar');return 1`); await a.until('window.copiato'); eq(await a.eval('window.copiato'), 'Secondo paragrafo della pagina.'); await a.eval(`runCommand('pdSelAll')`); ok((await a.eval(COPIA)).endsWith('Testo della pagina due.'));
});
prova('il titolo dopo e quello prima partono da dove si sta leggendo, anche con due pagine in vista', async a => {
  const l = ['Uno', 'Due', 'Tre', 'Quattro'].map(t => ({ t, box: '0 0 300 150', s: '' })), o = pages(l); for (let i = 0; i < 4; i++) o[21 + i * 2] = { s: `BT /F 24 Tf 20 110 Td (${l[i].t}) Tj ET ${riga(20, 70, 'Testo normale della pagina, abbastanza lungo')}${riga(20, 50, 'e ancora una riga di testo normale')}` };
  await a.open(makePdf(o), 't.pdf'); await a.until('Pv.texts.size===4'); const qui = `document.activeElement.textContent`; for (const t of ['Uno', 'Due', 'Tre', 'Quattro']) { await a.key('Alt+Maiusc+PageDown'); await wait(60); eq(await a.eval(qui), t); } for (const t of ['Tre', 'Due', 'Uno']) { await a.key('Alt+Maiusc+PageUp'); await wait(60); eq(await a.eval(qui), t); }
  await a.eval(`const p=Pv.texts.get(1).leaves[1];p.tabIndex=-1;p.focus();return 1`); await a.key('Alt+Maiusc+PageUp'); await wait(60); eq(await a.eval(qui), 'Due');
});
prova('il focus su titoli, paragrafi e link si vede', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); await a.key('Alt+Maiusc+PageDown'); await wait(80);
  const r = await a.eval(`const r=document.querySelector('.pdf-ring')?.getBoundingClientRect(),b=Pv.texts.get(0).bits[0].span.getBoundingClientRect();return r&&[r.left<=b.left&&r.right>=b.right-2,r.top<=b.top+4&&r.bottom>=b.bottom-6,r.height<80]`); eq(r, [true, true, true]); await a.eval(`$('pdfScroll').focus()`); eq(await a.eval(`!!document.querySelector('.pdf-ring')`), false);
});
prova('colori forzati: il testo trasparente non copre la pagina e la scelta si vede', async a => {
  await a.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2'); eq(await a.eval(`const b=Pv.texts.get(0).bits[0].span,c=getComputedStyle(b);return [c.color,c.backgroundColor]`), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
});
prova('contorno della pagina e scelta: contrasto sufficiente in ogni tema', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); await a.until('Pv.texts.size===2');
  for (const [theme, contrast] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) { const r = await a.eval(`prefs.theme=arg[0];prefs.contrast=arg[1];applyPrefs();await new Promise(r=>setTimeout(r,250));const x=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),rgb=(c,on='#fff')=>{x.fillStyle=on;x.fillRect(0,0,1,1);x.fillStyle=c;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].slice(0,3)},L=c=>{const [r,g,b]=c.map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},C=(a,b)=>{a=L(a);b=L(b);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)};$('pdfPages').firstChild.focus();const ring=getComputedStyle($('pdfPages').firstChild),bg=getComputedStyle(document.querySelector('.pdf-view')).backgroundColor,sel=getComputedStyle(Pv.texts.get(0).bits[0].span,'::selection').backgroundColor;return [C(rgb(ring.outlineColor),rgb(bg)),C(rgb(sel),[255,255,255]),C(rgb(sel,'#000'),rgb(sel))]`, [theme, contrast]);
    ok(r[0] >= 3, `${theme} ${contrast}: contorno ${r[0].toFixed(2)}`); ok(r[1] >= (contrast ? 3 : 2.2), `${theme} ${contrast}: scelta ${r[1].toFixed(2)}`); ok(r[2] >= (contrast ? 3.9 : 4.5), `${theme} ${contrast}: testo scelto ${r[2].toFixed(2)}`); }
});
prova('con la pagina ingrandita il focus sulla pagina si vede comunque', async a => { await a.open(rosso(), 'r.pdf'); await a.eval(`pdfZoom(6);$('pdfScroll').focus();return 1`); await a.key('Home'); await a.eval(`$('pdfScroll').scrollTop=600`); ok(await a.eval(`const s=getComputedStyle($('pdfScroll'));return document.activeElement.className==='pdf-page'&&s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2&&parseFloat(s.outlineOffset)<0`)); });
prova('una ricerca di titoli lunga si ferma con Esc o con un altro comando, e non ruba il focus', async a => {
  const l = fitte(900, 60, true); await a.open(l, 'lungo.pdf'); await a.eval(`runCommand('pdNextHeading');return 1`); await wait(60); ok(await a.eval(`/titolo/i.test($('statusText').textContent)`), 'non si vede che sta cercando'); await a.key('Escape'); await wait(100); ok((await a.said(300)).some(t => /interrott/i.test(t)), 'non dice che si è fermato'); eq(await a.eval(`Pv.task`), null);
  await a.open(l, 'ancora.pdf'); await a.eval(`runCommand('pdOverview');return 1`); await wait(20); await a.eval(`runCommand('pdLast')`); await wait(1200); eq(await a.eval(`$('modalbg').hidden`), true);
});
prova('un file che non si apre: il motivo si sente per ultimo', async a => { await a.eval(`setMode('pdf')`); await a.said(400); await a.pick(bytes('ciao'), 'rotto.pdf'); const d = await a.said(900); ok(/non è un PDF/.test(d.at(-1)), JSON.stringify(d)); });
prova('panoramica: focus in alto, descrizione breve, lingua detta anche se manca', async a => {
  const o = pages(Array.from({ length: 40 }, (_, i) => ({ t: 'Titolo ' + i, s: riga(40, 250, 'Testo normale che segue il titolo, lungo') }))); await a.open(makePdf(o), 'p.pdf'); await a.until(`Pv.texts.size===40`); await a.eval(`runCommand('pdOverview');return 1`); await a.until(`!$('modalbg').hidden`); await wait(100);
  eq(await a.eval(`const p=$('modal'),e=document.activeElement.getBoundingClientRect(),m=p.getBoundingClientRect(),d=(p.getAttribute('aria-describedby')||'').split(' ').filter(Boolean).map(i=>$(i).textContent).join(' ');return [e.top>=m.top&&e.top<m.top+200,d.length<400,/Lingua non indicata dal documento/.test($('dlgBody').textContent)]`), [true, true, true]); await a.key('Escape');
  o[1] = '<</Type/Catalog/Pages 2 0 R/Lang(en)>>'; await a.open(makePdf(o), 'en.pdf'); await a.until(`Pv.texts.size===40`); await a.eval(`runCommand('pdOverview');return 1`); await a.until(`!$('modalbg').hidden`); eq(await a.eval(`$('dlgBody').querySelector('[data-go] [lang]').lang+'|'+$('dlgBody').querySelector('[data-go] [lang]').textContent`), 'en|Titolo 0');
});
prova('numero di pagina sbagliato: il campo lo dice; si accetta anche 1.234', async a => {
  await a.open(molte(1300), 'm.pdf'); await a.key('Ctrl+g'); await a.eval(`$('pdfPageNo').value='9999'`); await a.key('Enter'); await wait(100); eq(await a.eval(`const n=$('pdfPageNo');return [n.getAttribute('aria-invalid'),n.getAttribute('aria-describedby').split(' ').map(i=>$(i).textContent).join(' ').includes('da 1 a 1300'),document.activeElement===n]`), ['true', true, true]);
  await a.eval(`$('pdfPageNo').value='1.234';$('pdfPageNo').dispatchEvent(new Event('input',{bubbles:true}));return 1`); eq(await a.eval(`$('pdfPageNo').hasAttribute('aria-invalid')`), false); await a.key('Enter'); eq(await a.eval(`Pv.page`), 1233);
  await a.key('Ctrl+g'); await a.eval(`$('pdfPageNo').value='7';$('pdfScroll').focus();return 1`); ok((await a.said(400)).some(t => /pagina 1234/i.test(t.replace('.', ''))), 'uscendo senza Invio non dice che la pagina è rimasta quella');
});
prova('«Carica il testo» prende anche le pagine dopo e non toglie quelle appena lette', async a => {
  const l = Array.from({ length: 420 }, (_, i) => ({ s: riga(40, 250, `Parola${i + 1} della pagina`) })); await a.open(makePdf(pages(l)), 'lungo.pdf'); await a.until(`Pv.full&&!Pv.reading`, 15000); await a.eval(`pdfGoTo(290);return 1`); await wait(400);
  await a.eval(`const b=$('pdfPages').children[300].querySelector('button');b.focus({preventScroll:true});b.click();return 1`); await a.until(`Pv.texts.has(349)`, 20000); eq(await a.eval(`[Pv.texts.has(300),Pv.texts.has(325),Pv.texts.size<=66]`), [true, true, true]); ok((await a.said(500)).some(t => /350/.test(t)), 'non dice fin dove è arrivato');
});
prova('le informazioni sull’accessibilità parlano anche del PDF', async a => { await a.eval(`runCommand('help');return 1`); await a.until(`!$('modalbg').hidden`); ok(await a.eval(`/In PDF /.test($('dlgBody').textContent)&&/F7/.test($('dlgBody').textContent)`)); });
prova('su Mac i suggerimenti mostrano Cmd, e le scorciatoie per cambiare app valgono con tutti e due i tasti', async a => {
  if (process.platform !== 'darwin') return; eq(await a.eval(`const b=$('saveTop');showTip(b);const t=tip.textContent;return [/Cmd\\+S/.test(t),b.getAttribute('aria-keyshortcuts'),$('switchPdf').getAttribute('aria-keyshortcuts')]`), [true, 'Meta+S', 'Control+Alt+P Meta+Alt+P']); await a.key('Meta+Alt+p'); eq(await a.eval(`state.mode`), 'pdf');
});
// Fluidità: documenti con molto testo. fitte: n pagine con per righe di sei parole.
const fitte = (n, per = 60, pezzi = false) => { const testo = k => 'BT /F 8 Tf ' + Array.from({ length: per }, (_, r) => `1 0 0 1 30 ${820 - r * 13} Tm ${pezzi ? Array.from({ length: 20 }, (_, w) => `1 0 0 1 ${30 + w * 26} ${820 - r * 13} Tm (p${k}r${r}w${w}) Tj`).join(' ') : `(Pagina ${k} riga ${r}: il testo continua fino in fondo alla riga) Tj`}`).join(' ') + ' ET'; return makePdf(Object.assign(pages(Array.from({ length: n }, () => ({ box: '0 0 595 842' }))), Object.fromEntries(Array.from({ length: n }, (_, i) => [21 + i * 2, { s: testo(i + 1) }])))); };
const LETTO = `!Pv.reading&&!Pv.pumping&&!Pv.timer&&(Pv.full||Pv.texts.size===Pv.doc.pages.length)`;
prova('con molto testo caricato lo zoom resta svelto e le pagine non hanno scatti nascosti', async a => {
  await a.open(fitte(150), 'prosa.pdf'); await a.until(LETTO, 30000);
  const t = await a.eval(`const l=[];for(let i=0;i<9;i++){const t=performance.now();pdfZoom(i%2?1:1.1);document.body.offsetHeight;getComputedStyle(Pv.texts.get(Math.max(...Pv.texts.keys())).bits[0].span).color;l.push(performance.now()-t);await new Promise(r=>setTimeout(r,30))}return l.sort((a,b)=>a-b)[4]`); ok(t < 25, `uno scatto di zoom costa ${Math.round(t)} ms`);
  eq(await a.eval(`getComputedStyle($('pdfPages').firstChild).contentVisibility`), 'auto');
});
prova('mentre si legge il resto del documento si disegna subito la pagina su cui si salta', async a => {
  await a.open(fitte(500, 60, true), 'fitto.pdf'); await wait(100); ok(await a.eval(`Pv.texts.size<150`), 'già letto tutto: la prova non prova niente');
  const t = await a.eval(`const t=performance.now();pdfGoTo(180);while(!Pv.shown.get(180)?.c)await new Promise(r=>setTimeout(r,2));return performance.now()-t`); ok(t < 450, `pagina pronta dopo ${Math.round(t)} ms`);
});
prova('una pagina lenta da leggere in sottofondo lascia il posto a quella da disegnare', async a => {
  const p = pages([{}, {}, {}, { s: 'BT /F 8 Tf 20 20 Td ' + '(x) Tj '.repeat(400000) + 'ET' }, {}, {}, {}, {}, {}, {}]); await a.open(makePdf(p), 'lenta.pdf'); await a.until(`Pv.texts.size>=3&&!Pv.texts.has(3)&&Pv.reading`);
  await wait(30); const t = await a.eval(`const t=performance.now();pdfGoTo(9);while(!Pv.shown.get(9)?.c)await new Promise(r=>setTimeout(r,2));return [performance.now()-t,Pv.texts.has(3)]`); eq(t[1], false); ok(t[0] < 150, `pagina pronta dopo ${Math.round(t[0])} ms`);
  await a.until(`Pv.texts.size===10`, 20000);
});
prova('il testo di una pagina lenta da disegnare arriva prima che il disegno finisca', async a => {
  await a.pick(makePdf(pages([{ t: 'Subito leggibile', s: '0 0 m 1 900 3 5 250 300 c S '.repeat(120000) }])), 'lenta.pdf'); await a.until(`Pv.texts.has(0)`, 30000);
  eq(await a.eval(`[Pv.pumping,Pv.texts.get(0).read.blocks[0].text]`), [true, 'Subito leggibile']); await a.until(`Pv.ready&&!Pv.pumping`, 60000); eq(await a.eval(`const c=document.querySelector('#pdfPages canvas');return c.width>100`), true);
});
prova('un pizzico lungo disegna solo quando ci si ferma', async a => {
  await a.open(fitte(6), 'p.pdf'); await a.until(LETTO, 20000); const n = await a.eval(`let n=0;const m=new MutationObserver(l=>{for(const x of l)for(const c of x.addedNodes)if(c.tagName==='CANVAS')n++});m.observe($('pdfPages'),{childList:true,subtree:true});for(let i=0;i<60;i++){pdfZoom(1+i/60,pdfHold(300,300));await new Promise(r=>requestAnimationFrame(r))}const during=n;while(Pv.pumping||Pv.timer)await new Promise(r=>setTimeout(r,20));m.disconnect();return [during,n>0]`); eq(n, [0, true]);
});
prova('uscendo dal lettore le immagini delle pagine si liberano, e tornando si ridisegnano', async a => {
  await a.open(rosso(), 'r.pdf'); await a.until(FERMA); await a.eval(`PDF_REST.ms=200;setMode('word');return 1`); await wait(500); eq(await a.eval(`Pv.shown.size`), 0); await a.eval(`setMode('pdf')`); await a.until(`Pv.shown.get(0)?.c&&!Pv.pumping`); eq(await a.eval(COLORE), [255, 0, 0]);
});
prova('ostile: molti pezzetti, una scritta lunghissima, decine di migliaia di pagine', async a => {
  const uno = s => makePdf(pages([{ t: 'x', s }])), conta = `return document.querySelectorAll('.pdf-text .b').length`;
  await a.open(uno('BT /F 2 Tf ' + Array.from({ length: 12000 }, (_, i) => `1 0 0 1 ${i % 100 * 3} ${390 - (i / 100 | 0) * 3} Tm (w${i}) Tj`).join(' ') + ' ET'), 'a.pdf'); await a.until(LETTO, 20000); ok(await a.eval(conta) <= 8001, 'troppi pezzetti');
  await a.open(uno(`BT /F 1 Tf 0 10 Td (${'parola '.repeat(150000)}) Tj ET`), 'b.pdf'); await a.until(LETTO, 20000); ok(await a.eval(conta) <= 8001, 'troppi pezzetti in una scritta'); ok(await a.eval(`Pv.texts.get(0).el.textContent.length>1e6`), 'il testo non c’è tutto');
  await a.open(molte(30000), 'c.pdf'); const t = await a.eval(`const t=performance.now();pdfTextFull(0);return performance.now()-t`); ok(t < 600, `ferma ${Math.round(t)} ms`);
  const z = await a.eval(`const l=[],hold=pdfHold(300,300);for(let i=0;i<8;i++){const t=performance.now();$('pdfScroll').dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:10,clientX:700,clientY:400,cancelable:true,bubbles:true}));document.body.offsetHeight;l.push(performance.now()-t);await new Promise(r=>setTimeout(r,10))}await new Promise(r=>setTimeout(r,900));return [l.sort((a,b)=>a-b)[4],Pv.zoom<.8,$('pdfPages').style.transform]`); ok(z[0] < 30, `uno scatto costa ${Math.round(z[0])} ms`); eq(z.slice(1), [true, '']);
});
prova('zoom con la rotella in un documento lunghissimo: il punto sotto il puntatore resta lì', async a => {
  await a.open(molte(3000), 'l.pdf'); await a.eval(`pdfZoom(1.7),pdfGoTo(1500)`); const r = await a.eval(`const s=$('pdfScroll'),b=s.getBoundingClientRect(),h=pdfHold(400,300),at=()=>{const e=pdfBoxOf(h.i).getBoundingClientRect(),m=pdfView(h.i).matrix;return [e.left+m[0]*h.at[0]+m[4],e.top+m[3]*h.at[1]+m[5]]};for(let i=0;i<6;i++){s.dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:-20,clientX:b.left+400,clientY:b.top+300,cancelable:true,bubbles:true}));await new Promise(r=>setTimeout(r,16))}await new Promise(r=>setTimeout(r,500));const [x,y]=at();return [Math.abs(x-b.left-400)<3,Math.abs(y-b.top-300)<3,Pv.zoom>2]`); eq(r, [true, true, true]);
});
prova('copiare decine di migliaia di celle non ferma l’app', async a => {
  const t = await a.eval(`const top=document.createElement('div');top.innerHTML='<table>'+('<tr>'+'<td>cella </td>'.repeat(10)+'</tr>').repeat(6000)+'</table>';for(const r of top.querySelectorAll('tr'))[...r.children].forEach((c,i)=>c.col=i);const t=performance.now(),x=pdfPick(top);return [performance.now()-t,x.length,x.slice(0,12),x.endsWith('cella')]`); ok(t[0] < 600, `${Math.round(t[0])} ms`); eq(t.slice(1), [60000 * 6 - 1, 'cella\tcella\t', true]);
});
prova('ostile: pagine di misura assurda non impediscono di arrivare alle altre', async a => {
  await a.open(makePdf(pages([{}, { box: '0 0 5000000 5000000' }, { box: `0 0 ${'9'.repeat(400)} 300` }, { box: '0 0 600 100000000000000000000' }, { c: '0 0 1' }])), 'x.pdf'); await a.until(FERMA, 15000); eq(await a.eval(`Math.round(Pv.zoom*100)`), 100);
  await a.eval(`runCommand('pdLast')`); await a.until(`Pv.page===4&&Pv.shown.get(4)?.c`, 15000); await a.eval(`pdfGoTo(1),pdfZoom('page')`); ok(await a.eval(`const e=$('pdfPages').children[1].getBoundingClientRect(),s=$('pdfScroll').getBoundingClientRect();return e.width<=s.width&&e.height<=s.height`), 'pagina intera non sta nella vista');
});
prova('una pagina non scorre dentro sé stessa', async a => { await a.open(makePdf(pages([{ s: 'BT /F 20 Tf 40 -900 Td (Fuori) Tj ET' }])), 'f.pdf'); await a.until(LETTO); eq(await a.eval(`const p=$('pdfPages').firstChild;p.scrollTop=500;p.scrollLeft=300;return [p.scrollTop,p.scrollLeft]`), [0, 0]); });
prova('un nome di file che inganna con i versi di scrittura si ripulisce', async a => { await a.drop([['conto‮fdp.exe​.pdf', rosso()]]); await a.until(`Pv.ready`); eq(await a.eval(`return [Pv.name,$('docTitle').value]`), ['contofdp.exe', 'contofdp.exe']); ok(!/[‮​]/.test((await a.said()).join('')), 'resta negli annunci'); });
prova('un PDF che si apre mentre c’è una finestra non le ruba il focus, e chiude quelle del documento di prima', async a => {
  await a.open(makePdf(brani()), 'uno.pdf'); await a.until(LETTO); await a.eval(`runCommand('pdOverview');return 1`); await a.until(`!$('modalbg').hidden`); await a.drop([['due.pdf', blu()]]); await a.until(`Pv.name==='due'&&Pv.ready`); eq(await a.eval(`$('modalbg').hidden`), true);
  await a.eval(`openPalette();return 1`); await a.until(`!$('palettebg').hidden`); const f = await a.eval(`document.activeElement.id`); await a.drop([['tre.pdf', rosso()]]); await a.until(`Pv.name==='tre'&&Pv.ready`); eq(await a.eval(`document.activeElement.id`), f);
});
prova('cambiando documento durante la panoramica non si legge quello nuovo con i numeri del vecchio', async a => {
  await a.open(fitte(180), 'lungo.pdf'); await a.eval(`runCommand('pdOverview');return 1`); await a.drop([['corto.pdf', blu()]]); await a.until(`Pv.name==='corto'&&Pv.ready`); await wait(400); eq(await a.eval(`[Pv.facts.length,$('modalbg').hidden]`), [1, true]); eq(await a.eval(`pdfTextGet(7).then(()=>'letta',e=>e.code)`), 'pagina-mancante');
});
prova('motore: quattro riquadri fanno la pagina intera, punto per punto', async a => {
  const gs = '/Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>/ExtGState<</M<</BM/Multiply/ca .6>>/S<</SMask<</S/Luminosity/G 20 0 R>>>>>>/Shading<</S<</ShadingType 2/ColorSpace/DeviceRGB/Coords[0 0 200 200]/Extend[true true]/Function<</FunctionType 2/Domain[0 1]/N 1/C0[1 0 0]/C1[0 0 1]>>>>>>/Pattern<</P 21 0 R>>';
  const x = { 20: { d: '/Subtype/Form/BBox[0 0 200 200]/Group<</S/Transparency/CS/DeviceGray>>', s: '.5 g 30 30 150 150 re f' }, 21: { d: '/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 7 7]/XStep 7/YStep 7/Resources<<>>', s: '0 1 0 rg 1 1 3 3 re f' } };
  await a.open(makePdf(onePage('/S sh q /M gs .2 .8 .4 rg 20 20 121 99 re f Q /Pattern cs /P scn 60 20 110 90 re f q /S gs 0 g 50 70 100 80 re f Q .7 w 0 13 m 200 171 l S 0 g BT /F 31 Tf 14 88 Td (Riquadri) Tj ET', gs, x)), 'riquadri.pdf');
  const r = await a.eval(`const d=await pdfOpen(Pv.bytes.slice()),p=d.pages[0],one=async(area,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;await pdfRender(d,p,c.getContext('2d',{willReadFrequently:true}),{scale:2.5,area});return c.getContext('2d').getImageData(0,0,w,h).data};const v=pdfViewport(p,2.5),W=Math.ceil(v.w),H=Math.ceil(v.h),X=W*.4|0,Y=H*.6|0,all=await one(null,W,H);let worst=0,bad=0;for(const [x,y,w,h] of [[0,0,X,Y],[X,0,W-X,Y],[0,Y,X,H-Y],[X,Y,W-X,H-Y]]){const b=await one([x,y,w,h],w,h);for(let j=0;j<h;j++)for(let i=0;i<w;i++)for(let k=0;k<3;k++){const e=Math.abs(b[(j*w+i)*4+k]-all[((y+j)*W+x+i)*4+k]);if(e>worst)worst=e;if(e>6)bad++}}return [worst,bad,W*H]`);
  ok(r[1] < r[2] * .0005, `differenza massima ${r[0]}, punti diversi ${r[1]} su ${r[2]}`);
});
// Revisione finale.
prova('revisione: il PDF protetto della bozza, in attesa in Testo, non prende il posto di quello aperto dopo', async a => {
  await a.pick(segreto({ user: 'Lince42zz' }), 'chiuso.pdf'); await a.until(`!$('modalbg').hidden&&document.activeElement.id==='dlg_pw'`); await a.type('Lince42zz'); await a.key('Enter'); await a.until(`Pv.name==='chiuso'&&Pv.ready`); await salvato(a);
  await a.eval(`setMode('word');schedulePersist();return 1`); await wait(1500); await a.reload(); await wait(2500); eq(await a.eval(`[state.mode,!!Pv.later]`), ['word', true]);
  await a.pick(rosso(), 'nuovo.pdf'); await a.until(`Pv.name==='nuovo'&&Pv.ready`); await wait(800); eq(await a.eval(`[Pv.name,$('modalbg').hidden,!!Pv.later]`), ['nuovo', true, false]);
});
prova('revisione: gli avvisi della prima pagina si sentono anche nel secondo documento', async a => {
  const av = () => makePdf(pages([{ s: '/Manca Do' }, {}]));
  await a.open(av(), 'a.pdf'); await a.until('Pv.ready'); await wait(600); ok((await a.said(400)).some(t => /1 avviso in questa pagina/.test(t)), 'nel primo non si sente');
  await a.open(av(), 'b.pdf'); await a.until(`Pv.name==='b'&&Pv.ready`); await wait(600); ok((await a.said(400)).some(t => /1 avviso in questa pagina/.test(t)), 'nel secondo non si sente');
});
prova('revisione: un PDF trascinato mentre si prepara la stampa la ferma e chiude le finestre del primo', async a => {
  await a.open(makePdf(pages(Array.from({ length: 40 }, (_, i) => ({ c: '.2 .4 .6', s: Array.from({ length: 300 }, (_, k) => `${k} ${i} m ${k + 50} 300 l S`).join(' ') })))), 'lunga.pdf'); await a.eval(PRONTO); await a.eval(`runCommand('print');return 1`);
  await a.until(`!$('modalbg').hidden&&/stampa/i.test($('dlgTitle').textContent)`); await wait(150); await a.drop([['due.pdf', blu()]]); await a.until(`Pv.name==='due'&&Pv.ready`); await wait(1500);
  eq(await a.eval(`[window.pronto,$('pdfPrint').childElementCount,$('modalbg').hidden]`), [0, 0, true]);
  await a.eval(`runCommand('pdInfo');return 1`); await a.until(`!$('modalbg').hidden`); await a.drop([['tre.pdf', rosso()]]); await a.until(`Pv.name==='tre'&&Pv.ready`); eq(await a.eval(`$('modalbg').hidden`), true);
});
prova('revisione: senza requestIdleCallback le fasce si riempiono lo stesso', async a => {
  await a.eval(`delete window.requestIdleCallback;window.errs=[];addEventListener('unhandledrejection',e=>window.errs.push(String(e.reason)));return typeof requestIdleCallback`);
  await a.open(molte(2000), 'lungo.pdf'); await a.until(`Pv.ready&&Pv.bands`, 15000); await a.until(`Pv.bands.every(b=>b.done)`, 15000); eq(await a.eval(`window.errs`), []);
});
prova('revisione: un documento lasciato a metà mentre legge le etichette delle pagine si chiude', async a => {
  await a.open(rosso(), 'r.pdf'); const n = 400, o = molte(n, true); o[1] = '<</Type/Catalog/Pages 2 0 R/PageLabels<</Nums[' + Array.from({ length: n }, (_, i) => `${i} ${5000 + i} 0 R`).join(' ') + ']>>>>'; for (let i = 0; i < n; i++) o[5000 + i] = '<</S/r>>';
  const b64 = Buffer.from(blu()).toString('base64');
  await a.eval(`const P=Pv.doc.constructor.prototype,g=P.get,c=P.close;window.docs=new Set;window.shut=new Set;window.fired=0;P.close=function(){shut.add(this);return c.call(this)};P.get=function(x){docs.add(this);if(!fired&&x&&x.num===5200){fired=1;const d=new DataTransfer();d.items.add(new File([Uint8Array.from(atob(arg),c=>c.charCodeAt(0))],'b.pdf'));$('docRegion').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}))}return g.call(this,x)};return 1`, b64);
  await a.drop([['etichette.pdf', makePdf(o)]]); await a.until(`Pv.name==='b'&&Pv.ready`); await wait(800);
  eq(await a.eval(`[fired,[...docs].filter(d=>d!==Pv.doc&&!shut.has(d)).length]`), [1, 0]);
});
prova('revisione: la panoramica dice la lingua anche senza lo strato di testo della prima pagina', async a => {
  const o = pages([{ t: 'Uno', s: riga(40, 250, 'Testo della prima pagina') }, { t: 'Due', s: riga(40, 250, 'Testo della seconda pagina') }]); o[1] = '<</Type/Catalog/Pages 2 0 R/Lang(en-GB)>>'; await a.open(makePdf(o), 'lingua.pdf'); await a.until(LETTO);
  await a.eval(`for(const k of [...Pv.texts.keys()])Pv.texts.delete(k);return 1`); await a.key('Alt+Maiusc+d'); await a.until(`!$('modalbg').hidden`); ok((await a.eval(`$('dlgBody').textContent`)).includes('inglese'), 'la lingua non c’è');
});
prova('revisione: «Chiudi il PDF» non tiene in memoria le pagine del documento chiuso', async a => {
  await a.open(rosso(), 'r.pdf'); await a.until(`Pv.ready&&Pv.shown.size`); await a.eval(`window.tele=[...document.querySelectorAll('.pdf-page canvas')];return 1`); await a.eval(`runCommand('pdClose');return 1`); await a.until(`!Pv.doc`);
  eq(await a.eval(`[Pv.boxes.length,!!Pv.bands,tele.length>0&&tele.every(c=>c.width===0)]`), [0, false, true]);
  await a.open(rosso(), 'r.pdf'); await a.until(`Pv.ready&&Pv.shown.size`); await a.eval(`window.tele=[...document.querySelectorAll('.pdf-page canvas')];return 1`); await a.open(blu(), 'b.pdf'); await a.until(`Pv.name==='b'&&Pv.ready`); eq(await a.eval(`tele.length>0&&tele.every(c=>c.width===0)`), true);
});
prova('revisione: «Copia il paragrafo» dalla seconda riga copia tutto il paragrafo', async a => {
  await a.open(makePdf(brani()), 'b.pdf'); await a.until(`/rola divisa/.test(pdfBoxOf(0).querySelector('.pdf-text')?.textContent)`);
  await a.eval(`window.copiato=null;navigator.clipboard.writeText=async t=>{window.copiato=t};const w=document.createTreeWalker(pdfBoxOf(0).querySelector('.pdf-text'),NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())&&!/rola divisa/.test(n.data));const e=n.parentElement;e.tabIndex=-1;e.focus();runCommand('pdCopyPar');return 1`); await a.until('window.copiato');
  const t = await a.eval('window.copiato'); ok(/^Questa riga/.test(t) && /con la fine\.$/.test(t), 'copiato: ' + t);
});
prova('revisione: «-» da solo o con Ctrl rimpicciolisce di un passo solo; con Maiusc niente', async a => {
  await a.open(rosso(), 'r.pdf'); await a.until(FERMA, 15000); await wait(300); await a.eval(`$('pdfScroll').focus();pdfZoom(1);return 1`); await wait(200);
  const passo = await a.eval(`runCommand('zoomDown');const z=Pv.zoom;pdfZoom(1);return z`); await wait(200); await a.eval(`$('pdfScroll').focus();return 1`);
  await a.key('Maiusc+-'); await wait(150); eq(await a.eval('Pv.zoom'), 1);
  await a.key('-'); await wait(150); eq(await a.eval('Pv.zoom'), passo); await a.eval(`pdfZoom(1);$('pdfScroll').focus();return 1`); await wait(200);
  await a.key((await a.eval('MAC') ? 'Meta' : 'Ctrl') + '+-'); await wait(150); eq(await a.eval('Pv.zoom'), passo);
});
prova('revisione: un PDF che finisce di aprirsi mentre si è in Testo non chiude la barra Trova di Testo', async a => {
  await a.eval(`setMode('word');runCommand('find');return 1`); await a.until(`!$('findbar').hidden`); const b64 = Buffer.from(rosso()).toString('base64');
  await a.eval(`pdfOpenFile(new File([Uint8Array.from(atob(arg),c=>c.charCodeAt(0))],'x.pdf'),{keep:true});return 1`, b64); await a.until(`Pv.name==='x'`); await wait(300);
  eq(await a.eval(`[state.mode,$('findbar').hidden]`), ['word', false]);
});
prova('revisione: l’avviso di una pagina si dice una volta, non a ogni ritorno nell’app', async a => {
  await a.open(makePdf(pages([{ s: '/Manca Do' }, {}])), 'av.pdf'); await a.until('Pv.ready'); await wait(600); ok((await a.said(400)).some(t => /1 avviso in questa pagina/.test(t)), 'non si sente');
  await a.eval(`setMode('word');return 1`); await wait(200); await a.eval(`setMode('pdf');return 1`); await wait(600); ok(!(await a.said(400)).some(t => /avvis/.test(t)), 'ripetuto');
});
prova('revisione: ingrandendo la finestra le pagine che compaiono si disegnano', async a => {
  await a.open(molte(40), 'm.pdf'); await a.until(FERMA, 15000); await a.eval(`pdfZoom(.25);return 1`); await wait(500); await a.until(FERMA, 15000); await a.eval(`$('pdfScroll').style.height='60px';dispatchEvent(new Event('resize'));return 1`); await wait(600); await a.until(FERMA, 15000);
  await a.eval(`$('pdfScroll').style.height='';dispatchEvent(new Event('resize'));return 1`); await wait(800); await a.until(FERMA, 15000);
  eq(await a.eval(`const {first,last}=pdfVisible(),out=[last-first>=2?'':'poche pagine in vista'];for(let i=first;i<=last;i++)if(!Pv.shown.get(i)?.c)out.push(i);return out`), ['']);
});
await run('App PDF in Chrome');
