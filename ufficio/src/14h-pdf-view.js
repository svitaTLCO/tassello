// App PDF: il documento aperto, le pagine a schermo e i comandi. Si tiene aperto un documento alla volta.
// Pv.seq cresce a ogni apertura: ciò che arriva con un numero vecchio si butta.
// shown: le pagine che hanno una tela. texts: quelle con il testo nella pagina; facts: che cosa c'è in ogni pagina letta, anche se il testo è stato tolto. hold: il punto al centro della vista. job: il disegno in corso. notes: gli avvisi di ogni pagina.
const Pv={doc:null,bytes:null,name:'',page:0,seq:0,ready:false,opening:null,zoom:1,fit:'auto',turn:0,hold:null,mark:'',shown:new Map(),texts:new Map(),facts:[],wait:new Map(),chars:0,next:0,full:false,marks:[],side:'marks',trail:[],tabs:'',reading:false,textStop:null,notes:{},job:null,pumping:false,timer:0,since:0,boxes:[],vis:null,grab:null,rest:0,shut:null,task:null,caret:null,tick:0};
// Dopo quanto tempo in un'altra app le immagini delle pagine si liberano.
const PDF_REST={ms:20000};
const PDF_OPEN_SAY={password:'è protetto da una password','cifratura-non-disponibile':'usa una cifratura che qui non si può aprire','senza-pagine':'non contiene pagine','non-pdf':'non è un PDF o è troppo rovinato','compressione-sconosciuta':'usa una compressione non prevista',vuoto:'è vuoto'};
// Una frase per ogni avviso del motore, per chi usa l'app.
const PDF_SAY={'annidamento':'Alcuni elementi sono annidati troppo in profondità e non si disegnano.','annotazioni':'Alcune note o campi sopra la pagina non si possono mostrare.','argomenti-mancanti':'Alcuni comandi di disegno sono incompleti e sono stati saltati.','chiuso':'Il documento è stato chiuso mentre lo si leggeva.',
 'cifratura-illeggibile':'Le informazioni sulla protezione sono rovinate.','cifratura-non-disponibile':'Il documento usa una protezione che qui non si può aprire.','colore-sconosciuto':'Alcuni colori sono descritti in un modo non previsto e possono essere diversi.','compressione-sconosciuta':'Il documento usa una compressione non prevista.',
 'contenuto-illeggibile':'Una parte del contenuto della pagina è rovinata.','contenuto-mancante':'Manca una parte del contenuto della pagina.','file-riparato':'Il file era rovinato ed è stato riparato per aprirlo.','filtro-sconosciuto':'Alcune parti usano una compressione non prevista e mancano.',
 'flusso-esterno':'Alcune parti stanno in un altro file, che qui non si apre.','flusso-troncato':'Alcune parti del file sono troncate.','flusso-troppo-grande':'Alcune parti sono troppo grandi e sono state saltate.','font-illeggibile':'Un tipo di carattere è rovinato: le scritte possono avere un altro aspetto.',
 'font-incompleto':'Un tipo di carattere è incompleto: qualche lettera può mancare.','font-sostituito':'Un tipo di carattere non è incluso ed è stato sostituito con uno simile.','funzione-sconosciuta':'Alcune sfumature o colori usano un calcolo non previsto.','fusione-approssimata':'Alcuni effetti di trasparenza sono approssimati.',
 'fusione-sconosciuta':'Alcuni effetti di trasparenza non sono previsti e sono stati semplificati.','glifo-illeggibile':'Alcune lettere sono rovinate e non si disegnano.','glifo-mancante':'Alcune lettere mancano nel tipo di carattere.','immagine-illeggibile':'Manca un’immagine perché è rovinata.',
 'immagine-incerta':'Un’immagine potrebbe non essere disegnata bene.','immagine-incompleta':'Un’immagine è incompleta.','immagine-troppo-grande':'Un’immagine è troppo grande e non si mostra.','interrotto':'La lettura è stata interrotta.',
 'mappa-del-testo-illeggibile':'Il testo di alcune scritte non si può ricavare: copia e ricerca possono sbagliare.','mappa-non-supportata':'Alcune scritte usano una codifica non prevista.','maschera-saltata':'Un ritaglio o una trasparenza sono stati saltati.','modulo-xfa':'Contiene un modulo di un tipo non previsto: si vede la versione semplice.',
 'motivo-incompleto':'Un motivo di riempimento è incompleto.','motivo-saltato':'Un motivo di riempimento è stato saltato.','non-pdf':'Il file non è un PDF o è troppo rovinato.','oggetto-illeggibile':'Una parte del file è rovinata.',
 'oggetto-sconosciuto':'Una parte del file è di un tipo non previsto.','operatore-non-riuscito':'Alcuni comandi di disegno non sono riusciti.','operatore-sconosciuto':'Alcuni comandi di disegno non sono previsti e sono stati saltati.','pagina-illeggibile':'La pagina non si può disegnare.',
 'pagina-mancante':'Una pagina manca o è rovinata.','pagina-ridotta':'La pagina è molto grande ed è stata disegnata più piccola.','pagina-troppo-complessa':'La pagina è troppo complessa: se ne vede solo una parte.','pagine-circolari':'L’elenco delle pagine è rovinato: alcune pagine possono mancare.',
 'password':'Il documento è protetto da una password.','password-sbagliata':'La password non è giusta.','profilo-illeggibile':'Un profilo di colore è rovinato: i colori possono essere diversi.','riquadro-non-valido':'Le misure della pagina sono rovinate e sono state corrette.',
 'risorsa-mancante':'Manca una parte della pagina, come un’immagine o un tipo di carattere.','scala-non-valida':'Una misura non ha senso ed è stata ignorata.','senza-pagine':'Il documento non contiene pagine.','sfumatura-incompleta':'Una sfumatura è incompleta.',
 'sfumatura-saltata':'Una sfumatura è stata saltata.','sovrastampa':'Alcuni colori stampati uno sull’altro possono essere diversi.','tag-illeggibili':'La struttura per la lettura è rovinata: l’ordine è stato ricavato dalla pagina.','tag-troncati':'La struttura per la lettura è incompleta.',
 'tela-mancante':'Il browser non ha dato spazio per disegnare la pagina.','testo-non-leggibile':'Una parte del testo non si può leggere.','testo-senza-font':'Alcune scritte non indicano il tipo di carattere.','troppe-pagine':'Il documento dichiara troppe pagine: se ne aprono solo una parte.',
 'troppi-avvisi':'Ci sono molti altri avvisi in questa pagina.','vuoto':'Il file è vuoto.'};
const pdfPagesSay=n=>n===1?'1 pagina':n.toLocaleString('it-IT')+' pagine';
// Un PDF si riconosce dal nome, dal tipo o dalle prime lettere, che possono stare dopo qualche byte estraneo.
async function pdfIsFile(file){if(!file)return false;if(/\.pdf$/i.test(file.name||'')||file.type==='application/pdf')return true;if(OPENERS.has((file.name||'').split('.').pop().toLowerCase()))return false;try{return pdfFind(new Uint8Array(await file.slice(0,1024).arrayBuffer()),'%PDF-')>=0}catch(e){return false}}
async function pdfOpenFile(file,{quiet=false,keep=false}={}){const seq=++Pv.seq,name=pdfTame(file.name||'').trim()||'Documento.pdf',from=state.mode;Pv.opening?.abort();const stop=Pv.opening=new AbortController();
 // L'apertura si annuncia solo se è lunga: il motivo di un errore deve arrivare per ultimo.
 const late=setTimeout(()=>announce(`Apertura di ${name}`),700);try{status('Apertura di '+name);const bytes=new Uint8Array(await file.arrayBuffer());if(!bytes.length)throw pdfError('vuoto','Il file è vuoto');
  let doc;try{doc=await pdfOpen(bytes,{signal:stop.signal})}catch(e){if(e.code!=='password')throw e;clearTimeout(late);
   // Dalla bozza, fuori dall'app PDF: la password si chiede quando si passa a PDF.
   if(keep&&!isPdf()){Pv.later=file;status('Pronto');return}
   doc=await pdfUnlock(bytes,name,stop.signal);if(!doc){if(seq===Pv.seq)status('Pronto');if(keep)pdfForget(`${name} non è stato riaperto e non resta nella bozza`);return}}doc.labels=await pdfLabels(doc,stop.signal).catch(()=>null);if(seq!==Pv.seq){doc.close();return}
  // Se nel frattempo si è passati a un'altra app, si resta lì.
  const stay=!isPdf()&&(keep||state.mode!==from);pdfSet(doc,bytes,name.replace(/\.pdf$/i,'')||'Documento',stay);status('Aperto: '+name);if(stay&&!quiet)toast(`${name} è pronto nell’app PDF (Ctrl+Alt+P)`);return true}
 catch(e){if(seq!==Pv.seq||e.code==='interrotto')return;if(!e.code)console.error(e);clearTimeout(late);if(quiet){status('Pronto');return}const why=e.code==='compressione-sconosciuta'&&/Brotli/.test(e.message)?'usa la compressione Brotli, che questo browser non sa aprire. Si apre con Firefox o Safari':PDF_OPEN_SAY[e.code]||e.message;toast(`Impossibile aprire ${name}: ${why}`);status('Errore: '+why)}finally{clearTimeout(late)}}
// Le finestre del documento: si chiudono da sole quando il documento cambia o si chiude.
const pdfModal=(t,b,f,l,o={})=>{let fin=null;return modal(t,b,f,l,{...o,onOpen:(p,x)=>{fin=Pv.shut=x;o.onOpen?.(p,x)},onClose:()=>{if(Pv.shut===fin)Pv.shut=null;fin=null;o.onClose?.()}})};
// La password si chiede in una finestra e serve solo ad aprire: non si tiene da nessuna parte.
async function pdfUnlock(bytes,name,signal){let doc=null,gone=false;const v=await pdfModal('Documento protetto',`<p>${esc(name)} è protetto da una password. Scrivila per aprirlo.</p>`,[{id:'pw',label:'Password',type:'password'}],'Apri',{onOpen:(p,x)=>signal.addEventListener('abort',()=>{if(Pv.shut===x)x(null)},{once:true}),validate:async v=>{if(!v.pw)return {msg:'Scrivi la password.',field:'pw'};try{const d=await pdfOpen(bytes,{password:v.pw,signal});if(gone)d.close();else doc=d;return null}catch(e){if(/^password/.test(e.code))return {msg:'La password non è giusta. Riprova.',field:'pw'};if(e.code==='interrotto')return null;return {msg:PDF_SAY[e.code]||'Il documento non si apre.',field:'pw'}}}});gone=true;if(!v){doc?.close();doc=null}return v&&doc}
// Mette il documento al posto di quello di prima, anche se si stava ancora disegnando.
function pdfSet(doc,bytes,name,stay){Pv.shut?.(null);pdfHalt();Pv.caret=null;if(isPdf())closeFind(false);else{Pv.find?.stop.abort();Pv.find=null}pdfLeave();clearTimeout(Pv.rest);pdfGrabOff();pdfBlank();Pv.doc?.close();$('pdfPages').replaceChildren();
 Object.assign(Pv,{later:null,warnAt:-1,fnext:0,doc,bytes,name,page:0,ready:false,zoom:1,fit:'auto',turn:0,hold:null,notes:{},facts:[],wait:new Map(),chars:0,next:0,full:false,search:pdfSearcher(doc,{readOf:i=>Pv.doc===doc&&Pv.texts.get(i)?.read||null}),trail:[],tabs:''});pdfMarksLoad(doc);Pv.shown.clear();refreshToggles();pdfPersistSoon();Pv.texts.clear();pdfBuild();
 if(isPdf()){$('docTitle').value=name;updateTitle();pdfShow();if(!overlayOpen())pdfFocus();announce(pdfSummary()+(doc.repaired?'. '+PDF_SAY['file-riparato']:''));if(doc.repaired)toast(PDF_SAY['file-riparato'])}else if(!stay)setMode('pdf')}
const pdfSummary=()=>Pv.doc?`${Pv.name}, ${pdfPagesSay(Pv.doc.pages.length)}`:'apri un documento';
function pdfShow(){clearTimeout(Pv.rest);if(isPdf()&&Pv.later){const f=Pv.later;Pv.later=null;pdfOpenFile(f,{keep:true}).then(ok=>{if(ok)pdfRestoreView()})}pdfWarnShow();$('pdfStart').hidden=!!Pv.doc;$('pdfWork').hidden=!Pv.doc;$('pdfStats').textContent=Pv.doc?pdfPagesSay(Pv.doc.pages.length):'';pdfTitleBar();if(Pv.doc){const h=Pv.hold;pdfLayout(h);if(!h)pdfGoTo(0)}}
// Il nome si scrive solo se c'è un documento; il pulsante in alto dice che cosa fa in ogni app.
function pdfTitleBar(){const d=isPdf();$('docTitle').disabled=d&&!Pv.doc;$('saveTop').lastChild.textContent=d?'Scarica copia':'Salva file';$('saveTop').dataset.tip=d?'Scarica una copia del PDF (Ctrl+S)':isPage()?'Salva il progetto (Ctrl+S)':'Salva DOCX/XLSX (Ctrl+S)'}
function pdfLeave(){clearTimeout(Pv.timer);Pv.timer=0;Pv.job?.stop.abort();Pv.textStop?.abort();Pv.find?.stop.abort();clearTimeout(Pv.rest);Pv.rest=setTimeout(()=>{if(!isPdf())pdfBlank()},PDF_REST.ms)}
function pdfBlank(){for(const e of Pv.shown.values()){pdfDrop(e);pdfDrop(e.det);e.sorry?.remove()}Pv.shown.clear()}
function pdfFocus(){(Pv.doc?$('pdfScroll'):$('pdfOpenBtn')).focus({preventScroll:true})}

// Le pagine stanno una sotto l'altra, ognuna con le sue misure fin dall'apertura: --w e --h in punti, --pz i pixel per punto.
// La tela c'è solo per quelle in vista e una prima e una dopo. Al 100% un pollice è lungo 96 pixel.
const PDF_AREA=16e6,PDF_ROOM=8e7,PDF_STEPS=[.05,.07,.1,.15,.2,.25,.33,.5,.67,.75,.9,1,1.1,1.25,1.5,1.75,2,2.5,3,4,5,6,8];
const pdfPx=()=>Pv.zoom*4/3;
const pdfBoxOf=i=>Pv.boxes[i]||(Pv.bands&&i>=0&&i<Pv.boxes.length?(pdfBandFill(i/PDF_BAND|0),Pv.boxes[i]):undefined);
const pdfView=(i,k=pdfPx())=>pdfViewport(Pv.doc.pages[i],k,false,Pv.turn);
// I browser non fanno elementi alti più di tanto (da 18 a 33 milioni di pixel): con moltissime pagine lo zoom si ferma prima, così l'ultima resta raggiungibile.
function pdfMaxZoom(high){const el=document.createElement('div');el.style.cssText='position:absolute;visibility:hidden;width:1px;height:1e9px';$('pdfScroll').append(el);const max=el.offsetHeight||17e6;el.remove();return pdfClamp((max*.98-16*Pv.doc.pages.length)/(high*4/3),.05,8)}
// Oltre PDF_BANDS pagine i riquadri stanno in fasce di PDF_BAND con misura propria: il browser salta stile e misure delle fasce fuori vista.
const PDF_BAND=256,PDF_BANDS=1500;
function pdfBoxMake(i,v,n){const el=document.createElement('div');el.className='pdf-page';el.tabIndex=-1;el.setAttribute('role','group');el.setAttribute('aria-label',`Pagina ${i+1} di ${n}${pdfLabelSay(i,', numerata ')}`);el.style.cssText=`--w:${v.w};--h:${v.h}`;return el}
// Le fasce nascono vuote, con la loro misura: le pagine di una fascia si creano quando servono, le altre poco per volta nei momenti liberi.
function pdfBuild(){const all=document.createDocumentFragment(),n=Pv.doc.pages.length,big=n>=PDF_BANDS;let wide=0,high=0,bh=0,bw=0,bx=0,by=0;Pv.bands=big?[]:null;Pv.boxes=big?new Array(n):[];
 for(let i=0;i<n;i++){const v=pdfViewport(Pv.doc.pages[i],1,false);wide+=v.w;high+=v.h;if(!big){all.append(Pv.boxes[i]=pdfBoxMake(i,v,n));continue}bh+=v.h;bw+=v.w;bx=Math.max(bx,v.w);by=Math.max(by,v.h);if(i%PDF_BAND===PDF_BAND-1||i===n-1){const b=document.createElement('div');b.className='pdf-band';b.style.cssText=`--bh:${bh};--bw:${bw};--bx:${bx};--by:${by};--bn:${i%PDF_BAND+1}`;Pv.bands.push(b);all.append(b);bh=bw=bx=by=0}}
 Pv.vis=null;$('pdfPages').append(all);Pv.tall=Math.max(wide,high);Pv.max=0;$('pdfPageNo').value=1;$('pdfPageOf').textContent='di '+n.toLocaleString('it-IT');if(big)pdfBandIdle(Pv.doc)}
