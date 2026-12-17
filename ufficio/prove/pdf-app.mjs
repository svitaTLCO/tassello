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
