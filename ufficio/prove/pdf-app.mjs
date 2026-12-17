// Prove dell'app PDF dentro Tassello Ufficio costruito, in Chrome vero: node ufficio/prove/pdf-app.mjs
// NOME=parte-del-nome esegue solo le prove che lo contengono. Senza Chrome le prove si saltano, e lo si dice.
import { test, eq, ok, run, makePdf, onePage, bytes } from './pdf-base.mjs';
import { deflateSync } from 'node:zlib';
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
const molte = n => { const o = { 1: '<</Type/Catalog/Pages 2 0 R>>', 2: `<</Type/Pages/MediaBox[0 0 595 842]/Resources<<>>/Count ${n}/Kids[${Array.from({ length: n }, (_, i) => `${10 + i} 0 R`).join(' ')}]>>`, 3: { s: '1 0 0 rg 0 0 595 842 re f' }, 4: { s: '0 0 1 rg 0 0 595 842 re f' } }; for (let i = 0; i < n; i++) o[10 + i] = `<</Type/Page/Parent 2 0 R/Contents ${i % 2 ? 4 : 3} 0 R>>`; return makePdf(o); };
const FERMA = `!Pv.pumping&&!Pv.timer`, TELE = `const l=[...document.querySelectorAll('#pdfPages canvas')];return {pagine:new Set(l.map(c=>c.parentNode)).size,punti:l.reduce((a,c)=>a+c.width*c.height,0),lato:Math.max(0,...l.map(c=>Math.max(c.width,c.height)))}`;
// Il punto del PDF (pagina, x, y) che sta al centro della vista, e dove sta a schermo un punto del PDF.
const DOVE = `const b=$('pdfScroll').getBoundingClientRect(),p=$('pdfPages').children[arg[0]].getBoundingClientRect(),page=Pv.doc.pages[arg[0]],v=pdfViewport(page,p.width/pdfViewport(page,1,false,Pv.turn).w,false,Pv.turn),m=v.matrix;return [p.left-b.left+m[0]*arg[1]+m[2]*arg[2]+m[4],p.top-b.top+m[1]*arg[1]+m[3]*arg[2]+m[5],$('pdfScroll').clientWidth/2,$('pdfScroll').clientHeight/2]`;
prova('2000 pagine: si apre subito e la memoria non cresce', async a => {
  const b = molte(2000); await a.eval(`window.t0=0;$('fileInput').addEventListener('change',()=>{window.t0=performance.now();const i=setInterval(()=>{if(Pv.ready){clearInterval(i);window.t1=performance.now()-window.t0}},5)},true);return 1`);
  await a.open(b, 'lungo.pdf'); await wait(60); const t = await a.eval('window.t1'); ok(t < 1000, `prima pagina dopo ${t} ms`);
  eq(await a.eval(`$('pdfPages').children.length`), 2000);
  const max = await a.eval(`let worst=[0,0];const seen=()=>{const l=[...document.querySelectorAll('#pdfPages canvas')];worst=[Math.max(worst[0],new Set(l.map(c=>c.parentNode)).size),Math.max(worst[1],l.reduce((a,c)=>a+c.width*c.height,0))]};for(let i=0;i<200;i++){pdfGoTo(i*7919%2000);await new Promise(r=>setTimeout(r,i%5?4:60));seen()}return worst`);
  ok(max[0] <= 5 && max[1] < 96e6, `tele ${max}`); await a.eval(`pdfGoTo(1001)`); await a.until(FERMA); eq(await a.eval(`[Pv.page,$('pdfPageNo').value]`), [1001, '1002']);
  eq(await a.eval(`const c=$('pdfPages').children[1001].querySelector('canvas');return [...c.getContext('2d').getImageData(9,9,1,1).data].slice(0,3)`), [0, 0, 255]);
});
prova('30.000 pagine: anche al massimo zoom si arriva all’ultima', async a => {
  await a.open(molte(30000), 'enorme.pdf'); await a.eval(`pdfZoom(4)`); await a.eval(`runCommand('pdLast')`); await wait(150); await a.until(FERMA, 15000);
  ok(await a.eval(`const s=$('pdfScroll'),r=$('pdfPages').lastChild.getBoundingClientRect(),b=s.getBoundingClientRect();return Pv.page===29999&&r.top<b.bottom&&r.bottom>b.top&&r.height>50&&!!$('pdfPages').lastChild.querySelector('canvas')`), 'l’ultima pagina non si raggiunge');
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
  const r = await a.eval(`const g=[],m=new MutationObserver(l=>{for(const x of l)for(const c of x.addedNodes)if(c.tagName==='CANVAS')g.push([[...$('pdfPages').children].indexOf(c.parentNode),stop])});let stop=false;m.observe($('pdfPages'),{childList:true,subtree:true});const s=$('pdfScroll'),P=$('pdfPages').children;for(let i=3;i<=90;i++){s.scrollTop=P[i].offsetTop-8;await new Promise(r=>requestAnimationFrame(r))}stop=true;while(Pv.pumping||Pv.timer||!P[90].querySelector('canvas'))await new Promise(r=>setTimeout(r,20));await new Promise(r=>setTimeout(r,200));m.disconnect();return g`);
  eq(r.filter(x => x[1])[0][0], 90); ok(r.filter(x => !x[1]).length < 30, `disegnate ${r.length} pagine per strada`);
});
prova('ostile: pagina enorme e pagina invisibile', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0', box: '0 0 14400 14400' }, { c: '0 1 0', box: '0 0 .02 .02' }, { c: '0 0 1' }, { c: '0 0 1', box: '0 0 14400 3' }])), 'strane.pdf');
  for (const z of [4, .25, 1]) for (const p of [0, 1, 3, 2]) { await a.eval(`pdfZoom(arg[0]),pdfGoTo(arg[1])`, [z, p]); await wait(200); await a.until(FERMA, 15000); const t = await a.eval(TELE); ok(t.lato <= 16384 && t.punti < 96e6, `${z} ${p} ${JSON.stringify(t)}`); }
  for (const f of ['width', 'page']) for (const p of [1, 3, 0]) { await a.eval(`pdfGoTo(arg[1]),pdfZoom(arg[0])`, [f, p]); await wait(150); await a.until(FERMA, 15000); ok(await a.eval(`Pv.zoom>=.05&&Pv.zoom<=8`)); }
}, { scale: 2 });
prova('comandi di pagina: barra, tasti, numero scritto e annunci', async a => {
  await a.open(makePdf(pages([{ c: '1 0 0' }, { c: '0 1 0' }, { c: '0 0 1' }])), 'tre.pdf'); await a.said(400); const page = () => a.eval('Pv.page+1');
  await a.eval(`runCommand('pdNext')`); eq(await page(), 2); eq(await a.said(500), ['Pagina 2 di 3']); await a.eval(`runCommand('pdLast')`); eq(await page(), 3); await a.said(500); await a.eval(`runCommand('pdNext')`); eq(await a.said(500), ['Pagina 3 di 3, l’ultima']);
  await a.eval(`runCommand('pdFirst')`); await a.said(400); await a.eval(`runCommand('pdPrev')`); eq(await a.said(500), ['Pagina 1 di 3, la prima']);
  await a.key('Ctrl+g'); eq(await a.eval(`document.activeElement.id`), 'pdfPageNo'); await a.eval(`document.activeElement.value='3'`); await a.key('Enter'); eq(await page(), 3); eq(await a.eval(`document.activeElement.id`), 'pdfScroll'); eq(await a.said(500), ['Pagina 3 di 3']);
  for (const v of ['99', 'x', '']) { await a.key('Ctrl+g'); await a.eval(`document.activeElement.value=arg`, v); await a.key('Enter'); eq(await page(), 3); ok((await a.said(500)).some(t => /da 1 a 3/.test(t)), 'manca la spiegazione'); eq(await a.eval(`document.activeElement.id`), 'pdfPageNo'); await a.key('Escape'); eq(await a.eval(`[document.activeElement.id,$('pdfPageNo').value]`), ['pdfScroll', '3']); }
  await a.eval(`runCommand('zoomUp')`); ok((await a.said(400)).some(t => /^Zoom \d+%$/.test(t))); await a.eval(`runCommand('pdFitPage')`); ok(await a.eval(`const p=$('pdfPages').children[Pv.page].getBoundingClientRect(),s=$('pdfScroll');return p.height<=s.clientHeight&&p.width<=s.clientWidth`)); await a.eval(`runCommand('pdFitWidth')`); ok(await a.eval(`const p=$('pdfPages').children[Pv.page].getBoundingClientRect(),s=$('pdfScroll');return p.width<=s.clientWidth&&p.width>s.clientWidth-60`)); await a.eval(`runCommand('zoomReset')`); eq(await a.eval('Pv.zoom'), 1); await a.eval(`runCommand('pdTurnRight')`); eq(await a.eval('Pv.turn'), 90); ok((await a.said(400)).some(t => /ruotat/i.test(t)));
  await a.open(blu(), 'altro.pdf'); eq(await a.eval(`[Pv.page,Pv.turn,$('pdfPages').children.length,$('pdfPageNo').value]`), [0, 0, 1, '1']);
});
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
prova('un file ostile non chiude la scheda', async a => {
  const d = deflateSync(Buffer.from('[' + '()'.repeat(32e6))); await a.pick(makePdf(onePage('', '', { 4: { d: '/Filter/FlateDecode', s: d } })), 'ostile.pdf'); await a.until(`state.mode==='pdf'&&Pv.ready`, 18000); await a.eval(`setMode('word')`); eq(await a.eval(`state.mode`), 'word'); await a.open(blu(), 'dopo.pdf'); eq(await a.eval(COLORE), [0, 0, 255]);
});
prova('motore: quattro riquadri fanno la pagina intera, punto per punto', async a => {
  const gs = '/Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>/ExtGState<</M<</BM/Multiply/ca .6>>/S<</SMask<</S/Luminosity/G 20 0 R>>>>>>/Shading<</S<</ShadingType 2/ColorSpace/DeviceRGB/Coords[0 0 200 200]/Extend[true true]/Function<</FunctionType 2/Domain[0 1]/N 1/C0[1 0 0]/C1[0 0 1]>>>>>>/Pattern<</P 21 0 R>>';
  const x = { 20: { d: '/Subtype/Form/BBox[0 0 200 200]/Group<</S/Transparency/CS/DeviceGray>>', s: '.5 g 30 30 150 150 re f' }, 21: { d: '/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 7 7]/XStep 7/YStep 7/Resources<<>>', s: '0 1 0 rg 1 1 3 3 re f' } };
  await a.open(makePdf(onePage('/S sh q /M gs .2 .8 .4 rg 20 20 121 99 re f Q /Pattern cs /P scn 60 20 110 90 re f q /S gs 0 g 50 70 100 80 re f Q .7 w 0 13 m 200 171 l S 0 g BT /F 31 Tf 14 88 Td (Riquadri) Tj ET', gs, x)), 'riquadri.pdf');
  const r = await a.eval(`const d=await pdfOpen(Pv.bytes.slice()),p=d.pages[0],one=async(area,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;await pdfRender(d,p,c.getContext('2d',{willReadFrequently:true}),{scale:2.5,area});return c.getContext('2d').getImageData(0,0,w,h).data};const v=pdfViewport(p,2.5),W=Math.ceil(v.w),H=Math.ceil(v.h),X=W*.4|0,Y=H*.6|0,all=await one(null,W,H);let worst=0,bad=0;for(const [x,y,w,h] of [[0,0,X,Y],[X,0,W-X,Y],[0,Y,X,H-Y],[X,Y,W-X,H-Y]]){const b=await one([x,y,w,h],w,h);for(let j=0;j<h;j++)for(let i=0;i<w;i++)for(let k=0;k<3;k++){const e=Math.abs(b[(j*w+i)*4+k]-all[((y+j)*W+x+i)*4+k]);if(e>worst)worst=e;if(e>6)bad++}}return [worst,bad,W*H]`);
  ok(r[1] < r[2] * .0005, `differenza massima ${r[0]}, punti diversi ${r[1]} su ${r[2]}`);
});
await run('App PDF in Chrome');