function pdfBandFill(k){const b=Pv.bands?.[k];if(!b||b.done)return;b.done=true;const n=Pv.doc.pages.length,f=document.createDocumentFragment();for(let i=k*PDF_BAND,e=Math.min(n,i+PDF_BAND);i<e;i++)f.append(Pv.boxes[i]=pdfBoxMake(i,pdfViewport(Pv.doc.pages[i],1,false),n));b.append(f)}
async function pdfBandIdle(doc){for(let k=0;Pv.doc===doc&&k<Pv.bands.length;k++){if(Pv.bands[k].done)continue;await new Promise(r=>typeof requestIdleCallback==='function'?requestIdleCallback(r,{timeout:200}):setTimeout(r,16));if(Pv.doc!==doc)return;pdfBandFill(k)}}
// Quale pagina sta all'altezza y del documento: l'ultima che comincia prima.
// Dove sta un riquadro nel documento: con le fasce si somma la posizione della fascia.
const pdfY=el=>Pv.bands?el.offsetTop+el.parentNode.offsetTop:el.offsetTop,pdfX=el=>Pv.bands?el.offsetLeft+el.parentNode.offsetLeft:el.offsetLeft;
function pdfPageAt(y){const l=Pv.boxes,B=Pv.bands;let a=0,b=l.length-1;if(B){let c=0,d=B.length-1;while(c<d){const m=(c+d+1)>>1;if(B[m].offsetTop<=y)c=m;else d=m-1}a=c*PDF_BAND;b=Math.min(b,a+PDF_BAND-1);y-=B[c].offsetTop;pdfBandFill(c)}while(a<b){const m=(a+b+1)>>1;if(l[m].offsetTop<=y)a=m;else b=m-1}return a}
function pdfVisible(){const s=$('pdfScroll'),y=s.scrollTop,end=y+s.clientHeight,l=Pv.boxes;let first=pdfPageAt(y),last=first;if(pdfY(l[first])+l[first].offsetHeight<=y&&first<l.length-1)last=++first;while(last<l.length-1&&pdfY(pdfBoxOf(last+1))<end)last++;return Pv.vis={first,last}}
// Le pagine in vista all'ultimo spostamento: chi lavora in sottofondo non rifà i conti ogni volta.
const pdfSeen=()=>Pv.vis||pdfVisible();
// Un punto della vista ricordato come punto del PDF: dopo un cambio di misura lo si rimette dov'era.
function pdfHold(x,y){const s=$('pdfScroll');x??=s.clientWidth/2;y??=s.clientHeight/2;const i=pdfPageAt(s.scrollTop+y),el=pdfBoxOf(i),v=pdfView(i),px=s.scrollLeft+x-pdfX(el),py=s.scrollTop+y-pdfY(el),cx=pdfClamp(px,0,v.w),cy=pdfClamp(py,0,v.h),q=pdfInverse(v.matrix);return {i,x,y,ex:px-cx,ey:py-cy,at:[q[0]*cx+q[2]*cy+q[4],q[1]*cx+q[3]*cy+q[5]]}}
function pdfPut({i,x,y,ex,ey,at}){const s=$('pdfScroll'),el=pdfBoxOf(i),m=pdfView(i).matrix;s.scrollTop=pdfY(el)+m[1]*at[0]+m[3]*at[1]+m[5]+ey-y;s.scrollLeft=pdfX(el)+m[0]*at[0]+m[2]*at[1]+m[4]+ex-x}
// Il punto al centro. Finché non si scorre resta quello di prima: così ingrandire e tornare indietro, o girare e rigirare, riporta esattamente dov'era.
const pdfMark=()=>$('pdfScroll').scrollLeft+' '+$('pdfScroll').scrollTop;
const pdfCentre=()=>Pv.hold&&Pv.mark===pdfMark()?Pv.hold:pdfHold();
function pdfFitZoom(fit=Pv.fit){const s=$('pdfScroll'),v=pdfView(Pv.page,4/3),w=(s.clientWidth-24)/v.w,h=(s.clientHeight-24)/v.h;return pdfClamp(fit==='page'?Math.min(w,h):fit==='width'?w:Math.min(1,w),.002,8)}
// Rifà le misure e rimette in vista il punto hold (di norma quello al centro).
function pdfLayout(hold){const s=$('pdfScroll'),P=$('pdfPages');if(!isPdf()||!Pv.doc||!s.clientHeight)return;pdfGrabOff();const mid=hold&&hold===Pv.hold;if(mid)hold={...hold,x:s.clientWidth/2,y:s.clientHeight/2};
 Pv.max||=pdfMaxZoom(Pv.tall);Pv.zoom=Math.min(Pv.fit?pdfFitZoom():Pv.zoom,Pv.max);const k=pdfPx();P.style.setProperty('--pz',k);P.classList.toggle('turned',Pv.turn%180!==0);
 for(const e of Pv.shown.values())for(const t of [e,e.det])if(t?.c)pdfSize(t,k);
 // La pagina intera si mette in mezzo alla vista.
 if(Pv.fit==='page'&&Pv.ready){const el=pdfBoxOf(Pv.page);s.scrollTop=pdfY(el)-(s.clientHeight-el.offsetHeight)/2;Pv.hold=null}
 else if(hold){pdfPut(hold);if(mid){Pv.hold=hold;Pv.mark=pdfMark()}}$('pdfZoomInfo').innerHTML=`<span class="sr-only">Zoom </span>${Math.round(Pv.zoom*100)}%`;pdfSync();pdfSoon(Pv.ready?120:0,true)}
const pdfSize=(t,k)=>{const r=k/t.k;Object.assign(t.c.style,{width:t.c.width*r+'px',height:t.c.height*r+'px',left:(t.x||0)*r+'px',top:(t.y||0)*r+'px'})};
// La pagina corrente è quella che si vede di più; a parità resta quella di prima.
const pdfSyncFresh=()=>{const s=$('pdfScroll');if(Pv.at!==s.scrollTop+' '+s.scrollLeft)pdfSync()};
function pdfSync(){const s=$('pdfScroll'),{first,last}=pdfVisible(),y=s.scrollTop,H=s.clientHeight;Pv.at=y+' '+s.scrollLeft;const part=i=>{const el=pdfBoxOf(i);if(!el)return 0;const a=pdfY(el),h=el.offsetHeight;return Math.max(0,Math.min(a+h,y+H)-Math.max(a,y))/Math.max(1,Math.min(h,H))};
 let best=Pv.page,most=part(best)+.01;for(let i=first;i<=last;i++){const p=part(i);if(p>most){most=p;best=i}}Pv.page=best;pdfWarnShow();pdfPersistSoon();if(Pv.full&&Pv.offAt!==best){Pv.offAt=best;pdfOffNear()}for(let i=first-1;i<=last+1;i++){const t=Pv.texts.get(i);if(t){t.used=++Pv.tick;pdfTextPlace(i)}}Pv.hold=pdfCentre();Pv.mark=pdfMark();if(document.activeElement!==$('pdfPageNo'))$('pdfPageNo').value=best+1;$('pdfPageOf').textContent=`di ${Pv.doc.pages.length}${pdfLabelSay(best,' · ')}`;pdfLinkTabs();if(PDF_THUMBS.sel!==best){PDF_THUMBS.sel=best;if(!PDF_THUMBS.el.contains(document.activeElement))PDF_THUMBS.at=best;pdfListShow(PDF_THUMBS)}}

// Che cosa resta da disegnare, dal più urgente: pagine in vista, loro riquadri nitidi, pagina dopo, pagina prima. Intanto si liberano le tele che non servono più.
function pdfPlan(){const s=$('pdfScroll'),dpr=devicePixelRatio||1,k=pdfPx()*dpr,{first,last}=pdfSeen(),seen=[],close=[],fine=[],near=[],keep=new Set(),n=Pv.doc.pages.length;let room=PDF_ROOM;
 for(let i=first;i<=last;i++)seen.push(i);seen.sort((a,b)=>Math.abs(a-Pv.page)-Math.abs(b-Pv.page));if(last+1<n)seen.push(last+1);if(first)seen.push(first-1);
 for(const i of seen){const v=pdfView(i,k),big=v.w*v.h>PDF_AREA||v.w>16384||v.h>16384,r=big?Math.min(1,Math.sqrt(4e6/(v.w*v.h)),4096/v.w,4096/v.h):1,w=Math.ceil(v.w*r)||1,h=Math.ceil(v.h*r)||1,e=Pv.shown.get(i),inside=i>=first&&i<=last;if(w*h>room)break;room-=w*h;keep.add(i);
  if(e?.k!==k*r)(inside?close:near).push({i,k:k*r,w,h,inside});
  if(!big||!inside||e?.bad){if(e?.det){pdfDrop(e.det);e.det=null}continue}
  // Pagina troppo grande per una tela sola: sotto c'è l'immagine ridotta, sopra un riquadro nitido di ciò che si vede, un po' abbondante.
  const el=pdfBoxOf(i),x0=Math.max(0,(s.scrollLeft-pdfX(el))*dpr),y0=Math.max(0,(s.scrollTop-pdfY(el))*dpr),x1=Math.min(v.w,(s.scrollLeft+s.clientWidth-pdfX(el))*dpr),y1=Math.min(v.h,(s.scrollTop+s.clientHeight-pdfY(el))*dpr);if(x1<=x0||y1<=y0)continue;
  const over=(x1-x0)*(y1-y0),q=Math.min(1,Math.sqrt(15e6/over),16e3/(x1-x0),16e3/(y1-y0)),m=over<7e6?.25:0,mx=(x1-x0)*m,my=(y1-y0)*m,x=Math.floor(Math.max(0,x0-mx)*q),y=Math.floor(Math.max(0,y0-my)*q),W=Math.max(1,Math.ceil(Math.min(v.w,x1+mx)*q)-x),H=Math.max(1,Math.ceil(Math.min(v.h,y1+my)*q)-y),d=e?.det;
  if(!(d&&d.k===k*q&&d.x<=x0*q+1&&d.y<=y0*q+1&&d.x+d.w>=x1*q-1&&d.y+d.h>=y1*q-1))fine.push({i,k:k*q,w:W,h:H,x,y,area:[x,y,W,H],inside})}
 for(const [i,e] of Pv.shown)if(!keep.has(i)){pdfDrop(e);pdfDrop(e.det);e.sorry?.remove();Pv.shown.delete(i)}
 return [...close,...fine,...near]}
// Una tela tolta si azzera: alcuni browser tardano a liberarne la memoria.
const pdfDrop=t=>{if(t?.c){t.c.remove();t.c.width=t.c.height=0;t.c=null}};
// Ridisegna fra ms millisecondi; mentre si scorre di continuo, comunque ogni quarto di secondo. still: aspetta che ci si fermi, come durante lo zoom.
function pdfSoon(ms=60,still){const now=performance.now();if(still)Pv.since=now;Pv.since||=now;if(now-Pv.since>250)ms=0;clearTimeout(Pv.timer);Pv.timer=setTimeout(()=>{Pv.timer=0;Pv.since=0;if(!isPdf()||!Pv.doc)return;const j=Pv.job;if(j){const l=pdfPlan(),me=l.find(t=>t.i===j.i&&t.k===j.k&&!t.area===!j.area);if(!me||me.area&&me.area.join()!==j.area.join()||l[0].inside&&!me.inside)j.stop.abort()}pdfPump()},ms)}
// Se intanto si è scorso e l'evento non è ancora arrivato, prima si aggiorna la pagina corrente: il piano parte da lì.
// Con un ridisegno già in arrivo (si sta scorrendo, o si aspetta che ci si fermi) non si comincia un'altra pagina: ci pensa lui.
async function pdfPump(){if(Pv.pumping)return;Pv.pumping=true;try{for(let t;isPdf()&&Pv.doc&&!Pv.timer&&(pdfSyncFresh(),t=pdfPlan()[0]);){
  // Chi legge il testo in sottofondo lascia il posto, se nessuno aspetta proprio quella pagina.
  if(t.inside&&Pv.reading&&[...Pv.wait.values()].every(p=>!p.asked))Pv.textStop.abort();await pdfPaint(t)}}finally{Pv.pumping=false}if(isPdf()&&Pv.doc){pdfThumbPump();pdfTextPump()}}
async function pdfPaint(t){const {doc}=Pv,{i,k,w,h,area}=t,c=t.c=pdfCanvas(w,h,k),el=pdfBoxOf(i),old=Pv.shown.get(i);t.stop=new AbortController();Pv.job=t;c.setAttribute('aria-hidden','true');pdfSize(t,pdfPx());
 // La prima volta la pagina si vede mentre si disegna; poi resta l'immagine di prima finché non è pronta la nuova.
 if(area){c.className='det'}else if(!old?.c)el.prepend(c);
 try{const r=await pdfRender(doc,i,c.getContext('2d'),{scale:k,area:area||null,turn:Pv.turn,signal:t.stop.signal,first:true,guest:()=>t.inside&&!Pv.texts.has(i)&&!Pv.wait.has(i)&&pdfTextGet(i,t.stop.signal,true)});if(Pv.doc!==doc)return;pdfSize(t,pdfPx());Pv.notes[i]=r.warnings;if(i===Pv.page)pdfWarnShow();
  if(area){const e=Pv.shown.get(i);if(!e)return pdfDrop(t);pdfDrop(e.det);e.det=t;e.c.after(c)}else{if(old?.c)old.c.replaceWith(c);old?.sorry?.remove();pdfDrop(old);Pv.shown.set(i,{...t,det:old?.det})}}
 catch(e){pdfDrop(t);if(e.code==='interrotto'||e.code==='chiuso'||Pv.doc!==doc)return;if(!e.code)console.error(e);
  // Una pagina che non si disegna lo dice al suo posto, e non si riprova a ogni movimento.
  const sorry=document.createElement('p');sorry.className='pdf-sorry';sorry.textContent=`La pagina ${i+1} non si può disegnare.`;old?.sorry?.remove();pdfDrop(old);pdfDrop(old?.det);el.prepend(sorry);Pv.shown.set(i,{k,bad:true,sorry});Pv.notes[i]=[pdfNote('pagina-illeggibile',e.message,i)]}
 finally{if(Pv.job===t)Pv.job=null;if(Pv.doc===doc&&Pv.shown.has(Pv.page))Pv.ready=true}}

// Spostamenti. at è un punto della pagina in coordinate del PDF: senza, si va al suo inizio.
const pdfLabelSay=(i,pre)=>{const l=Pv.doc.labels?.[i];return l&&l!==String(i+1)?pre+l:''};
function pdfGoTo(i,at){if(!Pv.doc)return;const s=$('pdfScroll');i=pdfClamp(Math.trunc(i)||0,0,Pv.doc.pages.length-1);
 // Se la pagina è adattata alla vista, una di altra misura si adatta di nuovo.
 if(Pv.fit){Pv.page=i;if(Math.abs(Math.min(pdfFitZoom(),Pv.max)/Pv.zoom-1)>.001)pdfLayout(null)}const el=pdfBoxOf(i),v=pdfView(i),m=v.matrix;let y=-8,x=v.w>s.clientWidth?-8:(v.w-s.clientWidth)/2;
 if(at){const q=pdfInverse(m);at=[at[0]??q[4],at[1]??q[5]];y=m[1]*at[0]+m[3]*at[1]+m[5]-8;const X=m[0]*at[0]+m[2]*at[1]+m[4];if(v.w>s.clientWidth)x=X-8}
 s.scrollTop=pdfY(el)+y;s.scrollLeft=pdfX(el)+x;s.scrollIntoView({block:'nearest'});Pv.page=i;pdfSync();pdfSoon(0)}
