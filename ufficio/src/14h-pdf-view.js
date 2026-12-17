// App PDF: il documento aperto, le pagine a schermo e i comandi. Si tiene aperto un documento alla volta.
// Pv.seq cresce a ogni apertura: ciò che arriva con un numero vecchio si butta.
const Pv={doc:null,bytes:null,name:'',page:0,seq:0,ready:false,opening:null,drawing:null};
const PDF_OPEN_SAY={password:'è protetto da una password','cifratura-non-disponibile':'usa una cifratura che qui non si può aprire','senza-pagine':'non contiene pagine','non-pdf':'non è un PDF o è troppo rovinato','compressione-sconosciuta':'usa una compressione non prevista',vuoto:'è vuoto'};
const pdfPagesSay=n=>n===1?'1 pagina':n.toLocaleString('it-IT')+' pagine';
// Un PDF si riconosce dal nome, dal tipo o dalle prime lettere, che possono stare dopo qualche byte estraneo.
async function pdfIsFile(file){if(!file)return false;if(/\.pdf$/i.test(file.name||'')||file.type==='application/pdf')return true;if(OPENERS.has((file.name||'').split('.').pop().toLowerCase()))return false;try{return pdfFind(new Uint8Array(await file.slice(0,1024).arrayBuffer()),'%PDF-')>=0}catch(e){return false}}
async function pdfOpenFile(file){const seq=++Pv.seq,name=file.name||'Documento.pdf';Pv.opening?.abort();const stop=Pv.opening=new AbortController();
 try{status(`Apertura di ${name}…`);const bytes=new Uint8Array(await file.arrayBuffer());if(!bytes.length)throw pdfError('vuoto','Il file è vuoto');
  const doc=await pdfOpen(bytes,{signal:stop.signal});if(seq!==Pv.seq)return;
  pdfSet(doc,bytes,name.replace(/\.pdf$/i,'')||'Documento');status('Aperto: '+name)}
 catch(e){if(seq!==Pv.seq||e.code==='interrotto')return;if(!e.code)console.error(e);const why=PDF_OPEN_SAY[e.code]||e.message;toast(`Impossibile aprire ${name}: ${why}`);status('Errore: '+why)}}
// Mette il documento al posto di quello di prima, anche se si stava ancora disegnando.
function pdfSet(doc,bytes,name){Pv.drawing?.abort();Object.assign(Pv,{doc,bytes,name,page:0,ready:false});
 $('pdfStart').hidden=true;$('pdfWork').hidden=false;$('pdfPages').replaceChildren();
 if(isPdf()){$('docTitle').value=name;updateTitle();pdfShow();pdfFocus();announce(pdfSummary())}else setMode('pdf')}
const pdfSummary=()=>Pv.doc?`${Pv.name}, ${pdfPagesSay(Pv.doc.pages.length)}`:'apri un documento';
function pdfShow(){$('pdfStart').hidden=!!Pv.doc;$('pdfWork').hidden=!Pv.doc;$('pdfStats').textContent=Pv.doc?pdfPagesSay(Pv.doc.pages.length):'';if(Pv.doc)pdfDraw()}
function pdfLeave(){Pv.drawing?.abort()}
function pdfFocus(){(Pv.doc?$('pdfScroll'):$('pdfOpenBtn')).focus()}
async function pdfDraw(){const {doc,seq}=Pv,page=doc.pages[Pv.page];Pv.drawing?.abort();const stop=Pv.drawing=new AbortController(),dpr=devicePixelRatio||1,scale=4/3*dpr,v=pdfViewport(page,scale),c=pdfCanvas(Math.ceil(v.w),Math.ceil(v.h),scale);c.style.width=v.w/dpr+'px';
 const box=document.createElement('div');box.className='pdf-page';box.append(c);
 try{await pdfRender(doc,page,c.getContext('2d'),{scale,signal:stop.signal});if(stop.signal.aborted||Pv.doc!==doc)return;$('pdfPages').replaceChildren(box);Pv.ready=true}catch(e){if(e.code!=='interrotto')throw e}}
function pdfCopy(){if(Pv.doc){download(new Blob([Pv.bytes],{type:'application/pdf'}),extName(Pv.name,'pdf'),'application/pdf');toast('Copia del PDF scaricata')}else toast('Apri prima un PDF')}
const PDF_ACTIONS={open:()=>$('fileInput').click(),pdCopy:pdfCopy};
$('pdfOpenBtn').onclick=()=>runCommand('open');
const pdfFileDetails=dd=>Pv.doc?dd('Nome',Pv.name)+dd('Tipo','Documento PDF')+dd('Contenuto',pdfPagesSay(Pv.doc.pages.length)):dd('Documento','Nessun PDF aperto');