// Dopo uno spostamento il focus va sulla pagina: così lo screen reader la dice e da lì continua a leggere. Se il focus è altrove, per esempio su un pulsante, resta dov'è e la pagina si annuncia.
function pdfPageSay(more){const el=pdfBoxOf(Pv.page),a=document.activeElement;if(a!==el&&(a===document.body||$('pdfScroll').contains(a)))el.focus({preventScroll:true});else announce(el.getAttribute('aria-label')+(more||''))}
function pdfStep(d){const was=Pv.page,n=Pv.doc.pages.length;pdfGoTo(was+d);pdfPageSay(was+d<0?', la prima':was+d>=n?', l’ultima':'')}
function pdfZoom(z,hold){if(!Pv.doc)return;hold||=Pv.hold=pdfCentre();Pv.fit=typeof z==='string'?z:null;if(!Pv.fit)Pv.zoom=pdfClamp(z,Math.min(.25,pdfFitZoom('page')),8);pdfLayout(hold)}
function pdfZoomBy(d){const l=d>0?PDF_STEPS:[...PDF_STEPS].reverse(),z=l.find(v=>d>0?v>Pv.zoom*1.001:v<Pv.zoom*.999);pdfZoom(z||(d>0?8:0));pdfZoomSay()}
const pdfZoomSay=()=>announce(`Zoom ${Math.round(Pv.zoom*100)}%`);
function pdfRotate(d){if(!Pv.doc)return;const h=Pv.hold=pdfCentre();Pv.turn=(Pv.turn+d+360)%360;pdfBlank();Pv.job?.stop.abort();pdfLayout(h);announce(Pv.turn?`Vista ruotata di ${Pv.turn} gradi`:'Vista non ruotata')}
// PagGiù e PagSu: pagina dopo o prima se la pagina sta tutta nella vista, altrimenti uno schermo alla volta.
function pdfScreen(d){const s=$('pdfScroll'),was=Pv.page;if(pdfBoxOf(was).offsetHeight<=s.clientHeight){pdfStep(d);return}const y=s.scrollTop;s.scrollTop+=d*s.clientHeight*.9;if(s.scrollTop===y){pdfPageSay(d>0?', fine del documento':', inizio del documento');return}pdfSync();pdfSoon(0);if(Pv.page!==was)pdfPageSay()}
$('pdfScroll').addEventListener('scroll',()=>{if(isPdf()&&Pv.doc&&$('pdfScroll').clientHeight){pdfSync();pdfSoon()}},{passive:true});
$('pdfScroll').addEventListener('wheel',e=>{if(!e.ctrlKey||!Pv.doc)return;e.preventDefault();const b=$('pdfScroll').getBoundingClientRect();pdfGrab((Pv.grab?.z||Pv.zoom)*Math.exp(-pdfClamp(e.deltaY*(e.deltaMode?16:1),-80,80)*.006),e.clientX-b.left,e.clientY-b.top)},{passive:false});
// Lo zoom di un gesto, fermo sul punto x y della vista. Con moltissime pagine rifare le misure a ogni scatto è lento: si ingrandisce l'immagine e si rimisura quando ci si ferma.
function pdfGrab(z,x,y,hold){if(Pv.boxes.length<1500){pdfZoom(z,hold?{...hold,x,y}:pdfHold(x,y));return}const s=$('pdfScroll'),P=$('pdfPages');let g=Pv.grab;if(!g){g=Pv.grab={hold:hold||pdfHold(x,y),from:Pv.zoom,x,y};P.style.transformOrigin=`${s.scrollLeft+x-P.offsetLeft}px ${s.scrollTop+y-P.offsetTop}px`}
 g.z=pdfClamp(z,.05,Pv.max||8);P.style.transform=`translate(${x-g.x}px,${y-g.y}px) scale(${g.z/g.from})`;clearTimeout(g.timer);g.timer=setTimeout(()=>{pdfGrabOff();pdfZoom(g.z,{...g.hold,x,y})},140)}
function pdfGrabOff(){if(Pv.grab){clearTimeout(Pv.grab.timer);Pv.grab=null;$('pdfPages').style.transform=''}}
// Ctrl (Cmd sul Mac) con + − 0 sulle pagine ingrandisce il documento, come nei lettori di PDF; altrove resta lo zoom del browser.
$('pdfScroll').addEventListener('keydown',e=>{if(!Pv.doc||e.altKey||e.shiftKey&&e.key!=='+'||!(MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey))return;const c={'+':'zoomUp','=':'zoomUp','-':'zoomDown',0:'zoomReset'}[e.key];if(c){e.preventDefault();e.stopPropagation();runCommand(c)}});
$('pdfScroll').addEventListener('keydown',e=>{if(!Pv.doc||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea'))return;const s=$('pdfScroll'),wide=s.scrollWidth>s.clientWidth+1,run={PageDown:()=>pdfScreen(1),PageUp:()=>pdfScreen(-1),Home:()=>runCommand('pdFirst'),End:()=>runCommand('pdLast'),'+':()=>runCommand('zoomUp'),'-':()=>runCommand('zoomDown'),0:()=>runCommand('pdFitPage'),...(wide?{}:{ArrowRight:()=>pdfStep(1),ArrowLeft:()=>pdfStep(-1)})}[e.key];if(run&&!e.shiftKey||run&&e.key==='+'){e.preventDefault();run()}});
new ResizeObserver(()=>pdfLayout(Pv.hold)).observe($('pdfScroll'));
// La densità dello schermo cambia anche senza che cambino le misure: una finestra spostata su un altro schermo.
addEventListener('resize',()=>{if(isPdf()&&Pv.doc)pdfSoon()});
// Numero di pagina scritto a mano: Invio ci va, Esc rinuncia.
const pdfNo=$('pdfPageNo');
function pdfAsk(){pdfNo.focus();pdfNo.select()}
pdfNo.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();pdfNo.value=Pv.page+1;pdfFocus();return}if(e.key!=='Enter')return;e.preventDefault();const v=pdfNo.value.trim(),n=/^\d+$/.test(v)?+v:/^\d{1,3}(\.\d{3})+$/.test(v)?+v.replaceAll('.',''):v?(Pv.doc.labels||[]).findIndex(l=>l.toLowerCase()===v.toLowerCase())+1:0,max=Pv.doc.pages.length;if(n<1||n>max){const lab=(Pv.doc.labels||[]).find((l,i)=>l!==String(i+1)),say=`Scrivi un numero da 1 a ${max.toLocaleString('it-IT')}${lab?`, oppure il numero stampato sulla pagina, per esempio ${lab}`:''}`;toast(say);$('pdfPageErr').textContent=say;pdfNo.setAttribute('aria-invalid','true');pdfNo.setAttribute('aria-describedby','pdfPageErr pdfPageOf');pdfNo.select();return}pdfNo.value=n;pdfNo.value=Pv.page+1;pdfFocus();pdfTrail();pdfGoTo(n-1);pdfPageSay()});
const pdfNoGood=()=>{pdfNo.removeAttribute('aria-invalid');pdfNo.setAttribute('aria-describedby','pdfPageOf');$('pdfPageErr').textContent=''};
pdfNo.addEventListener('input',pdfNoGood);
pdfNo.addEventListener('blur',()=>{pdfNoGood();if(!Pv.doc)return;if(pdfNo.value.trim()!==String(Pv.page+1)&&!Pv.going)announce(`Numero non confermato: resti a pagina ${Pv.page+1}`);pdfNo.value=Pv.page+1});

// Testo sopra le pagine: elementi veri, nell'ordine di lettura, trasparenti e posati sulle lettere disegnate. Servono a chi seleziona, a chi cerca e allo screen reader.
// Lo strato è in punti del PDF: lo zoom e la rotazione cambiano solo la sua matrice. Ogni pezzetto (bit) è uno <span> di poche parole, stirato alla larghezza vera.
// Si legge prima ciò che si vede, poi il resto del documento, fino a un limite: oltre, le pagine vicine e di confine hanno un pulsante per caricarla.
// Nel DOM resta poco testo (con l'accessibilità attiva ogni nodo costa a ogni cambio di misura); i fatti di una pagina (titoli, conti, avvisi)
// si raccolgono senza DOM fino a PDF_FACTS pagine, e il testo va alla ricerca.
const PDF_KEEP=60,PDF_CHARS=4e5,PDF_FACTS=200;
async function pdfTextPump(){if(Pv.reading)return;Pv.reading=true;const {doc}=Pv;Pv.textStop=new AbortController();try{let shown=performance.now();const sig=Pv.textStop.signal;for(;Pv.doc===doc&&isPdf();){let i=pdfTextNext();if(i!==undefined)await pdfTextGet(i,sig);else{i=pdfFactsNext();if(i===undefined)break;await pdfFactsGet(i,sig)}if(performance.now()-shown>300||!Pv.marks.length&&Pv.facts[i]?.heads.length){shown=performance.now();pdfMarksHeads()}await pdfYield()}if(Pv.doc===doc&&isPdf()&&pdfTextNext()===undefined&&pdfFactsNext()===undefined)Pv.headsDone=doc;pdfMarksHeads();pdfLinkTabs()}
 catch(e){if(!pdfStopped(e))throw e}finally{Pv.reading=false;if(Pv.doc&&Pv.doc!==doc)pdfTextPump()}}
const pdfStopped=e=>e.code==='interrotto'||e.code==='chiuso';
function pdfTextNext(){const {first,last}=pdfSeen(),n=Pv.doc.pages.length;for(let i=first;i<=last;i++)if(!Pv.texts.has(i))return i;for(const i of [last+1,first-1])if(i>=0&&i<n&&!Pv.texts.has(i))return i;
 if(Pv.full)return;while(Pv.next<n&&Pv.texts.has(Pv.next))Pv.next++;if(Pv.next<n)return Pv.next}
function pdfFactsNext(){const n=Math.min(Pv.doc.pages.length,PDF_FACTS);Pv.fnext??=0;while(Pv.fnext<n&&Pv.facts[Pv.fnext])Pv.fnext++;if(Pv.fnext<n)return Pv.fnext}
// I fatti di una pagina senza farne lo strato: i titoli vengono dai blocchi, nello stesso ordine dello strato.
async function pdfFactsGet(i,signal){if(Pv.facts[i])return Pv.facts[i];const {doc}=Pv;if(Pv.wait.has(i)||Pv.texts.has(i)){await pdfTextGet(i,signal);return Pv.facts[i]}let read;try{read=await pdfRead(doc,i,{signal})}catch(e){if(pdfStopped(e))throw e;read={order:'dedotto',lang:'',blocks:[],unreadable:true,warnings:[]}}if(Pv.doc!==doc)throw pdfError('chiuso','Documento chiuso');
 if(!Pv.facts[i]){Pv.facts[i]=pdfFactsOf(read,read.blocks.filter(b=>/^h\d+$/.test(b.kind)).map(b=>{const r=pdfJoin(b.runs),same=r.find(x=>x.lang)?.lang;return {t:r.map(x=>x.text).join('').trim(),l:+b.kind.slice(1),lang:same&&r.every(x=>x.lang===same||!x.lang&&!x.text.trim())?same:read.lang}}));Pv.search?.keep?.(i,read);if(i===Pv.page)pdfWarnShow()}return Pv.facts[i]}
const pdfFactsOf=(read,heads)=>({order:read.order,scan:read.scan,unreadable:read.unreadable,warnings:read.warnings,lang:read.lang,count:pdfCount(read),heads});
// Legge una pagina e mette il suo testo al suo posto. Chi la chiede mentre è già in lettura aspetta la stessa.
async function pdfTextGet(i,signal,within){const t=Pv.texts.get(i);if(t)return t;const {doc,wait}=Pv;if(!doc.pages[i])throw pdfError('pagina-mancante','Questa pagina non esiste');let p=wait.get(i);if(!p){p=pdfTextLoad(doc,i,signal,within).finally(()=>wait.delete(i));wait.set(i,p)}if(!signal)p.asked=true;return p}
async function pdfTextLoad(doc,i,signal,within){let read;try{read=await pdfRead(doc,i,{signal,within})}catch(e){if(pdfStopped(e))throw e;if(!e.code)console.error(e);read={order:'dedotto',lang:'',blocks:[],unreadable:true,warnings:[]}}
 if(Pv.doc!==doc)throw pdfError('chiuso','Documento chiuso');const t=pdfTextMake(read),el=pdfBoxOf(i),{first,last}=pdfSeen();t.chars=read.blocks.reduce((s,b)=>s+b.text.length,25*t.bits.length);Pv.texts.set(i,t);Pv.chars+=t.chars;el.querySelector('.pdf-load')?.remove();el.append(t.el);pdfFindPaint(i);if(i>=first-1&&i<=last+1)pdfTextPlace(i);
 Pv.facts[i]=pdfFactsOf(read,t.heads.map(h=>({t:h.textContent.trim(),l:h.level,lang:h.lang||read.lang})));
 if(i===Pv.page)pdfWarnShow();
 if(Pv.texts.size>=PDF_KEEP||Pv.chars>=PDF_CHARS)pdfTextFull(i);return t}
// Quante cose di ogni genere ci sono in una pagina. Senza tag le immagini si contano da quelle disegnate.
function pdfCount(read){const o={};for(const b of read.blocks){const k=b.kind[0]==='h'?'h':b.kind==='figure'&&!b.alt?'blank':b.kind;o[k]=(o[k]||0)+1}if(read.order!=='tag'&&read.shots&&!read.scan)o.blank=read.shots;return o}
// Al limite: le pagine senza testo prendono il pulsante e le più lontane si liberano, ma non quella in cui si sta leggendo o scegliendo.
function pdfTextFull(now){if(!Pv.full){Pv.full=true;pdfOffNear()}const {first,last}=pdfSeen(),sel=getSelection();
 const far=[...Pv.texts.keys()].sort((a,b)=>(Pv.texts.get(a).used||0)-(Pv.texts.get(b).used||0)||Math.abs(b-Pv.page)-Math.abs(a-Pv.page));for(const i of far){if(Pv.texts.size<=PDF_KEEP&&Pv.chars<=PDF_CHARS)break;const t=Pv.texts.get(i),el=pdfBoxOf(i);if(i===now||i>=first-1&&i<=last+1||el.contains(document.activeElement)||sel.rangeCount&&sel.getRangeAt(0).intersectsNode(el))continue;Pv.texts.delete(i);Pv.chars-=t.chars;pdfFindForget(t);t.el.remove();}pdfOffNear()}
// Il pulsante «Carica il testo» c'è solo nelle pagine vicine alla vista: con migliaia di pagine sarebbero migliaia di nodi per l'accessibilità.
const PDF_OFF_NEAR=25;
// C'è anche al confine di ogni tratto senza testo, dove arriva chi legge di seguito con il lettore di schermo.
function pdfOffNear(){if(!Pv.full||!Pv.doc)return;const p=Pv.page,n=Pv.doc.pages.length,T=Pv.texts,edge=i=>!T.has(i)&&(T.has(i-1)||T.has(i+1)||i===0||i===n-1),want=i=>Math.abs(i-p)<=PDF_OFF_NEAR||edge(i);
 for(const b of [...$('pdfPages').querySelectorAll('.pdf-load')]){const i=Pv.boxes.indexOf(b.parentNode);if(i<0||!want(i))b.remove()}for(let i=0;i<n;i++)if(!T.has(i)&&want(i)&&!pdfBoxOf(i).querySelector('.pdf-load'))pdfTextOff(i)}
function pdfTextOff(i){const b=document.createElement('button');b.type='button';b.className='pdf-load';b.tabIndex=-1;b.textContent=`Carica il testo della pagina ${i+1}`;pdfBoxOf(i).append(b)}
// Il pulsante carica la sua pagina e poi, senza fermare chi legge, le 49 dopo.
async function pdfTextMore(b){const i=Pv.boxes.indexOf(b.parentNode),had=document.activeElement===b,{doc}=Pv,n=Math.min(doc.pages.length,i+50);try{for(let k=i;k<n;k++){const t=await pdfTextGet(k);if(Pv.doc!==doc)return;t.used=++Pv.tick;if(k===i){pdfTextPlace(i);if(had)pdfBoxOf(i).focus({preventScroll:true})}else await pdfYield()}if(n>i+1)announce(`Testo caricato fino alla pagina ${n}`)}catch(e){if(!pdfStopped(e))throw e}}
$('pdfPages').addEventListener('click',e=>{const b=e.target.closest('.pdf-load');if(b)pdfTextMore(b)});
// Oltre questo numero di pezzetti una pagina tiene il testo senza posizioni: si legge e si cerca, ma non si sceglie col mouse. Nessuna pagina vera ci arriva.
const PDF_BITS=8000;
// Un PDF può scrivere una riga a pezzi, anche una lettera alla volta: i pezzi attaccati sulla stessa riga diventano uno solo, così lo screen reader trova parole intere.
function pdfJoin(runs){const out=[];for(let r of runs){if(r.text[0]==='\n'&&r.text.length>1){out.push({text:'\n'});r={...r,text:r.text.slice(1)}}const p=out.at(-1),{t,text}=r,n=text.trimEnd().length,exact=t?.steps&&t.text.slice(r.from,r.to).trimEnd()===text.trimEnd();
  if(p?.exact&&!p.t.vertical&&p.link===r.link&&p.key===r.key&&p.lang===r.lang&&!r.mute){if(!t&&!text.trim()&&text!=='\n'){pdfGrow(p);for(const c of text){p.text+=c;p.t.steps.push(p.t.end,p.t.end)}continue}
   if(exact&&n){const A=p.t.matrix,B=t.matrix,h=Math.hypot(A[2],A[3])||1,l=Math.hypot(A[0],A[1])||1,u=[A[0]/l,A[1]/l],dx=B[4]-A[4],dy=B[5]-A[5],off=dx*u[0]+dy*u[1];
    if([0,1,2,3].every(i=>Math.abs(A[i]-B[i])<.02*h)&&Math.abs(dx*u[1]-dy*u[0])<.05*h){pdfGrow(p);const s=t.steps,a=s[2*r.from]+off,b=s[2*(r.from+n)-1]+off,gap=Math.max(Math.min(a,b)-p.t.end,p.t.end-Math.max(a,b));if(gap<2*h){for(let i=2*r.from;i<2*(r.from+n);i++)p.t.steps.push(s[i]+off);p.t.end=b;for(let i=n;i<text.length;i++)p.t.steps.push(b,b);p.text+=text;continue}}}}
  out.push({...r,exact})}return out}
// Prima di allungarsi un pezzo prende una copia sua delle posizioni: quelle del motore servono anche ad altri.
function pdfGrow(p){if(p.own)return;const {matrix,width,vertical,steps}=p.t,n=p.text.trimEnd().length,s=Array.from(steps.slice(2*p.from,2*(p.from+n))),end=s.at(-1);for(let i=n;i<p.text.length;i++)s.push(end,end);p.t={matrix,width,vertical,steps:s,end};p.from=0;p.own=true}
function pdfTextMake(read){const el=document.createElement('div'),bits=[],make=(tag,role)=>{const e=document.createElement(tag);if(role)e.setAttribute('role',role);return e};el.className='pdf-text';el.lang=read.lang||'';let left=PDF_BITS;const heads=[],leaves=[],links=new Map(),lists=[];let link=null,abbr=null;
 // Le parole dell'app dentro la pagina si leggono in italiano, qualunque sia la lingua del documento.
 const our=(tag,text)=>{const e=make(tag);e.lang='it';e.textContent=text;return e};
 const fill=(e,b)=>{const runs=pdfJoin(b.runs),same=runs.find(r=>r.lang)?.lang,whole=same&&runs.every(r=>r.lang===same||!r.lang&&!r.text.trim());if(whole)e.lang=same;for(let i=0;i<runs.length;i++){if(left<=0){e.append(runs.slice(i).map(r=>r.text).join(''));break}const r=runs[i],p=runs[i-1];let to=e;
   if(r.link){if(p?.link!==r.link){e.append(link=pdfLinkMake(r.link,links));abbr=null}to=link}const on=r.key&&p?.key===r.key&&p.link===r.link;if(r.title){if(!on){abbr=make('abbr');abbr.title=r.title;to.append(abbr)}to=abbr}
   if(r.mute||r.lang&&!whole){const s=make('span');if(r.mute)s.className='mute';if(r.lang)s.lang=r.lang;to.append(s);to=s}
   const {t,text,exact}=r;if(!t){to.append(text);continue}
   // Con le posizioni di ogni lettera la riga si divide in pezzetti di poche parole, così le lettere trasparenti restano vicine a quelle vere.
   const parts=exact?text.match(/[^]{1,16}\S*\s*|[^]+/g)||[]:text?[text]:[];let at=r.from;for(let q=0;q<parts.length;q++){const s=parts[q];if(left--<=0){to.append(parts.slice(q).join(''));break}const span=make('span');span.className='b';span.append(s);to.append(span);bits.push({span,node:span.firstChild,t,from:exact?at:-1,n:s.trimEnd().length||s.length});at+=s.length}}
  return e},
 // Ciò che si sente ma non si vede sta comunque nel suo riquadro della pagina: lì lo cercano le dita e il puntatore dello screen reader.
 put=(e,b)=>{e.className='say';if(b){e.classList.add('at');pdfBoxAt(e,b)}return e};
 for(let i=0;i<read.blocks.length;i++){const b=read.blocks[i];if(left--<=0){el.append(put(Object.assign(make('p'),{textContent:read.blocks.slice(i).map(b=>b.text||b.alt||'').join('\n')})));break}if(b.kind!=='li')lists.length=0;let e;
  if(b.kind==='table'){e=make('table','table');const busy=[];for(const r of b.rows){const tr=make('tr','row');let at=0;for(const c of r){while(busy[at]>0)busy[at++]--;const td=fill(make('td',c.head?c.side==='row'?'rowheader':'columnheader':'cell'),c);td.col=at;for(const [k,a,v] of [['colSpan','aria-colspan',c.cols],['rowSpan','aria-rowspan',c.span]])if(v){td[k]=v;td.setAttribute(a,v)}for(let k=c.cols||1;k--;)busy[at++]=(c.span||1)-1;leaves.push(td);tr.append(td);left--}for(;at<busy.length;at++)if(busy[at]>0)busy[at]--;e.append(tr)}}
  else if(b.kind==='figure'){e=put(make('div','img'),b.box);e.setAttribute('aria-label',b.alt||'Immagine senza descrizione');const l=b.alt?b.lang:'it';if(l)e.lang=l}
  else if(b.kind==='field'||b.kind==='note'){e=put(make('p'),b.box);const say=our('span',(b.kind==='field'?(b.what?b.what+' ':'')+b.alt:'Nota'+(b.alt?' di '+b.alt:''))+': '),v=b.mute?our('span',b.text):make('span');say.className='mute';if(!b.mute)v.append(b.text);e.append(say,v);if(b.kind==='note'||b.mute)e.classList.add('mute');el.append(e);leaves.push(v);continue}
  else if(b.kind==='li'){const n=b.level||1;while(lists.length&&lists.at(-1).n>n)lists.pop();let l=lists.at(-1);if(!l||l.n<n){const ul=make('ul','list');(l?.ul.lastChild||el).append(ul);lists.push(l={n,ul})}const li=fill(make('li','listitem'),b);leaves.push(li);l.ul.append(li);continue}
  else{const n=b.kind[0]==='h'?+b.kind.slice(1):0;e=fill(n>6?make('div','heading'):make(b.kind==='code'?'pre':b.kind),b);if(n){if(n>6)e.setAttribute('aria-level',n);e.level=n;e.tabIndex=-1;heads.push(e)}}if(b.kind!=='table')leaves.push(e);el.append(e)}
 // Testatine, numeri di pagina e altre scritte di contorno: col mouse si scelgono, lo screen reader non le legge.
 if(read.deco?.length){const d=make('div');d.className='pdf-deco';d.setAttribute('aria-hidden','true');for(const b of read.deco)if(left>0)d.append(fill(make('p'),b));el.append(d)}
 const why=read.scan?'La pagina è un’immagine: non c’è testo da leggere.':read.unreadable?read.blocks.length?'Una parte del testo di questa pagina non si può leggere.':'Il testo di questa pagina non si può leggere.':read.blocks.length?'':'La pagina non contiene testo.';if(why){const e=our('p',why);e.className='say why';el.append(e)}
 // Di ogni link l'area su cui fare clic; se non copre testo, l'area è il link stesso.
 for(const l of read.links||[]){const has=links.has(l),a=has?make('span'):pdfLinkMake(l,links);a.classList.add(has?'pdf-hit':'pdf-box');if(has)a.setAttribute('aria-hidden','true');pdfBoxAt(a,l.box);a.link=l;a.dataset.tip=l.url||(l.why?'Non disponibile: '+l.why:l.alt||'Vai al punto collegato');el.append(a)}
 return {read,el,bits,heads,leaves,links,why,placed:false}}
const pdfBoxAt=(e,[x,y,X,Y])=>e.style.cssText=`left:${x}px;top:${y}px;width:${X-x}px;height:${Y-y}px`;
function pdfLinkMake(l,links){const a=document.createElement('span');a.setAttribute('role','link');a.tabIndex=-1;a.link=l;const name=l.text||l.alt||l.url||'Collegamento';if(l.why){a.setAttribute('aria-disabled','true');a.setAttribute('aria-label',`${name}, collegamento non disponibile: ${l.why}`)}else if(!l.text)a.setAttribute('aria-label',name);if(l.why||!l.text&&!l.alt&&!l.url)a.lang='it';if(!links.has(l))links.set(l,a);return a}
const pdfRuler=()=>{const c=Pv.ruler??=document.createElement('canvas').getContext('2d');c.font='10px sans-serif';return c};
function pdfTextPlace(i){const t=Pv.texts.get(i);if(!t)return;const m=pdfView(i).matrix;t.el.style.transform=`matrix(${m.join()})`;t.el.style.setProperty('--k',Math.hypot(m[0],m[1]));if(t.placed)return;t.placed=true;const c=pdfRuler();
 for(const b of t.bits){const {t:{matrix:M,steps:s,width,vertical},from,n}=b;let x0=0,x1=width;if(from>=0){x0=Infinity;x1=-Infinity;for(let j=2*from;j<2*(from+n);j++){if(s[j]<x0)x0=s[j];if(s[j]>x1)x1=s[j]}}
  // u: la direzione della riga; v: verso il basso delle lettere. Il verticale giapponese scende, e la linea di base sta al centro.
  const h=Math.hypot(M[2],M[3])||1,u=vertical?[-M[2]/h,-M[3]/h]:[M[0],M[1]].map(x=>x/(Math.hypot(M[0],M[1])||1)),v=vertical?[-u[1]*-1,u[0]*-1]:[-M[2]/h,-M[3]/h],size=h,w=c.measureText(b.node.data.trimEnd()||' ').width||1,k=(x1-x0)/w||.01,o=[M[4]+u[0]*x0,M[5]+u[1]*x0];
  Object.assign(b,{u,v,size,o,x0,w:x1-x0});const up=vertical?5:8.5,q=size/10;b.span.style.transform=`matrix(${[u[0]*k,u[1]*k,v[0]*q,v[1]*q,o[0]-v[0]*q*up,o[1]-v[1]*q*up].map(x=>+x.toFixed(4)).join()})`}}

// Con Tab si raggiungono i link delle pagine in vista e di quelle accanto, non quelli di tutto il documento.
function pdfLinkTabs(){const {first,last}=pdfSeen(),from=document.activeElement?.closest?.('.pdf-text')?first-1:first,key=[from,last,Pv.texts.size,Pv.next].join();if(key===Pv.tabs)return;Pv.tabs=key;for(const [i,t] of Pv.texts)if(t.links.size){const on=i>=from&&i<=last+1?0:-1;for(const a of t.el.querySelectorAll('[role=link]'))a.tabIndex=on}}
$('pdfPages').addEventListener('focusin',()=>{if(Pv.doc)pdfLinkTabs()});
$('pdfPages').addEventListener('click',e=>{const a=e.target.closest('[role=link],.pdf-hit');if(a&&(!e.detail||getSelection().isCollapsed)&&e.detail<2)pdfFollow(a.link,a)});
$('pdfPages').addEventListener('keydown',e=>{const a=e.key==='Enter'&&e.target.closest('[role=link]');if(a){e.preventDefault();pdfFollow(a.link,a)}});
// Apre un link o un segnalibro. Da una pagina il focus va al punto di arrivo; dal riquadro resta lì e l'arrivo si annuncia.
async function pdfFollow(l,from){try{const {doc}=Pv;if(l.why){toast('Collegamento non disponibile: '+l.why);return}if(l.url)return await pdfAway(l.url,from);
  if(l.named){const n=doc.pages.length-1;pdfTrail(from);pdfGoTo({NextPage:Pv.page+1,PrevPage:Pv.page-1,FirstPage:0,LastPage:n}[l.named]);pdfPageSay();return}
  if(l.head){const inside=$('pdfPages').contains(document.activeElement);pdfTrail(from);const was=document.activeElement;await pdfHeadGo(...l.head);if(!inside&&!l.move){was.focus();pdfPageSay()}return}
  const to=await pdfDest(doc,l.dest);if(Pv.doc!==doc)return;if(!to){toast('Il collegamento porta a un punto che non esiste');return}pdfTrail(from);pdfGoTo(to.page,to.at);if(!from||!$('pdfPages').contains(from)){pdfPageSay();return}
  const t=to.at&&await pdfTextGet(to.page);if(Pv.doc!==doc)return;let best=null,least=Infinity;if(t){pdfTextPlace(to.page);const [x,y]=to.at;for(const b of t.bits){const d=(y??1e6)-b.o[1]+Math.abs(b.o[0]-(x??b.o[0]))/20;if((y===null||b.o[1]<=y+2)&&d<least){least=d;best=b}}}
  const el=best&&pdfTextBlock(best.span);if(el){el.tabIndex=-1;el.focus({preventScroll:true})}else{$('pdfScroll').focus({preventScroll:true});pdfPageSay()}}catch(e){if(!pdfStopped(e))throw e}}
// Un indirizzo esterno si apre solo dopo averlo visto per intero.
// Prima di uscire si chiede, con il fuoco su Annulla: un Invio di troppo non apre niente. La posta va al programma di posta.
async function pdfAway(url,from){const u=new URL(url),mail=u.protocol==='mailto:',host=u.hostname,odd=/(^|\.)xn--/.test(host),to=mail?safe(()=>decodeURIComponent(u.pathname))||u.pathname:url,ask=mail?['Scrivere un messaggio?',`<p>Il PDF propone di scrivere un messaggio di posta a:</p><p class="pdf-url"><b>${esc(to.slice(0,300))}</b></p>`,'Scrivi con il programma di posta']:['Aprire questo indirizzo?',`<p>Il PDF porta fuori da Tassello, a questo indirizzo:</p><p class="pdf-url"><b>${esc(url)}</b></p>${host?`<p>Sito: <b>${esc(host)}</b></p>`:''}${odd?'<p>Attenzione: il nome del sito contiene lettere insolite e può imitarne un altro.</p>':''}`,'Apri in una nuova scheda'];
 if(await modal(ask[0],ask[1],[],ask[2],{onOpen:(p,finish)=>{Pv.shut=finish;$('cancelDlg').dataset.autofocus='';p.addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter')e.preventDefault()},true)}}).finally(()=>Pv.shut=null)){if(mail){const l=document.createElement('a');l.href=url;l.rel='noopener noreferrer';l.click()}else window.open(url,'_blank','noopener,noreferrer')}}
// I punti da cui si è partiti, per tornarci.
function pdfTrail(el){const t=el?.classList?.contains('pdf-hit')?Pv.texts.get(Pv.page)?.links.get(el.link)||el:el;Pv.trail.push({hold:pdfCentre(),el:t&&$('pdfPages').contains(t)?t:null});if(Pv.trail.length>50)Pv.trail.shift()}
function pdfBack(){const t=Pv.trail.pop();if(!t){toast('Non c’è un punto a cui tornare');return}pdfPut(t.hold);Pv.page=t.hold.i;pdfSync();pdfSoon(0);if(t.el?.isConnected)t.el.focus({preventScroll:true});else pdfPageSay()}

// Riquadro con segnalibri e miniature. Sono elenchi anche lunghissimi: si creano solo le righe in vista (rows), alte h; at è quella attiva, sel quella scelta.
const PDF_TREE={el:$('pdfMarks'),h:30,rows:new Map(),at:0,list:[],n:()=>PDF_TREE.list.length,row(i,e){const k=this.list[i],m=Pv.marks[k];e.setAttribute('role','treeitem');for(const [a,v] of [['aria-level',m.level],['aria-setsize',m.of],['aria-posinset',m.pos]])e.setAttribute(a,v);if(m.kids)e.setAttribute('aria-expanded',m.open);e.style.paddingLeft=Math.min(12,m.level)*14-6+'px';e.innerHTML=`<span class="tw" aria-hidden="true">${m.kids?m.open?'▾':'▸':''}</span><span class="n"${(m.lang||Pv.facts[0]?.lang)?` lang="${esc(m.lang||Pv.facts[0].lang)}"`:''}>${esc(m.title)}</span>`;e.dataset.tip=m.title},go(i){pdfFollow(Pv.marks[this.list[i]])}},
 PDF_THUMBS={el:$('pdfThumbs'),h:184,rows:new Map(),at:0,sel:0,n:()=>Pv.doc?.pages.length||0,row(i,e){e.classList.add('pdf-thumb');e.setAttribute('role','option');e.setAttribute('aria-setsize',this.n());e.setAttribute('aria-posinset',i+1);const l=`Pagina ${i+1}${pdfLabelSay(i,', numerata ')}`;e.setAttribute('aria-label',l);e.innerHTML=`<span aria-hidden="true">${esc((i+1)+pdfLabelSay(i,' · '))}</span>`},go(i){pdfTrail();pdfGoTo(i);pdfPageSay()}};
function pdfListDraw(L){const {el,h,rows}=L,n=L.n(),box=el.firstElementChild,a=Math.max(0,Math.floor(el.scrollTop/h)-2),b=Math.min(n,Math.ceil((el.scrollTop+el.clientHeight)/h)+2);box.style.height=n*h+'px';if(!el.clientHeight)return;
 for(const [i,e] of rows)if(i<a||i>=b){const c=e.querySelector('canvas');e.remove();if(c)c.width=c.height=0;rows.delete(i)}
 for(let i=a;i<b;i++){let e=rows.get(i);if(!e){e=document.createElement('div');e.className='lb-item';e.id=el.id+'-'+i;e.row=i;e.style.top=i*h+'px';L.row(i,e);rows.set(i,e);const next=[...box.children].find(x=>x.row>i);box.insertBefore(e,next||null)}e.classList.toggle('active',i===L.at);e.setAttribute('aria-selected',L.sel!==undefined?i===L.sel:i===L.at)}
 if(rows.has(L.at))el.setAttribute('aria-activedescendant',rows.get(L.at).id);else el.removeAttribute('aria-activedescendant');if(L===PDF_THUMBS)pdfThumbPump()}
function pdfListShow(L){const {el,h}=L,y=L.at*h;if(el.clientHeight){if(y<el.scrollTop)el.scrollTop=y;else if(y+h>el.scrollTop+el.clientHeight)el.scrollTop=y+h-el.clientHeight}pdfListDraw(L)}
function pdfListReset(L){for(const e of L.rows.values()){const c=e.querySelector('canvas');if(c)c.width=c.height=0}L.rows.clear();L.el.firstElementChild.replaceChildren();L.at=0;L.el.scrollTop=0;pdfListDraw(L)}
for(const L of [PDF_TREE,PDF_THUMBS]){L.el.addEventListener('scroll',()=>pdfListDraw(L),{passive:true});L.el.addEventListener('focus',()=>pdfListDraw(L));new ResizeObserver(()=>pdfListDraw(L)).observe(L.el);
 L.el.addEventListener('click',e=>{const r=e.target.closest('.lb-item');if(!r)return;L.at=r.row;if(L===PDF_TREE&&e.target.closest('.tw')&&Pv.marks[L.list[r.row]].kids)pdfMarkOpen(r.row);else{pdfListDraw(L);L.go(r.row)}});
 L.el.addEventListener('keydown',e=>{if(e.ctrlKey||e.altKey||e.metaKey)return;const n=L.n(),page=Math.max(1,Math.floor(L.el.clientHeight/L.h)-1),to={ArrowDown:L.at+1,ArrowUp:L.at-1,Home:0,End:n-1,PageDown:L.at+page,PageUp:L.at-page}[e.key],m=L===PDF_TREE&&Pv.marks[L.list[L.at]];
  if(to!==undefined)L.at=pdfClamp(to,0,Math.max(0,n-1));else if(e.key==='Enter'||e.key===' '){if(n)L.go(L.at)}else if(m&&e.key==='ArrowRight'){if(m.kids&&!m.open)pdfMarkOpen(L.at);else if(m.kids)L.at++}else if(m&&e.key==='ArrowLeft'){if(m.kids&&m.open)pdfMarkOpen(L.at);else while(L.at&&Pv.marks[L.list[L.at]].level>=m.level&&m.level>1)L.at--}else return;e.preventDefault();pdfListShow(L)})}
function pdfMarkOpen(i){const m=Pv.marks[PDF_TREE.list[i]];m.open=!m.open;pdfMarksShow(i)}
function pdfMarksShow(at=0){at=Math.max(0,at);const l=[];let shut=Infinity;Pv.marks.forEach((m,i)=>{if(m.level>shut)return;shut=m.kids&&!m.open?m.level:Infinity;l.push(i)});PDF_TREE.list=l;PDF_TREE.rows.forEach(e=>e.remove());PDF_TREE.rows.clear();PDF_TREE.at=at;pdfListShow(PDF_TREE)}
function pdfMarksSet(l,note,at=0){const of=new Map(),path=[];let id=0;l.forEach(m=>{path.length=m.level;const up=path[m.level-1]??-1,k=up+','+m.level;of.set(k,(of.get(k)||0)+1);m.pos=of.get(k);m.key=k;path[m.level]=++id});for(const m of l)m.of=of.get(m.key);Pv.marks=l;$('pdfMarkNote').textContent=note;$('pdfMarkNote').hidden=!note;$('pdfMarks').hidden=!l.length;pdfMarksShow(at);paneBadges()}
async function pdfMarksLoad(doc){Pv.own=false;pdfMarksSet([],'');pdfListReset(PDF_THUMBS);try{const l=await pdfOutline(doc);if(Pv.doc!==doc)return;Pv.own=l.length>0;if(Pv.own)pdfMarksSet(l,'');else pdfMarksHeads()}catch(e){if(!pdfStopped(e))throw e}}
// Senza segnalibri si mostrano i titoli trovati nel testo letto finora.
// I titoli trovati nel testo arrivano mentre si legge; la voce scelta resta la stessa, e finché la lettura non è finita non si dice che mancano.
function pdfMarksHeads(){if(Pv.own||!Pv.doc)return;const l=[],done=Pv.headsDone===Pv.doc;Pv.facts.forEach((f,i)=>f.heads.forEach((h,k)=>l.push({title:h.t,level:1,kids:false,head:[i,k],lang:h.lang||f.lang||''})));const was=Pv.marks[PDF_TREE.list[PDF_TREE.at]]?.head,read=Pv.facts.filter(Boolean).length,n=Pv.doc.pages.length,note=l.length?`Il documento non ha segnalibri: questi sono i titoli trovati ${!done?'finora nel testo':read<n?`nelle pagine lette (${read} di ${n})`:'nel testo'}.`:done?'Il documento non ha segnalibri e nel testo non si trovano titoli.':'Il documento non ha segnalibri: cerco i titoli nel testo.';
 if(l.length!==Pv.marks.length||!l.length||note!==$('pdfMarkNote').textContent)pdfMarksSet(l.slice(0,5e4),note,was?l.findIndex(m=>m.head[0]===was[0]&&m.head[1]===was[1]):0)}
function pdfSideTab(k,focus){Pv.side=k;for(const [id,box,on] of [['pdfMarkTab','pdfMarkBox',k==='marks'],['pdfThumbTab','pdfThumbBox',k!=='marks']]){$(id).setAttribute('aria-selected',on);$(id).tabIndex=on?0:-1;$(box).hidden=!on;if(on&&focus)$(id).focus()}if(k==='marks')pdfListDraw(PDF_TREE);else{PDF_THUMBS.at=Pv.page;pdfListShow(PDF_THUMBS)}}
$('pdfMarkTab').onclick=()=>pdfSideTab('marks');$('pdfThumbTab').onclick=()=>pdfSideTab('thumbs');
$('pdSidePane').querySelector('[role=tablist]').addEventListener('keydown',e=>{if(/^Arrow(Left|Right)$/.test(e.key)){e.preventDefault();pdfSideTab(Pv.side==='marks'?'thumbs':'marks',true)}});
// Le miniature si disegnano una alla volta, dopo le pagine in vista.
async function pdfThumbPump(){if(Pv.thumbing)return;Pv.thumbing=true;const {doc}=Pv;try{for(let e;Pv.doc===doc&&isPdf()&&!Pv.pumping&&!Pv.timer&&(e=[...PDF_THUMBS.rows.values()].find(e=>!e.done));){e.done=true;const i=e.row,v=pdfViewport(doc.pages[i],1,false),k=Math.min(130/v.w,140/v.h),r=k*Math.min(2,devicePixelRatio||1),c=pdfCanvas(Math.max(1,Math.round(v.w*r)),Math.max(1,Math.round(v.h*r)),r);c.setAttribute('aria-hidden','true');c.style.cssText=`width:${v.w*k}px;height:${v.h*k}px`;
   try{await pdfRender(doc,i,c.getContext('2d'),{scale:r})}catch(x){if(pdfStopped(x)){e.done=false;break}}if(PDF_THUMBS.rows.get(i)===e)e.prepend(c);else c.width=c.height=0}}finally{Pv.thumbing=false;if(Pv.doc&&Pv.doc!==doc)pdfThumbPump()}}

// Selezione con il mouse: il punto del testo più vicino si trova con le posizioni vere delle lettere, non con quelle del browser.
function pdfCaret(X,Y){const s=$('pdfScroll'),r=s.getBoundingClientRect(),i=pdfPageAt(s.scrollTop+Y-r.top),q=pdfInverse(pdfView(i).matrix),b=pdfBoxOf(i).getBoundingClientRect(),x=X-b.left,y=Y-b.top,p=[q[0]*x+q[2]*y+q[4],q[1]*x+q[3]*y+q[5]];let best=null,least=Infinity;
 for(const t of Pv.texts.get(i)?.bits||[]){if(!t.u)continue;const dx=p[0]-t.o[0],dy=p[1]-t.o[1],a=dx*t.u[0]+dy*t.u[1],c=dx*t.v[0]+dy*t.v[1],far=Math.max(0,-a,a-t.w)+3*Math.max(0,c-.3*t.size,-c-.9*t.size);if(far<least){least=far;best=[t,a+t.x0]}}
 if(!best)return null;const [t,a]=best;return {node:t.node,at:pdfBitAt(t,a),far:Math.max(0,least-t.size)}}
const pdfTextBlock=n=>(n.nodeType===3?n.parentElement:n).closest('p,h1,h2,h3,h4,h5,h6,[role=heading],pre,li,td');
$('pdfPages').addEventListener('pointerdown',e=>{Pv.touch=e.pointerType==='touch'});
$('pdfPages').addEventListener('mousedown',e=>{if(e.button||Pv.touch||e.target.closest('a,button,input'))return;const c=pdfCaret(e.clientX,e.clientY),n=e.detail;if(!c)return;const sel=getSelection(),s=$('pdfScroll');e.preventDefault();if(Pv.caret)pdfCursorOff();s.focus({preventScroll:true});if(n>1&&c.far>0){sel.removeAllRanges();return}
 const first=n>1?pdfUnit(c,n):null;
 if(first)sel.setBaseAndExtent(...first);else if(e.shiftKey&&sel.anchorNode&&$('pdfPages').contains(sel.anchorNode))sel.extend(c.node,c.at);else sel.collapse(c.node,c.at);
 let X=e.clientX,Y=e.clientY,timer=0;// Dopo due o tre clic si va avanti di una parola o di un paragrafo alla volta.
 const move=()=>{const c=pdfCaret(X,Y);if(!c)return;if(!first){sel.extend(c.node,c.at);return}const u=pdfUnit(c,n),back=first[0].compareDocumentPosition(u[0])&2||first[0]===u[0]&&u[1]<first[1];sel.setBaseAndExtent(...(back?[first[2],first[3],u[0],u[1]]:[first[0],first[1],u[2],u[3]]))},on=e=>{X=e.clientX;Y=e.clientY;move()},end=()=>{clearInterval(timer);removeEventListener('mousemove',on);removeEventListener('mouseup',end)};
 // Vicino ai bordi la vista scorre da sola.
 timer=setInterval(()=>{const r=s.getBoundingClientRect(),d=Y<r.top+20?Y-r.top-20:Y>r.bottom-20?Y-r.bottom+20:0;const x=X<r.left+20?X-r.left-20:X>r.right-20?X-r.right+20:0;if(d||x){s.scrollTop+=d*.6;s.scrollLeft+=x*.6;move()}},40);addEventListener('mousemove',on);addEventListener('mouseup',end)});
// Due clic scelgono la parola, tre il paragrafo: [nodo, inizio, nodo, fine]. Una parola può stare in più pezzetti.
function pdfUnit(c,n){const b=pdfTextBlock(c.node),w=/[\p{L}\p{N}\p{M}_'’]/u,l=[];for(const t=document.createTreeWalker(b,4);t.nextNode();)if(pdfTextBlock(t.currentNode)===b)l.push(t.currentNode);if(n>2)return [l[0],0,l.at(-1),l.at(-1).length];
 let i=l.indexOf(c.node),j=i,x=c.at,y=c.at;for(;;){if(x){if(!w.test(l[i].data[x-1]))break;x--}else if(i&&w.test(l[i-1].data.at(-1)||''))x=l[--i].length;else break}for(;;){if(y<l[j].length){if(!w.test(l[j].data[y]))break;y++}else if(j+1<l.length&&w.test(l[j+1].data[0]||'')){j++;y=0}else break}
 if(i===j&&x===y)y=Math.min(l[j].length,y+1);return [l[i],x,l[j],y]}
// Il testo scelto in una pagina, con un a capo fra i paragrafi e le tabulazioni fra le celle, anche vuote. Ciò che si sente ma non si vede non si copia. one: la scelta sta in una riga sola di una tabella.
function pdfPick(top,g,one){let d;const w=document.createTreeWalker(top,4,{acceptNode:n=>(!g||g.intersectsNode(n))&&!n.parentElement.closest('.why,.mute,button')&&!(d=n.parentElement.closest('.pdf-deco'),d&&!(g&&(d.contains(g.startContainer)||d.contains(g.endContainer))))?1:2});const out=[],trim=()=>{while(out.length){const t=out.at(-1).trimEnd();if(t){out[out.length-1]=t;break}out.pop()}};let was=null;
 while(w.nextNode()){const n=w.currentNode,b=pdfTextBlock(n);if(!b)continue;const s=n.data.slice(n===g?.startContainer?g.startOffset:0,n===g?.endContainer?g.endOffset:undefined);if(!s)continue;
  if(b!==was){const cell=b.tagName==='TD',row=cell&&was?.parentNode===b.parentNode;if(was){trim();if(!row)out.push('\n')}if(cell&&!(one&&!was))out.push('\t'.repeat(b.col-(row?was.col:0)))}out.push(s);was=b}trim();return out.join('')}
// Le pagine che nella selezione non hanno ancora il testo: quelle di un documento più lungo del limite.
const pdfRangeOf=()=>{const s=getSelection();if(!s.rangeCount||s.isCollapsed)return null;const g=s.getRangeAt(0);return g.intersectsNode($('pdfPages'))?g:null};
function pdfSelected(g=pdfRangeOf()){if(!g)return '';const a=pdfTextBlock(g.startContainer),b=pdfTextBlock(g.endContainer);return pdfPick($('pdfPages'),g,a&&b&&a.parentNode===b.parentNode)}
function pdfMissing(g){const l=Pv.boxes,out=[];for(let i=0;i<l.length;i++)if(l[i]&&!Pv.texts.has(i)&&g.intersectsNode(l[i]))out.push(i);return out}
// Le pagine senza strato di testo sono tutte dentro la scelta: il loro testo viene dalla ricerca, senza costruire il DOM. Esc ferma.
async function pdfSelectedAll(g,signal){const {doc}=Pv,out=[],n=doc.pages.length,S=Pv.search;let said=Date.now();for(let i=0;i<n;i++){if(signal.aborted||Pv.doc!==doc)throw pdfError('interrotto','Copia interrotta');const el=pdfBoxOf(i);if(!g.intersectsNode(el))continue;const t=Pv.texts.get(i);out.push(t?pdfPick(t.el,g):await S.text(i,signal));if(Date.now()-said>4000){said=Date.now();announce(`Copia: pagina ${i+1} di ${n}. Esc per fermare`)}if(i%8===7)await pdfYield()}return out.filter(Boolean).join('\n')}
// Con la copia vietata nessun testo del documento va negli appunti: né dalle pagine, né dai titoli e dai riquadri che lo ripetono, anche con una finestra aperta.
document.addEventListener('copy',e=>{if(isPdf()&&Pv.doc&&!pdfMay('copy')){const s=getSelection(),n=s.rangeCount&&!s.isCollapsed?s.getRangeAt(0).commonAncestorContainer:null,el=n&&(n.nodeType===1?n:n.parentElement);if(el?.closest('#pdfPages,#pdfMarks,#pdfThumbs,#findCount,.pdf-own')){e.preventDefault();toast(PDF_NOT.copy);return}}
 if(!isPdf()||!Pv.doc||overlayOpen()||/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName))return;const g=pdfRangeOf();if(!g)return;if(!pdfMay('copy')){e.preventDefault();toast(PDF_NOT.copy);return}if(pdfMissing(g).length){e.preventDefault();pdfCopyLong(g.cloneRange());return}const t=pdfSelected(g);if(!t)return;e.preventDefault();e.clipboardData.setData('text/plain',t)});
async function pdfCopyLong(g){announce('Preparo la copia');const text=pdfTask('Preparo la copia',stop=>pdfSelectedAll(g,stop),'Copia interrotta').then(t=>{if(t==null)throw pdfError('interrotto','Copia interrotta');return t});try{await navigator.clipboard.write([new ClipboardItem({'text/plain':text.then(t=>new Blob([t],{type:'text/plain'}))})]);toast('Testo copiato, comprese le pagine non ancora caricate')}catch(e){if(pdfStopped(e))return;console.warn(e);toast('Il testo è troppo lungo per questo browser: copia meno pagine alla volta')}}
// Due dita ingrandiscono le pagine, non la finestra.
{let pinch=null;const s=$('pdfScroll'),at=e=>{const [a,b]=e.touches,r=s.getBoundingClientRect();return [Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)||1,(a.clientX+b.clientX)/2-r.left,(a.clientY+b.clientY)/2-r.top]};
 s.addEventListener('touchstart',e=>{pinch=null;if(e.touches.length===2&&Pv.doc){const [d,x,y]=at(e);pinch={d,zoom:Pv.zoom,hold:pdfHold(x,y)}}},{passive:true});
 s.addEventListener('touchmove',e=>{if(!pinch||e.touches.length!==2)return;e.preventDefault();const [d,x,y]=at(e);pdfGrab(pinch.zoom*d/pinch.d,x,y,pinch.hold)},{passive:false});
 for(const t of ['touchend','touchcancel'])s.addEventListener(t,()=>pinch=null)}
// Ricerca dalla barra «Trova». by: i risultati di ogni pagina; cur: quello scelto. Si comincia dalla pagina in vista e il primo si mostra subito.
async function pdfFindRun(){const was=Pv.find,q=$('findText').value;was?.stop.abort();pdfFindClear();const F=Pv.find={q,by:new Map(),cur:null,stop:new AbortController(),busy:true,all:typeof Highlight==='function'?new Highlight():null,done:new Map()};$('findCount').textContent='';
 if(!q.trim()||!Pv.doc){F.busy=false;return}const from=was?.cur?.page??Pv.page,start=performance.now();let shown=null;
 try{const r=await Pv.search.find(q,{match:$('findCase').checked,whole:$('findWord').checked,signal:F.stop.signal,from,onPage:(i,hits)=>{if(hits.length){F.by.set(i,hits);pdfFindPaint(i);if(!F.cur){F.cur=was?.cur?.page===i&&hits.find(h=>h.leaf===was.cur.leaf&&h.start>=was.cur.start)||hits[0];shown=pdfFindShow(F)}}if(performance.now()-start>400)$('findCount').innerHTML='<span aria-hidden="true">Ricerca in corso…</span>'}});
  F.blind=r.blind;F.more=r.more;F.total=r.hits.length;F.busy=false;await shown;pdfFindSay(F)}
 catch(e){if(!pdfStopped(e))throw e}}
function pdfFindSay(F){if(F!==Pv.find||F.busy&&!F.cur)return;const c=F.cur,no=F.blind?`In ${F.blind===1?'una pagina':F.blind+' pagine'} non si può cercare: non ${F.blind===1?'ha':'hanno'} testo.`:'';let n=0,total=0;for(const [i,l] of F.by){total+=l.length;if(c&&i<c.page)n+=l.length;else if(c&&i===c.page)n+=l.indexOf(c)+1}
 $('findCount').innerHTML=c?`${n} di ${total.toLocaleString('it-IT')}${F.more?' o più':''}${F.busy?' finora':''}<span class="sr-only">, pagina ${c.page+1}: <span${Pv.facts[c.page]?.lang?` lang="${esc(Pv.facts[c.page].lang)}"`:''}>${esc(c.before+c.hit+c.after)}</span></span>${no?`<span>. ${no}</span>`:''}`:'Nessun risultato'+(no?'. '+no:'')}
function pdfFindStep(d){const F=Pv.find;if(!F?.cur||F.q!==$('findText').value){if(!F?.busy||F.q!==$('findText').value)pdfFindRun();return}let l=F.by.get(F.cur.page),k=l.indexOf(F.cur)+d;if(!l[k]){const p=[...F.by.keys()].sort((a,b)=>a-b),i=(p.indexOf(F.cur.page)+d+p.length)%p.length;l=F.by.get(p[i]);k=d>0?0:l.length-1}F.cur=l[k];return pdfFindShow(F).then(()=>pdfFindSay(F),e=>{if(!pdfStopped(e))throw e})}
// Dal risultato al punto dello strato di testo: nodo e posizione di inizio e fine.
function pdfFindSpots(t,hits){const out=[];let leaf=-1,nodes=[];for(const h of hits){const el=t.leaves[h.leaf];if(!el)break;if(h.leaf!==leaf){leaf=h.leaf;nodes=[];const w=document.createTreeWalker(el,4);let n=0;while(w.nextNode()){nodes.push([n,w.currentNode]);n+=w.currentNode.length}}const at=(p,end)=>{let a=0,b=nodes.length-1;while(a<b){const m=(a+b+1)>>1;if(end?nodes[m][0]<p:nodes[m][0]<=p)a=m;else b=m-1}const x=nodes[a];return x&&[x[1],Math.min(x[1].length,p-x[0])]},s=at(h.start),e=at(h.end,true);if(s&&e)out.push({startContainer:s[0],startOffset:s[1],endContainer:e[0],endOffset:e[1],h})}return out}
function pdfFindPaint(i){const F=Pv.find,t=Pv.texts.get(i),l=F?.by.get(i);if(!F?.all||!t||!l||F.done.has(t))return;const r=[];F.done.set(t,r);for(const s of pdfFindSpots(t,l.slice(0,2000))){const x=new StaticRange(s);r.push(x);F.all.add(x)}CSS.highlights.set('pdf-all',F.all)}
// Uno strato tolto si porta via le sue evidenziazioni: tornando, si dipingono di nuovo.
function pdfFindForget(t){const F=Pv.find,r=F?.done?.get(t);if(!r)return;for(const x of r)F.all.delete(x);F.done.delete(t)}
async function pdfFindShow(F){const c=F.cur,i=c.page,t=await pdfTextGet(i);if(F!==Pv.find||F.cur!==c)return;const s=$('pdfScroll'),[p]=pdfFindSpots(t,[c]),seen=pdfVisible();if(i<seen.first||i>seen.last||!p)pdfGoTo(i);pdfTextPlace(i);if(!p)return;
 const g=document.createRange();g.setStart(p.startContainer,p.startOffset);g.setEnd(p.endContainer,p.endOffset);F.range=g;if(F.all){const h=new Highlight(g);h.priority=1;CSS.highlights.set('pdf-cur',h)}
 const r=g.getBoundingClientRect(),b=s.getBoundingClientRect(),w=s.clientWidth,h=s.clientHeight;if(r.top<b.top+20||r.bottom>b.top+h-20)s.scrollTop+=r.top-b.top-h/3;if(r.left<b.left+10||r.right>b.left+w-10)s.scrollLeft+=r.left-b.left-w/3;pdfSync();pdfSoon(0)}
function pdfFindClear(){if(window.CSS?.highlights){CSS.highlights.delete('pdf-all');CSS.highlights.delete('pdf-cur')}}
// Chiudendo, il risultato resta selezionato e il focus va sul suo paragrafo: da lì si legge o si copia.
function pdfFindEnd(back){const F=Pv.find;F?.stop.abort();pdfFindClear();Pv.find=null;$('findCount').textContent='';if(!back)return;const t=F?.cur&&Pv.texts.get(F.cur.page),el=t&&t.leaves[F.cur.leaf];if(!el||!F.range){pdfFocus();return}el.tabIndex=-1;el.focus({preventScroll:true});const s=getSelection();s.removeAllRanges();s.addRange(F.range)}

// Che cosa c'è in una pagina e nel documento, a parole.
const PDF_KINDS=[['h','un titolo','titoli'],['p','un paragrafo','paragrafi'],['li','una voce di elenco','voci di elenco'],['table','una tabella','tabelle'],['code','un brano di codice','brani di codice'],['figure','un’immagine descritta','immagini descritte'],['blank','un’immagine senza descrizione','immagini senza descrizione'],['field','un campo','campi'],['note','una nota','note']];
const pdfAnd=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' e '+l.at(-1),pdfCap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const pdfCountSay=c=>pdfCap(pdfAnd(PDF_KINDS.filter(([k])=>c[k]).map(([k,one,many])=>c[k]===1?one:c[k].toLocaleString('it-IT')+' '+many)));
const PDF_READ_SAY={tag:'Ordine di lettura indicato dal documento.',dedotto:'Ordine di lettura ricavato dalla posizione del testo.'};
const pdfWarnSay=(l,all)=>[...new Set(l.filter(w=>all||!w.quiet).map(w=>PDF_SAY[w.code]||'Una parte del file non è prevista.'))];
const pdfPageWarns=i=>pdfWarnSay([...Pv.facts[i]?.warnings||[],...Pv.notes[i]||[]]);
// Nella barra di stato: quanti avvisi ha la pagina in vista. Si aggiorna a ogni cambio di pagina o quando la pagina finisce di leggersi.
// Gli avvisi di una pagina si dicono anche a voce, una volta ogni volta che ci si arriva.
function pdfWarnShow(){const b=$('pdfWarn'),n=Pv.doc?pdfPageWarns(Pv.page).length:0;b.hidden=!n;if(Pv.warnAt!==Pv.page){Pv.warnAt=Pv.page;Pv.warnDone=false}if(!n)return;b.textContent=n===1?'1 avviso in questa pagina':n+' avvisi in questa pagina';if(!Pv.warnDone&&isPdf()){Pv.warnDone=true;const p=Pv.page,t=b.textContent;setTimeout(()=>{if(Pv.page===p&&isPdf())announce(t+'. Il comando Avvisi del documento li legge')},350)}}
// L'elenco degli avvisi, pagina per pagina: ogni pagina è un pulsante che porta lì.
function pdfWarnings(){const pages=[...new Set([...Object.keys(Pv.notes),...Pv.facts.keys()].map(Number))].filter(i=>Pv.facts[i]||Pv.notes[i]).sort((a,b)=>a-b).map(i=>[i,pdfPageWarns(i)]).filter(([,l])=>l.length),top=pdfWarnSay(Pv.doc.warnings.filter(w=>w.page==null));
 const li=pages.slice(0,50).map(([i,l])=>`<li><button type="button" class="linkish" data-go="${i}">Pagina ${i+1}</button>: ${esc(l.slice(0,6).join(' '))}</li>`).join(''),more=pages.length>50?`<p>E altre ${pages.length-50} pagine con avvisi.</p>`:'';
 pdfModal('Avvisi del documento',`${top.length?`<p>${esc(top.join(' '))}</p>`:''}${li?`<ul class="pdf-warns">${li}</ul>`:'<p>Nessun avviso nelle pagine lette finora.</p>'}${more}<p>Le pagine non ancora lette possono averne altri.</p>`,[],'Chiudi',{noCancel:true,wide:true,onOpen:(p,finish)=>p.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b)return;finish(null);pdfGoTo(+b.dataset.go);pdfPageSay()})})}
$('pdfWarn').onclick=()=>runCommand('pdWarnings');
// Le proprietà del documento, con anche gli avvisi che di solito non si dicono.
async function pdfProps(){const f=await pdfInfo(Pv.doc),may=f.may,yes=k=>may&&may[k]===false?'vietata':'permessa',when=d=>!d?'':d.when?d.when.toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'})+' alle '+d.when.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'}):'data non leggibile';
 const rows=[['Nome del file',Pv.name+'.pdf'],['Titolo',f.title],['Autore',f.author],['Oggetto',f.subject],['Parole chiave',f.keywords],['Creato il',when(f.created)],['Modificato il',when(f.modified)],['Creato con',f.creator],['Prodotto con',f.producer],['Versione',f.version&&'PDF '+f.version],['Pagine',pdfPagesSay(f.pages)],
  ['Struttura',f.tagged?'con tag: l’ordine di lettura viene dal documento':'senza tag: l’ordine di lettura è ricavato dalla pagina'],['Firma',f.signed?'firmato, firma non verificata':''],['Protezione',f.encrypted?`Protetto. Stampa: ${yes('print')}; copia del testo: ${yes('copy')}; modifica: ${yes('edit')}.`:'Non protetto']].filter(r=>r[1]);
 const all=pdfWarnSay(Pv.doc.warnings,true).slice(0,40);pdfModal('Proprietà del documento',`<dl class="pdf-props">${rows.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${all.length?`<h3>Avvisi</h3><ul>${all.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}`,[],'Chiudi',{noCancel:true,wide:true})}
// Divieti del documento: valgono per copia e stampa; il testo resta sempre leggibile dallo screen reader.
const pdfMay=k=>!Pv.doc?.may||Pv.doc.may[k]!==false,PDF_NOT={copy:'Il documento non permette di copiare il testo',print:'Il documento non permette di stamparlo'};
function cmdOff(id){if(!isPdf()||!Pv.doc)return '';const k=id==='print'?'print':/^pdCopy(Page|Par)$/.test(id)?'copy':'';return k&&!pdfMay(k)?PDF_NOT[k]:''}
async function pdfDescribe(){const i=Pv.page,{why,read}=await pdfTextGet(i),f=Pv.facts[i],l=pdfWarnSay([...f.warnings,...Pv.notes[i]||[]]);sayLong('Descrizione della pagina',[`Pagina ${i+1} di ${Pv.doc.pages.length}.`,why,pdfCountSay(f.count)&&pdfCountSay(f.count)+'.',read.blocks.length?PDF_READ_SAY[f.order]:'',l.length?'Avvisi: '+l.join(' '):''].filter(Boolean).join(' '))}
// Panoramica: si leggono le pagine che mancano, fino al limite; dai titoli ci si sposta.
async function pdfOverview(){const {doc}=Pv,n=doc.pages.length,end=Math.min(n,PDF_FACTS);if(!await pdfTask('Leggo il documento',async stop=>{for(let i=0;i<end;i++){if(stop.aborted||Pv.doc!==doc)return false;if(!Pv.facts[i]){await pdfFactsGet(i,stop);await pdfYield()}}return !stop.aborted},'Lettura del documento interrotta')||Pv.doc!==doc||!isPdf())return;
 const l=Pv.facts.map((f,i)=>({...f,i})).filter(f=>f.order),sum={};for(const f of l)for(const k in f.count)sum[k]=(sum[k]||0)+f.count[k];const lang=Pv.facts[0]?.lang||Pv.texts.get(0)?.read.lang||'',name=lang&&safe(()=>new Intl.DisplayNames('it',{type:'language'}).of(lang)),some=(say,test)=>{const p=l.filter(test).map(f=>f.i+1);return p.length?`<li>${say}: ${p.length>1?'pagine':'pagina'} ${pdfRanges(p)}</li>`:''},heads=l.flatMap(f=>f.heads.map(({t,lang},k)=>[f.i,k,t,lang])),tag=l.filter(f=>f.order==='tag').length,warn=pdfWarnSay([...l.flatMap(f=>f.warnings),...Object.values(Pv.notes).flat()]);
 const body=`<p id="pdfSum" tabindex="-1" data-autofocus>${esc(Pv.name)}, ${pdfPagesSay(n)}${name?', lingua '+esc(name):''}.${name?'':' Lingua non indicata dal documento.'}${l.length<n?` Pagine esaminate: ${l.length}.`:''}</p><p>${tag&&tag===l.filter(f=>Object.keys(f.count).length).length?PDF_READ_SAY.tag:tag?'Ordine di lettura indicato dal documento solo in alcune pagine.':PDF_READ_SAY.dedotto}</p>`+
  `<ul>${Object.keys(sum).length?`<li>${pdfCountSay(sum)}</li>`:''}${some('Solo immagine, senza testo da leggere',f=>f.scan)}${some('Testo che non si può leggere',f=>f.unreadable)}${some('Senza testo',f=>!f.scan&&!f.unreadable&&!Object.keys(f.count).length)}${warn.map(w=>`<li>${esc(pdfCap(w))}</li>`).join('')}</ul>`+
  `<h3>Titoli</h3>${heads.length?`<ul>${heads.slice(0,300).map(([i,k,t,g])=>`<li><button type="button" class="btn sm" data-go="${i},${k}"><span${g?` lang="${esc(g)}"`:''}>${esc(t.slice(0,160))}</span>, pagina ${i+1}</button></li>`).join('')}</ul>${heads.length>300?`<p>E altri ${heads.length-300}.</p>`:''}`:'<p>Nessun titolo riconosciuto.</p>'}`;
 let go=null;saidN++;await modal('Panoramica del documento',body,[],'Chiudi',{noCancel:true,wide:true,describedBy:'',onOpen:(pane,finish)=>{Pv.shut=finish;pane.classList.add('pdf-own');pane.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b){go=b.dataset.go.split(',').map(Number);finish(null)}})}});Pv.shut=null;if(go&&Pv.doc===doc)await pdfHeadGo(...go)}
// Elenco di pagine abbreviato: 1-4, 7, 9-12.
function pdfRanges(l){const out=[];for(const n of l){const r=out.at(-1);if(r&&n===r[1]+1)r[1]=n;else out.push([n,n])}return out.slice(0,12).map(([a,b])=>a===b?a:a+(b>a+1?'-':', ')+b).join(', ')+(out.length>12?' e altre':'')}
// Titoli: il focus va sul titolo, così lo screen reader lo legge e da lì continua.
async function pdfHeadGo(i,k){const t=await pdfTextGet(i),h=t.heads[k];if(!h)return;const b=t.bits.find(b=>h.contains(b.span));pdfTextPlace(i);pdfGoTo(i,b?.o&&[b.o[0]-b.v[0]*b.size*1.5,b.o[1]-b.v[1]*b.size*1.5]);h.focus({preventScroll:true})}
// Si parte dal punto in cui sta il focus o il cursore; senza, dalla pagina in vista.
async function pdfHead(d){const {doc}=Pv,n=doc.pages.length,a=Pv.caret?.node||document.activeElement,page=(a.nodeType===3?a.parentElement:a).closest?.('.pdf-page');let i=page?Pv.boxes.indexOf(page):Pv.page,k=null;const t=page&&a!==page&&Pv.texts.get(i);
 if(t){const at=t.heads.findIndex(h=>h===a||h.contains(a)),side=h=>a.compareDocumentPosition(h);if(at>=0)k=at+d;else if(d>0){k=t.heads.findIndex(h=>side(h)&4);if(k<0)k=1e9}else k=t.heads.findLastIndex(h=>side(h)&2)}else if(d<0)k=-1;
 await pdfTask('Cerco il titolo',async stop=>{for(;i>=0&&i<n;i+=d){const f=Pv.facts[i]||await pdfFactsGet(i,stop);if(stop.aborted||Pv.doc!==doc)return;k??=d>0?0:f.heads.length-1;if(f.heads[k]!==undefined)return await pdfHeadGo(i,k);k=null}toast(d>0?'Nessun altro titolo dopo questo punto':'Nessun altro titolo prima di questo punto')})}
// Un lavoro lungo chiesto da chi usa l'app: si vede nella barra di stato, e lo fermano Esc o un altro comando.
async function pdfTask(say,fn,end='Ricerca interrotta'){pdfHalt();const t=Pv.task={stop:new AbortController(),end},late=setTimeout(()=>announce(say+'. Esc per fermare'),700);status(say);try{return await fn(t.stop.signal)}finally{clearTimeout(late);if(Pv.task===t)Pv.task=null;if($('statusText').textContent===say)status('Pronto')}}
function pdfHalt(say){const t=Pv.task;if(!t)return false;Pv.task=null;t.stop.abort();if(say)announce(say===true?t.end:say);return true}
addEventListener('keydown',e=>{if(e.key==='Escape'&&isPdf()&&!overlayOpen()&&pdfHalt(true)){e.preventDefault();e.stopPropagation()}},true);

// Cursore nel testo, da tastiera: frecce, Ctrl+frecce per parola, Home e Fine per riga; con Maiusc si sceglie. Ogni passo si legge.
// Pv.caret: node e at sono il punto, x la posizione da tenere andando su e giù.
const pdfPageOfNode=n=>Pv.boxes.indexOf(n.parentElement.closest('.pdf-page'));
function pdfNodes(i){const t=Pv.texts.get(i);return t.nodes??=t.bits.filter(b=>!b.span.closest('.mute,.pdf-deco')).map((b,k)=>{(t.spot??=new Map()).set(b.node,k);return b})}
// La posizione di una lettera lungo la riga del suo pezzetto.
function pdfBitX(b,at){if(b.from<0)return b.x0+b.w*Math.min(1,at/(b.n||1));const s=b.t.steps,n=b.n;return at<n?s[2*(b.from+at)]:s[2*(b.from+n)-1]}
function pdfBitAt(b,a){if(b.from<0)return Math.round(pdfClamp((a-b.x0)/(b.w||1),0,1)*b.n);const st=b.t.steps;let near=Infinity,at=0;for(let j=0;j<b.n;j++){const k=2*(b.from+j),m=(st[k]+st[k+1])/2,d=Math.abs(a-m);if(d<near){near=d;const back=j+1<b.n?st[k+2]<st[k]:j>0&&st[k]<st[k-2];at=j+(a>m!==back?1:0)}}return at}
async function pdfCursor(){if(Pv.caret){pdfCursorOff();announce('Cursore tolto');return}const s=getSelection(),a=document.activeElement.closest?.('.pdf-text *'),top=$('pdfPages'),from=s.rangeCount&&top.contains(s.focusNode)?s.focusNode:a;let i=from?Pv.boxes.indexOf((from.nodeType===3?from.parentElement:from).closest('.pdf-page')):Pv.page;if(i<0)i=Pv.page;
 await pdfTextGet(i);pdfTextPlace(i);const l=pdfNodes(i);if(!l.length){toast('In questa pagina non c’è testo da scegliere');return}let k=from?Pv.texts.get(i).spot.get(from)??l.findIndex(b=>from.nodeType===1?from.contains(b.node):from.compareDocumentPosition(b.node)&4):0;if(k<0)k=0;
 $('pdfScroll').focus({preventScroll:true});Pv.caret={node:l[k].node,at:from===l[k].node?Math.min(s.focusOffset,l[k].n):0,x:null};getSelection().collapse(Pv.caret.node,Pv.caret.at);pdfCursorShow();announce('Cursore nel testo: frecce per muoverti, con Maiusc scegli, Esc per togliere. '+pdfCursorSay())}
function pdfCursorOff(){Pv.caret=null;document.querySelector('.pdf-caret')?.remove();refreshToggles()}
function pdfCursorBit(){const c=Pv.caret,i=pdfPageOfNode(c.node),t=Pv.texts.get(i);if(!t)return null;pdfTextPlace(i);const l=pdfNodes(i);return {i,l,k:t.spot.get(c.node),t}}
function pdfCursorShow(){const r=pdfCursorBit(),s=$('pdfScroll');document.querySelector('.pdf-caret')?.remove();if(!r)return;const b=r.l[r.k],a=pdfBitX(b,Pv.caret.at)-b.x0,e=document.createElement('div'),h=b.size;e.className='pdf-caret';e.setAttribute('aria-hidden','true');e.style.cssText=`width:${2/pdfPx()}px;height:${h*1.15}px;transform:matrix(${[...b.u,...b.v,b.o[0]+b.u[0]*a-b.v[0]*h*.9,b.o[1]+b.u[1]*a-b.v[1]*h*.9].join()})`;r.t.el.append(e);
 const q=e.getBoundingClientRect(),v=s.getBoundingClientRect();if(q.top<v.top+8||q.bottom>v.bottom-20)s.scrollTop+=q.top-v.top-s.clientHeight/3;if(q.left<v.left+8||q.right>v.right-20)s.scrollLeft+=q.left-v.left-s.clientWidth/3}
// I pezzetti della riga del cursore, da inizio a fine.
function pdfCursorLine(){const {l,k}=pdfCursorBit(),b=l[k],g=pdfTextBlock(b.node),same=c=>c&&pdfTextBlock(c.node)===g&&Math.abs((c.o[0]-b.o[0])*b.v[0]+(c.o[1]-b.o[1])*b.v[1])<.5*b.size;let i=k,j=k;while(same(l[i-1]))i--;while(same(l[j+1]))j++;return l.slice(i,j+1)}
const pdfCursorSay=()=>pdfCursorLine().map(b=>b.node.data).join('').trim();
async function pdfCursorTo(i,end){const n=Pv.doc.pages.length;for(;i>=0&&i<n;i+=end?-1:1){await pdfTextGet(i);pdfTextPlace(i);const l=pdfNodes(i);if(l.length)return end?{node:l.at(-1).node,at:l.at(-1).n}:{node:l[0].node,at:0}}return null}
async function pdfCursorMove(key,word,pick){const c=Pv.caret,r=pdfCursorBit();if(!r)return pdfCursorOff();const {l}=r;let {k}=r,at=c.at,to=null,say='',b=l[k];const W=/[\p{L}\p{N}\p{M}_'’]/u,keep=c.x;c.x=null;
 // Una lettera avanti o indietro, saltando gli spazi invisibili in fondo ai pezzetti.
 const next=()=>{if(at<b.node.length){at++;return b.node.data[at-1]}if(k+1<l.length){const br=pdfTextBlock(l[k+1].node)!==pdfTextBlock(b.node);b=l[++k];at=0;if(br)return '\n';at=1;return b.node.data[0]}return ''},prev=()=>{if(at>0){at--;return b.node.data[at]}if(k>0){const br=pdfTextBlock(l[k-1].node)!==pdfTextBlock(b.node);b=l[--k];at=b.node.length;if(br)return '\n';at--;return b.node.data[at]}return ''};
 if(key==='ArrowRight'||key==='ArrowLeft'){const go=key==='ArrowRight'?next:prev;let ch=go();if(!ch)to=await pdfCursorTo(r.i+(go===next?1:-1),go===prev);else if(word){let t=ch,save;if(go===next){while(W.test(ch)){save=[k,at];ch=go();t+=ch}if(save&&ch&&!W.test(ch)&&ch!=='\n'){while(ch&&!W.test(ch)&&ch!=='\n'){save=[k,at];ch=go();if(W.test(ch))break}}if(save&&ch){[k,at]=save;b=l[k]}say=t.trim()}else{while(ch&&!W.test(ch)){ch=go()}while(W.test(ch)){save=[k,at];t=ch+t;ch=go()}if(save){[k,at]=save;b=l[k]}say=pick?'':pdfWordAt(l,k,at)}}else say=ch===' '?'spazio':ch==='\n'?'a capo':ch}
 else if(key==='Home'||key==='End'){const g=pdfCursorLine(),e=key==='Home'?g[0]:g.at(-1);to={node:e.node,at:key==='Home'?0:e.n};say=key==='Home'?'inizio riga':'fine riga'}
 else{const d=key==='ArrowDown'?1:-1,p=l[k],a=pdfBitX(p,at)-p.x0,x=keep||[p.o[0]+p.u[0]*a,p.o[1]+p.u[1]*a];let best=null,least=Infinity;for(const q of l){const dy=((q.o[0]-p.o[0])*p.v[0]+(q.o[1]-p.o[1])*p.v[1])*d;if(dy<.5*Math.min(p.size,q.size))continue;const z=(x[0]-q.o[0])*q.u[0]+(x[1]-q.o[1])*q.u[1],far=Math.max(0,-z,z-q.w)*.5+dy;if(far<least){least=far;best=[q,z+q.x0]}}
  if(best)to={node:best[0].node,at:pdfBitAt(...best)};else to=await pdfCursorTo(r.i+d,d<0);c.x=best?x:null;say=null}
 if(Pv.caret!==c)return;if(!to&&key[0]==='A'&&!(key==='ArrowRight'||key==='ArrowLeft')||to===null&&!say&&k===r.k&&at===c.at){announce(key==='ArrowRight'||key==='ArrowDown'?'Fine del testo':'Inizio del testo');return}
 c.node=to?to.node:b.node;c.at=to?to.at:at;const s=getSelection(),was=pick?pdfSelected():'';if(pick&&s.rangeCount)s.extend(c.node,c.at);else s.collapse(c.node,c.at);pdfCursorShow();if(pdfPageOfNode(c.node)!==r.i)say=null;say??=pdfCursorSay();
 // Con Maiusc si dice solo il pezzo che entra o esce dalla scelta.
 const lg=c.node.parentElement?.closest('[lang]')?.lang;
 if(pick){const now=pdfSelected(),n=was.length,m=now.length,grew=m>=n,[big,small]=grew?[now,was]:[was,now],bit=(big.startsWith(small)?big.slice(small.length):big.endsWith(small)?big.slice(0,big.length-small.length):big).slice(0,200);announce(m?(bit||'niente')+(grew?', scelto':', tolto dalla scelta'):'niente scelto',lg,bit.trim())}else if(!say||PDF_CARET_SAY.has(say))announce(say||'spazio');else announce(say,lg,say)}
const PDF_CARET_SAY=new Set(['spazio','a capo','inizio riga','fine riga','Fine del testo','Inizio del testo']);
function pdfWordAt(l,k,at){let t=l[k].node.data.slice(at);for(let i=k+1;i<l.length&&/^[^\s]*$/.test(t);i++)t+=l[i].node.data;return t.trim().split(/\s/)[0]}
// I passi si fanno uno dopo l'altro anche se i tasti arrivano in fretta.
// Di parola in parola: Opzione+frecce sul Mac, Ctrl+frecce altrove; Cmd+frecce sul Mac vanno a inizio e fine riga.
$('pdfScroll').addEventListener('keydown',e=>{if(!Pv.caret||(MAC?e.ctrlKey:e.altKey||e.metaKey))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();pdfCursorOff();announce('Cursore tolto');return}if(!/^(Arrow|Home$|End$)/.test(e.key))return;e.preventDefault();e.stopImmediatePropagation();const line=MAC&&e.metaKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight'),key=line?(e.key==='ArrowLeft'?'Home':'End'):e.key,word=MAC?e.altKey:e.ctrlKey,pick=e.shiftKey;Pv.step=(Pv.step||Promise.resolve()).then(()=>Pv.caret&&pdfCursorMove(key,word,pick)).catch(x=>{if(!pdfStopped(x))console.error(x)})},true);
// Intorno a ciò che ha il focus dentro il testo: un riquadro che prende tutti i suoi pezzetti.
$('pdfPages').addEventListener('focusin',e=>{const el=e.target,top=el.closest('.pdf-text');document.querySelector('.pdf-ring')?.remove();if(!top||!el.matches(':focus-visible')||el.matches('.pdf-box'))return;const i=Pv.boxes.indexOf(top.parentNode),t=Pv.texts.get(i);if(!t)return;pdfTextPlace(i);let B=[Infinity,Infinity,-Infinity,-Infinity];for(const b of t.bits)if(el.contains(b.span))for(const [x,y] of [[0,-.95],[b.w,-.95],[0,.3],[b.w,.3]]){const X=b.o[0]+b.u[0]*x+b.v[0]*y*b.size,Y=b.o[1]+b.u[1]*x+b.v[1]*y*b.size;B=[Math.min(B[0],X),Math.min(B[1],Y),Math.max(B[2],X),Math.max(B[3],Y)]}
 if(B[0]===Infinity)return;const r=document.createElement('div'),p=3/pdfPx();r.className='pdf-ring';r.setAttribute('aria-hidden','true');pdfBoxAt(r,[B[0]-p,B[1]-p,B[2]+p,B[3]+p]);top.append(r)});
$('pdfPages').addEventListener('focusout',()=>document.querySelector('.pdf-ring')?.remove());
// Copie senza scegliere.
async function pdfCopyText(text,done){if(!text){toast('Qui non c’è testo da copiare');return}try{await navigator.clipboard.writeText(text);toast(done)}catch(e){console.warn(e);toast('Il browser non ha permesso la copia')}}
async function pdfCopyPage(){const i=Pv.page,t=await pdfTextGet(i);await pdfCopyText(pdfPick(t.el),`Testo della pagina ${i+1} copiato`)}
async function pdfCopyPar(){const s=getSelection(),n=Pv.caret?.node||document.activeElement.closest?.('.pdf-text *')||(s.rangeCount&&$('pdfPages').contains(s.focusNode)?s.focusNode:null),b=n&&pdfTextBlock(n);if(!b){toast('Metti il cursore nel testo (F7) o vai su un titolo, poi copia il paragrafo');return}await pdfCopyText(pdfPick(b),'Paragrafo copiato')}
// Bozza: il file una volta per documento, la vista (pagina, zoom, rotazione) a ogni cambio. Un file oltre PDF_DRAFT.max, o che il browser non riesce a tenere, non entra e lo si dice.
const PDF_DRAFT={max:100*2**20};
function pdfPersistSoon(){if(!Pv.doc||!db)return;clearTimeout(Pv.dt);Pv.dt=setTimeout(()=>{Pv.dt=0;Pv.draft=pdfPersist()},600)}
async function pdfPersist(){const {doc}=Pv;if(!doc||!db)return;
 try{if(Pv.kept!==doc){Pv.kept=doc;Pv.lost=Pv.bytes.length>PDF_DRAFT.max?'big':'';if(!Pv.lost)try{await storeCall(db,'readwrite',st=>st.put({bytes:new Blob([Pv.bytes],{type:'application/pdf'}),name:Pv.name+'.pdf'},'pdf-file'))}catch(e){Pv.lost='room'}
   if(Pv.lost){await storeCall(db,'readwrite',st=>{st.delete('pdf-file');return st.delete('pdf')}).catch(()=>{});toast(Pv.lost==='big'?`${Pv.name}.pdf è troppo grande per la bozza: se ricarichi la pagina andrà riaperto`:`Spazio esaurito: ${Pv.name}.pdf non è stato conservato nella bozza`)}}
  if(Pv.doc!==doc)return;if(!Pv.lost)await storeCall(db,'readwrite',st=>st.put({page:Pv.page,zoom:Pv.zoom,fit:Pv.fit,turn:Pv.turn,name:Pv.name},'pdf'));
  if(isPdf())$('saveState').textContent=(Pv.lost?'Bozza salvata senza il PDF alle ':'Bozza salvata alle ')+new Date().toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}
 catch(e){draftFailed('Bozza del PDF non salvata')}}
// All'avvio si riapre il PDF della bozza, in sottofondo: l'app aperta resta quella di prima. Con una password la si chiede di nuovo,
// quando si passa a PDF; con Esc il file non resta nella bozza. Una bozza rovinata si ignora.
async function pdfRestore(){if(!db)return;let f,v;try{f=await storeCall(db,'readonly',st=>st.get('pdf-file'));v=await storeCall(db,'readonly',st=>st.get('pdf'))}catch(e){return}if(!(f?.bytes instanceof Blob)||typeof f.name!=='string')return;Pv.view=v;
 if(!await pdfOpenFile(new File([f.bytes],f.name),{quiet:true,keep:true}))return;pdfRestoreView()}
function pdfRestoreView(){const v=Pv.view;Pv.view=null;if(typeof v?.name==='string'&&v.name.trim()&&Pv.doc){Pv.name=pdfTame(v.name).trim().slice(0,200);if(isPdf()){$('docTitle').value=Pv.name;updateTitle()}}Pv.kept=Pv.doc;const n=Pv.doc.pages.length,ok=x=>Number.isFinite(x);if(!v||typeof v!=='object')return;
 if([90,180,270].includes(v.turn))pdfRotate(v.turn);if(v.fit==='width'||v.fit==='page')pdfZoom(v.fit);else if(ok(v.zoom)&&v.zoom>0&&v.zoom<=8&&!v.fit)pdfZoom(v.zoom);if(Number.isInteger(v.page)&&v.page>0&&v.page<n)pdfGoTo(v.page)}
// Stampa: ogni pagina diventa un'immagine a PDF_DPI punti per pollice, una alla volta, su un foglio delle sue misure. Oltre 50 pagine si sceglie prima l'intervallo.
const PDF_DPI=200;
// Le pagine si stampano come sono nel PDF (la rotazione della vista non conta), entro un tetto di punti per volta:
// oltre, la memoria del browser non basta. Le immagini si caricano una alla volta e si decodificano solo stampando.
const PDF_PRINT_MAX=4e8;
async function pdfPrint(){const {doc}=Pv,n=doc.pages.length,k=PDF_DPI/72,dots=i=>{const v=pdfViewport(doc.pages[i],k,true,0);return Math.ceil(v.w)*Math.ceil(v.h)},fits=(a,b)=>{let t=0;for(let i=a;i<=b;i++)if((t+=dots(i))>PDF_PRINT_MAX)return i-1;return b};let from=0,to=n-1;const most=fits(0,n-1);
 if(n>50||most<n-1){const v=await pdfModal('Stampa',`<p>Il documento ha ${pdfPagesSay(n)}. Quali pagine vuoi stampare?${most<n-1?` Al massimo ${most+1} pagine come queste per volta: il resto si stampa dopo.`:''}</p>`,[{id:'from',label:'Dalla pagina',type:'number',value:1,min:1,max:n},{id:'to',label:'Alla pagina',type:'number',value:most+1,min:1,max:n}],'Prepara la stampa',{validate:v=>{const a=Math.round(dlgNum(v.from))-1,b=Math.round(dlgNum(v.to))-1;return b<a?{msg:'L’ultima pagina deve venire dopo la prima.',field:'to'}:fits(a,b)<b?{msg:`Troppe pagine per una stampa: al massimo fino alla pagina ${fits(a,b)+1}.`,field:'to'}:null}});if(!v)return;from=Math.round(dlgNum(v.from))-1;to=Math.round(dlgNum(v.to))-1}
 const all=to-from+1,stop=new AbortController(),box=$('pdfPrint'),css=$('pdfPrintCss'),urls=[],sizes=new Map(),bad=[];let close=null,done=false;
 const shut=()=>{for(const u of urls)URL.revokeObjectURL(u);box.replaceChildren();css.textContent=''};shut();
 pdfModal('Preparo la stampa',`<p id="pdfPrintSay">Pagina 1 di ${all}</p><progress id="pdfPrintBar" max="${all}" value="0" aria-label="Pagine pronte"></progress>`,[],'Annulla',{noCancel:true,onOpen:(p,f)=>{close=f}}).then(v=>{if(!done)stop.abort()});
 announce(`Preparo la stampa di ${pdfPagesSay(all)}. Esc per annullare`);
 try{for(let i=from;i<=to&&!stop.signal.aborted;i++){const pt=pdfViewport(doc.pages[i],1,false,0),v=pdfViewport(doc.pages[i],k,true,0),c=pdfCanvas(Math.max(1,Math.ceil(v.w)),Math.max(1,Math.ceil(v.h)),k),x=c.getContext('2d');
   // Senza tela (memoria finita) il foglio resta bianco e lo si dice; le altre pagine si stampano.
   if(x){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height)}
   try{if(!x)throw pdfError('tela-mancante','Il browser non ha dato lo spazio per disegnare');await pdfRender(doc,i,x,{scale:k,turn:0,signal:stop.signal})}catch(e){if(stop.signal.aborted)break;if(!e.code)console.warn(e);bad.push(i+1)}
   const blob=x?await new Promise(r=>c.toBlob(r)):new Blob([],{type:'image/png'});c.width=c.height=0;if(stop.signal.aborted||!blob)break;const u=URL.createObjectURL(blob);urls.push(u);
   const key=`${+pt.w.toFixed(2)}pt ${+pt.h.toFixed(2)}pt`;if(!sizes.has(key))sizes.set(key,'pdfp'+sizes.size);const d=document.createElement('div'),img=new Image();d.className='pdf-pp';d.style.cssText=`page:${sizes.get(key)};width:${key.split(' ')[0]};height:${key.split(' ')[1]}`;img.alt='';img.decoding='async';img.src=u;d.append(img);box.append(d);await new Promise(r=>{if(img.complete)r();else img.onload=img.onerror=r});
   const j=i-from+1;if($('pdfPrintBar')){$('pdfPrintBar').value=j;$('pdfPrintSay').textContent=`Pagina ${Math.min(j+1,all)} di ${all}`}await pdfYield()}
  if(stop.signal.aborted){shut();announce('Stampa annullata');return}
  css.textContent=[...sizes].map(([s,n])=>`@page ${n}{size:${s};margin:0}`).join('');done=true;close?.('fatto');
  if(bad.length){const say=`${bad.length>1?'Le pagine':'La pagina'} ${pdfRanges(bad)} non si ${bad.length>1?'possono':'può'} disegnare: in stampa ${bad.length>1?'escono bianche':'esce bianca'}`;toast(say);announce(say)}window.print()}
 catch(e){shut();if(!e.code)console.error(e);toast('La stampa non è riuscita')}}
addEventListener('afterprint',()=>{if(!$('pdfPrint').childElementCount)return;for(const m of $('pdfPrint').querySelectorAll('img'))URL.revokeObjectURL(m.src);$('pdfPrint').replaceChildren();$('pdfPrintCss').textContent=''});
// Chiude il documento e lo toglie dalla bozza: su un computer condiviso non resta niente.
function pdfForget(say){Pv.later=null;Pv.kept=null;if(db)storeCall(db,'readwrite',st=>{st.delete('pdf-file');return st.delete('pdf')}).catch(()=>{});if(say)toast(say)}
function pdfClose(){const name=Pv.name;Pv.seq++;Pv.opening?.abort();Pv.shut?.(null);pdfHalt();Pv.caret=null;closeFind(false);pdfLeave();clearTimeout(Pv.rest);clearTimeout(Pv.dt);pdfGrabOff();pdfBlank();Pv.doc?.close();$('pdfPages').replaceChildren();Object.assign(Pv,{boxes:[],bands:null,later:null,warnAt:-1,doc:null,bytes:null,name:'',ready:false,facts:[],wait:new Map(),notes:{},trail:[],search:undefined});Pv.texts.clear();pdfMarksSet([],'');pdfListReset(PDF_THUMBS);pdfForget();refreshToggles();if(isPdf()){$('docTitle').value='';updateTitle();pdfShow();pdfFocus()}announce(`${name}.pdf chiuso: non resta nella bozza`)}
function pdfCopy(){if(Pv.doc){download(new Blob([Pv.bytes],{type:'application/pdf'}),extName(Pv.name,'pdf'),'application/pdf');toast('Copia del PDF scaricata')}else toast('Apri prima un PDF')}
// I comandi che vogliono un documento lo dicono, se non c'è.
const pdfNeed=f=>async()=>{if(!Pv.doc)return toast('Apri prima un PDF');pdfHalt();try{await f()}catch(e){if(!pdfStopped(e))throw e}};
const PDF_ACTIONS={open:()=>$('fileInput').click(),find:()=>openFind(),findNext:()=>stepFind(1),findPrev:()=>stepFind(-1),pdCopy:pdfCopy,...Object.fromEntries(Object.entries({pdClose:pdfClose,pdNext:()=>pdfStep(1),pdPrev:()=>pdfStep(-1),pdFirst:()=>{pdfGoTo(0);pdfPageSay()},pdLast:()=>{pdfGoTo(Pv.doc.pages.length-1);pdfPageSay()},pdGoto:pdfAsk,
 pdFitWidth:()=>{pdfZoom('width');pdfZoomSay()},pdFitPage:()=>{pdfZoom('page');pdfZoomSay()},zoomUp:()=>pdfZoomBy(1),zoomDown:()=>pdfZoomBy(-1),zoomReset:()=>{pdfZoom(1);pdfZoomSay()},pdBack:pdfBack,pdSide:()=>paneToggle('pdSidePane'),pdCursor:pdfCursor,pdSelAll:()=>{getSelection().selectAllChildren($('pdfPages'));announce('Scelto tutto il testo')},pdCopyPage:pdfCopyPage,pdCopyPar:pdfCopyPar,pdDescribe:pdfDescribe,print:pdfPrint,pdInfo:pdfProps,pdWarnings:pdfWarnings,pdOverview:pdfOverview,pdNextHeading:()=>pdfHead(1),pdPrevHeading:()=>pdfHead(-1),pdTurnRight:()=>pdfRotate(90),pdTurnLeft:()=>pdfRotate(-90)}).map(([k,f])=>[k,pdfNeed(f)]))};
$('pdfOpenBtn').onclick=()=>runCommand('open');
$('pdfBar').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b)runCommand(b.dataset.action)});
const pdfFileDetails=dd=>Pv.doc?dd('Nome',Pv.name)+dd('Tipo','Documento PDF')+dd('Contenuto',pdfPagesSay(Pv.doc.pages.length)):dd('Documento','Nessun PDF aperto');
