// App PDF: il documento aperto, le pagine a schermo e i comandi. Si tiene aperto un documento alla volta.
// Pv.seq cresce a ogni apertura: ciò che arriva con un numero vecchio si butta.
// shown: le pagine che hanno una tela. texts: quelle con il testo già letto. hold: il punto al centro della vista. job: il disegno in corso. notes: gli avvisi di ogni pagina.
const Pv={doc:null,bytes:null,name:'',page:0,seq:0,ready:false,opening:null,zoom:1,fit:'auto',turn:0,hold:null,mark:'',shown:new Map(),texts:new Map(),reading:false,textStop:null,notes:{},job:null,pumping:false,timer:0,since:0};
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
function pdfSet(doc,bytes,name){pdfLeave();Pv.doc?.close();$('pdfPages').replaceChildren();
 Object.assign(Pv,{doc,bytes,name,page:0,ready:false,zoom:1,fit:'auto',turn:0,hold:null,notes:{}});Pv.shown.clear();Pv.texts.clear();pdfBuild();
 if(isPdf()){$('docTitle').value=name;updateTitle();pdfShow();pdfFocus();announce(pdfSummary())}else setMode('pdf')}
const pdfSummary=()=>Pv.doc?`${Pv.name}, ${pdfPagesSay(Pv.doc.pages.length)}`:'apri un documento';
function pdfShow(){$('pdfStart').hidden=!!Pv.doc;$('pdfWork').hidden=!Pv.doc;$('pdfStats').textContent=Pv.doc?pdfPagesSay(Pv.doc.pages.length):'';if(Pv.doc)pdfLayout(Pv.hold)}
function pdfLeave(){clearTimeout(Pv.timer);Pv.timer=0;Pv.job?.stop.abort();Pv.textStop?.abort()}
function pdfFocus(){(Pv.doc?$('pdfScroll'):$('pdfOpenBtn')).focus({preventScroll:true})}

// Le pagine stanno una sotto l'altra, ognuna con le sue misure fin dall'apertura: --w e --h in punti, --pz i pixel per punto.
// La tela c'è solo per quelle in vista e una prima e una dopo. Al 100% un pollice è lungo 96 pixel.
const PDF_AREA=16e6,PDF_ROOM=8e7,PDF_STEPS=[.25,.33,.5,.67,.75,.9,1,1.1,1.25,1.5,1.75,2,2.5,3,4];
const pdfPx=()=>Pv.zoom*4/3;
const pdfBoxOf=i=>$('pdfPages').children[i];
const pdfView=(i,k=pdfPx())=>pdfViewport(Pv.doc.pages[i],k,false,Pv.turn);
// I browser non fanno elementi alti più di tanto (da 18 a 33 milioni di pixel): con moltissime pagine lo zoom si ferma prima, così l'ultima resta raggiungibile.
function pdfMaxZoom(high){const el=document.createElement('div');el.style.cssText='position:absolute;visibility:hidden;width:1px;height:1e9px';$('pdfScroll').append(el);const max=el.offsetHeight||17e6;el.remove();return pdfClamp((max*.98-16*Pv.doc.pages.length)/(high*4/3),.05,8)}
function pdfBuild(){const all=document.createDocumentFragment();let wide=0,high=0;Pv.doc.pages.forEach(p=>{const v=pdfViewport(p,1,false);wide+=v.w;high+=v.h;const el=document.createElement('div');el.className='pdf-page';el.style.setProperty('--w',v.w);el.style.setProperty('--h',v.h);all.append(el)});$('pdfPages').append(all);Pv.tall=Math.max(wide,high);Pv.max=0;$('pdfPageNo').value=1;$('pdfPageOf').textContent='di '+Pv.doc.pages.length.toLocaleString('it-IT')}
// Quale pagina sta all'altezza y del documento: l'ultima che comincia prima.
function pdfPageAt(y){const l=$('pdfPages').children;let a=0,b=l.length-1;while(a<b){const m=(a+b+1)>>1;if(l[m].offsetTop<=y)a=m;else b=m-1}return a}
function pdfVisible(){const s=$('pdfScroll'),y=s.scrollTop,end=y+s.clientHeight,l=$('pdfPages').children;let first=pdfPageAt(y),last=first;if(l[first].offsetTop+l[first].offsetHeight<=y&&first<l.length-1)last=++first;while(last<l.length-1&&l[last+1].offsetTop<end)last++;return {first,last}}
// Un punto della vista ricordato come punto del PDF: dopo un cambio di misura lo si rimette dov'era.
function pdfHold(x,y){const s=$('pdfScroll');x??=s.clientWidth/2;y??=s.clientHeight/2;const i=pdfPageAt(s.scrollTop+y),el=pdfBoxOf(i),v=pdfView(i),px=s.scrollLeft+x-el.offsetLeft,py=s.scrollTop+y-el.offsetTop,cx=pdfClamp(px,0,v.w),cy=pdfClamp(py,0,v.h),q=pdfInverse(v.matrix);return {i,x,y,ex:px-cx,ey:py-cy,at:[q[0]*cx+q[2]*cy+q[4],q[1]*cx+q[3]*cy+q[5]]}}
function pdfPut({i,x,y,ex,ey,at}){const s=$('pdfScroll'),el=pdfBoxOf(i),m=pdfView(i).matrix;s.scrollTop=el.offsetTop+m[1]*at[0]+m[3]*at[1]+m[5]+ey-y;s.scrollLeft=el.offsetLeft+m[0]*at[0]+m[2]*at[1]+m[4]+ex-x}
// Il punto al centro. Finché non si scorre resta quello di prima: così ingrandire e tornare indietro, o girare e rigirare, riporta esattamente dov'era.
const pdfMark=()=>$('pdfScroll').scrollLeft+' '+$('pdfScroll').scrollTop;
const pdfCentre=()=>Pv.hold&&Pv.mark===pdfMark()?Pv.hold:pdfHold();
function pdfFitZoom(){const s=$('pdfScroll'),v=pdfView(Pv.page,4/3),w=(s.clientWidth-24)/v.w,h=(s.clientHeight-24)/v.h;return pdfClamp(Pv.fit==='page'?Math.min(w,h):Pv.fit==='width'?w:Math.min(1,w),.05,8)}
// Rifà le misure e rimette in vista il punto hold (di norma quello al centro).
function pdfLayout(hold){const s=$('pdfScroll'),P=$('pdfPages');if(!isPdf()||!Pv.doc||!s.clientHeight)return;const mid=hold&&hold===Pv.hold;if(mid)hold={...hold,x:s.clientWidth/2,y:s.clientHeight/2};
 Pv.max||=pdfMaxZoom(Pv.tall);Pv.zoom=Math.min(Pv.fit?pdfFitZoom():Pv.zoom,Pv.max);const k=pdfPx();P.style.setProperty('--pz',k);P.classList.toggle('turned',Pv.turn%180!==0);
 for(const e of Pv.shown.values())for(const t of [e,e.det])if(t?.c)pdfSize(t,k);for(const i of Pv.texts.keys())pdfTextPlace(i);
 if(hold){pdfPut(hold);if(mid){Pv.hold=hold;Pv.mark=pdfMark()}}$('pdfZoomInfo').textContent=Math.round(Pv.zoom*100)+'%';pdfSync();pdfSoon(Pv.ready?120:0)}
const pdfSize=(t,k)=>{const r=k/t.k;Object.assign(t.c.style,{width:t.c.width*r+'px',height:t.c.height*r+'px',left:(t.x||0)*r+'px',top:(t.y||0)*r+'px'})};
// La pagina corrente è quella che si vede di più; a parità resta quella di prima.
function pdfSync(){const s=$('pdfScroll'),{first,last}=pdfVisible(),y=s.scrollTop,H=s.clientHeight,part=i=>{const el=pdfBoxOf(i);if(!el)return 0;const a=el.offsetTop,h=el.offsetHeight;return Math.max(0,Math.min(a+h,y+H)-Math.max(a,y))/Math.max(1,Math.min(h,H))};
 let best=Pv.page,most=part(best)+.01;for(let i=first;i<=last;i++){const p=part(i);if(p>most){most=p;best=i}}Pv.page=best;Pv.hold=pdfCentre();Pv.mark=pdfMark();if(document.activeElement!==$('pdfPageNo'))$('pdfPageNo').value=best+1}

// Che cosa resta da disegnare, dal più urgente: pagine in vista, loro riquadri nitidi, pagina dopo, pagina prima. Intanto si liberano le tele che non servono più.
function pdfPlan(){const s=$('pdfScroll'),dpr=devicePixelRatio||1,k=pdfPx()*dpr,{first,last}=pdfVisible(),seen=[],close=[],fine=[],near=[],keep=new Set(),n=Pv.doc.pages.length;let room=PDF_ROOM;
 for(let i=first;i<=last;i++)seen.push(i);seen.sort((a,b)=>Math.abs(a-Pv.page)-Math.abs(b-Pv.page));if(last+1<n)seen.push(last+1);if(first)seen.push(first-1);
 for(const i of seen){const v=pdfView(i,k),big=v.w*v.h>PDF_AREA||v.w>16384||v.h>16384,r=big?Math.min(1,Math.sqrt(4e6/(v.w*v.h)),4096/v.w,4096/v.h):1,w=Math.ceil(v.w*r)||1,h=Math.ceil(v.h*r)||1,e=Pv.shown.get(i),inside=i>=first&&i<=last;if(w*h>room)break;room-=w*h;keep.add(i);
  if(e?.k!==k*r)(inside?close:near).push({i,k:k*r,w,h,inside});
  if(!big||!inside||e?.bad){if(e?.det){pdfDrop(e.det);e.det=null}continue}
  // Pagina troppo grande per una tela sola: sotto c'è l'immagine ridotta, sopra un riquadro nitido di ciò che si vede, un po' abbondante.
  const el=pdfBoxOf(i),x0=Math.max(0,(s.scrollLeft-el.offsetLeft)*dpr),y0=Math.max(0,(s.scrollTop-el.offsetTop)*dpr),x1=Math.min(v.w,(s.scrollLeft+s.clientWidth-el.offsetLeft)*dpr),y1=Math.min(v.h,(s.scrollTop+s.clientHeight-el.offsetTop)*dpr);if(x1<=x0||y1<=y0)continue;
  const over=(x1-x0)*(y1-y0),q=Math.min(1,Math.sqrt(15e6/over),16e3/(x1-x0),16e3/(y1-y0)),m=over<7e6?.25:0,mx=(x1-x0)*m,my=(y1-y0)*m,x=Math.floor(Math.max(0,x0-mx)*q),y=Math.floor(Math.max(0,y0-my)*q),W=Math.max(1,Math.ceil(Math.min(v.w,x1+mx)*q)-x),H=Math.max(1,Math.ceil(Math.min(v.h,y1+my)*q)-y),d=e?.det;
  if(!(d&&d.k===k*q&&d.x<=x0*q+1&&d.y<=y0*q+1&&d.x+d.w>=x1*q-1&&d.y+d.h>=y1*q-1))fine.push({i,k:k*q,w:W,h:H,x,y,area:[x,y,W,H],inside})}
 for(const [i,e] of Pv.shown)if(!keep.has(i)){pdfDrop(e);pdfDrop(e.det);e.sorry?.remove();Pv.shown.delete(i)}
 return [...close,...fine,...near]}
// Una tela tolta si azzera: alcuni browser tardano a liberarne la memoria.
const pdfDrop=t=>{if(t?.c){t.c.remove();t.c.width=t.c.height=0;t.c=null}};
// Ridisegna fra ms millisecondi; mentre si scorre di continuo, comunque ogni quarto di secondo.
function pdfSoon(ms=60){const now=performance.now();Pv.since||=now;if(now-Pv.since>250)ms=0;clearTimeout(Pv.timer);Pv.timer=setTimeout(()=>{Pv.timer=0;Pv.since=0;if(!isPdf()||!Pv.doc)return;const j=Pv.job;if(j){const l=pdfPlan(),me=l.find(t=>t.i===j.i&&t.k===j.k&&!t.area===!j.area);if(!me||me.area&&me.area.join()!==j.area.join()||l[0].inside&&!me.inside)j.stop.abort()}pdfPump()},ms)}
async function pdfPump(){if(Pv.pumping)return;Pv.pumping=true;try{for(let t;isPdf()&&Pv.doc&&(t=pdfPlan()[0]);)await pdfPaint(t)}finally{Pv.pumping=false}if(isPdf()&&Pv.doc)pdfTextPump()}
async function pdfPaint(t){const {doc}=Pv,{i,k,w,h,area}=t,c=t.c=pdfCanvas(w,h,k),el=pdfBoxOf(i),old=Pv.shown.get(i);t.stop=new AbortController();Pv.job=t;c.setAttribute('aria-hidden','true');pdfSize(t,pdfPx());
 // La prima volta la pagina si vede mentre si disegna; poi resta l'immagine di prima finché non è pronta la nuova.
 if(area){c.className='det'}else if(!old?.c)el.prepend(c);
 try{const r=await pdfRender(doc,i,c.getContext('2d'),{scale:k,area:area||null,turn:Pv.turn,signal:t.stop.signal,first:true});if(Pv.doc!==doc)return;pdfSize(t,pdfPx());Pv.notes[i]=r.warnings;
  if(area){const e=Pv.shown.get(i);if(!e)return pdfDrop(t);pdfDrop(e.det);e.det=t;e.c.after(c)}else{if(old?.c)old.c.replaceWith(c);old?.sorry?.remove();pdfDrop(old);Pv.shown.set(i,{...t,det:old?.det})}}
 catch(e){pdfDrop(t);if(e.code==='interrotto'||e.code==='chiuso'||Pv.doc!==doc)return;if(!e.code)console.error(e);
  // Una pagina che non si disegna lo dice al suo posto, e non si riprova a ogni movimento.
  const sorry=document.createElement('p');sorry.className='pdf-sorry';sorry.textContent=`La pagina ${i+1} non si può disegnare.`;old?.sorry?.remove();pdfDrop(old);pdfDrop(old?.det);el.prepend(sorry);Pv.shown.set(i,{k,bad:true,sorry});Pv.notes[i]=[pdfNote('pagina-illeggibile',e.message,i)]}
 finally{if(Pv.job===t)Pv.job=null;if(Pv.doc===doc&&Pv.shown.has(Pv.page))Pv.ready=true}}

// Spostamenti. at è un punto della pagina in coordinate del PDF: senza, si va al suo inizio.
function pdfGoTo(i,at){if(!Pv.doc)return;const s=$('pdfScroll');i=pdfClamp(Math.trunc(i)||0,0,Pv.doc.pages.length-1);const el=pdfBoxOf(i),v=pdfView(i),m=v.matrix;let y=-8,x=v.w>s.clientWidth?-8:(v.w-s.clientWidth)/2;
 if(at){y=m[1]*at[0]+m[3]*at[1]+m[5]-8;const X=m[0]*at[0]+m[2]*at[1]+m[4];if(v.w>s.clientWidth)x=X-8}
 s.scrollTop=el.offsetTop+y;s.scrollLeft=el.offsetLeft+x;Pv.page=i;pdfSync();pdfSoon(0)}
const pdfPageSay=more=>announce(`Pagina ${Pv.page+1} di ${Pv.doc.pages.length}${more||''}`);
function pdfStep(d){const was=Pv.page,n=Pv.doc.pages.length;pdfGoTo(was+d);pdfPageSay(was+d<0?', la prima':was+d>=n?', l’ultima':'')}
function pdfZoom(z,hold){if(!Pv.doc)return;hold||=Pv.hold=pdfCentre();Pv.fit=typeof z==='string'?z:null;if(!Pv.fit)Pv.zoom=pdfClamp(z,Math.min(.25,Pv.zoom),4);pdfLayout(hold)}
function pdfZoomBy(d){const l=d>0?PDF_STEPS:[...PDF_STEPS].reverse(),z=l.find(v=>d>0?v>Pv.zoom*1.001:v<Pv.zoom*.999);pdfZoom(z||Pv.zoom);pdfZoomSay()}
const pdfZoomSay=()=>announce(`Zoom ${Math.round(Pv.zoom*100)}%`);
function pdfRotate(d){if(!Pv.doc)return;const h=Pv.hold=pdfCentre();Pv.turn=(Pv.turn+d+360)%360;for(const e of Pv.shown.values()){pdfDrop(e);pdfDrop(e.det);e.sorry?.remove()}Pv.shown.clear();Pv.job?.stop.abort();pdfLayout(h);announce(Pv.turn?`Vista ruotata di ${Pv.turn} gradi`:'Vista non ruotata')}
// PagGiù e PagSu: pagina dopo o prima se la pagina sta tutta nella vista, altrimenti uno schermo alla volta.
function pdfScreen(d){const s=$('pdfScroll'),was=Pv.page;if(pdfBoxOf(was).offsetHeight<=s.clientHeight){pdfStep(d);return}const y=s.scrollTop;s.scrollTop+=d*s.clientHeight*.9;if(s.scrollTop===y){pdfPageSay(d>0?', fine del documento':', inizio del documento');return}pdfSync();pdfSoon(0);if(Pv.page!==was)pdfPageSay()}
$('pdfScroll').addEventListener('scroll',()=>{if(isPdf()&&Pv.doc&&$('pdfScroll').clientHeight){pdfSync();pdfSoon()}},{passive:true});
$('pdfScroll').addEventListener('wheel',e=>{if(!e.ctrlKey||!Pv.doc)return;e.preventDefault();const b=$('pdfScroll').getBoundingClientRect();pdfZoom(Pv.zoom*Math.exp(-pdfClamp(e.deltaY*(e.deltaMode?16:1),-80,80)*.006),pdfHold(e.clientX-b.left,e.clientY-b.top))},{passive:false});
$('pdfScroll').addEventListener('keydown',e=>{if(!Pv.doc||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea'))return;const s=$('pdfScroll'),wide=s.scrollWidth>s.clientWidth+1,run={PageDown:()=>pdfScreen(1),PageUp:()=>pdfScreen(-1),Home:()=>runCommand('pdFirst'),End:()=>runCommand('pdLast'),'+':()=>runCommand('zoomUp'),'-':()=>runCommand('zoomDown'),0:()=>runCommand('pdFitPage'),...(wide?{}:{ArrowRight:()=>pdfStep(1),ArrowLeft:()=>pdfStep(-1)})}[e.key];if(run&&!e.shiftKey||run&&e.key==='+'){e.preventDefault();run()}});
new ResizeObserver(()=>pdfLayout(Pv.hold)).observe($('pdfScroll'));
// La densità dello schermo cambia anche senza che cambino le misure: una finestra spostata su un altro schermo.
addEventListener('resize',()=>{if(isPdf()&&Pv.doc)pdfSoon()});
// Numero di pagina scritto a mano: Invio ci va, Esc rinuncia.
const pdfNo=$('pdfPageNo');
function pdfAsk(){pdfNo.focus();pdfNo.select()}
pdfNo.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();pdfNo.value=Pv.page+1;pdfFocus();return}if(e.key!=='Enter')return;e.preventDefault();const n=/^\s*\d+\s*$/.test(pdfNo.value)?+pdfNo.value:0,max=Pv.doc.pages.length;if(n<1||n>max){toast(`Scrivi un numero da 1 a ${max}`);pdfNo.select();return}pdfFocus();pdfGoTo(n-1);pdfPageSay()});
pdfNo.addEventListener('blur',()=>{if(Pv.doc)pdfNo.value=Pv.page+1});

// Testo sopra le pagine: elementi veri, nell'ordine di lettura, trasparenti e posati sulle lettere disegnate. Servono a chi seleziona, a chi cerca e allo screen reader.
// Lo strato è in punti del PDF: lo zoom e la rotazione cambiano solo la sua matrice. Ogni pezzetto (bit) è uno <span> di poche parole, stirato alla larghezza vera.
async function pdfTextPump(){if(Pv.reading)return;Pv.reading=true;const {doc}=Pv;try{for(let i;Pv.doc===doc&&isPdf()&&(i=pdfTextNext())!==undefined;){const stop=Pv.textStop=new AbortController();let read;
   try{read=await pdfRead(doc,i,{signal:stop.signal})}catch(e){if(e.code==='interrotto'||e.code==='chiuso')break;if(!e.code)console.error(e);read={order:'dedotto',lang:'',blocks:[],unreadable:true,warnings:[]}}
   if(Pv.doc!==doc)break;const t=pdfTextMake(read);Pv.texts.set(i,t);pdfBoxOf(i).append(t.el);pdfTextPlace(i)}}
 finally{Pv.reading=false;if(Pv.doc&&Pv.doc!==doc)pdfTextPump()}}
// Le pagine in vista e quelle vicine.
function pdfTextNext(){const {first,last}=pdfVisible(),n=Pv.doc.pages.length;for(let i=first;i<=last;i++)if(!Pv.texts.has(i))return i;for(const i of [last+1,first-1])if(i>=0&&i<n&&!Pv.texts.has(i))return i}
// Oltre questo numero di pezzetti una pagina tiene il testo senza posizioni: si legge e si cerca, ma non si sceglie col mouse. Nessuna pagina vera ci arriva.
const PDF_BITS=20000;
function pdfTextMake(read){const el=document.createElement('div'),bits=[],make=(tag,role)=>{const e=document.createElement(tag);if(role)e.setAttribute('role',role);return e};el.className='pdf-text';if(read.lang)el.lang=read.lang;let list=null,left=PDF_BITS;
 const fill=(e,b)=>{for(let i=0;i<b.runs.length;i++){if(left<=0){e.append(b.runs.slice(i).map(r=>r.text).join(''));break}const r=b.runs[i];let to=e;if(r.title||r.lang){to=make(r.title?'abbr':'span');if(r.title)to.title=r.title;if(r.lang)to.lang=r.lang;e.append(to)}
   const {t,text}=r;if(!t){to.append(text);continue}
   // Con le posizioni di ogni lettera la riga si divide in pezzetti di poche parole, così le lettere trasparenti restano vicine a quelle vere.
   const exact=t.steps&&t.text.slice(r.from,r.to)===text.trimEnd(),parts=exact?text.match(/[^]{1,16}\S*\s*|[^]+/g)||[]:text?[text]:[];let at=r.from;for(const s of parts){left--;const span=make('span');span.className='b';span.append(s);to.append(span);bits.push({span,node:span.firstChild,t,from:exact?at:-1,n:s.trimEnd().length||s.length});at+=s.length}}
  return e};
 for(let i=0;i<read.blocks.length;i++){const b=read.blocks[i];if(left--<=0){const e=make('p');e.className='say';e.textContent=read.blocks.slice(i).map(b=>b.text||b.alt||'').join('\n');el.append(e);break}if(b.kind!=='li')list=null;let e;if(b.kind==='table'){e=make('table','table');for(const r of b.rows){const tr=make('tr','row');for(const c of r)tr.append(fill(make('td',c.head?'columnheader':'cell'),c));e.append(tr)}}
  else if(b.kind==='figure'){e=make('div','img');e.setAttribute('aria-label',b.alt);e.className='say'}
  else if(b.kind==='field'||b.kind==='note'){e=make('p');e.className='say';e.textContent=(b.kind==='field'?b.alt:'Nota'+(b.alt?' di '+b.alt:''))+': '+b.text}
  else if(b.kind==='li'){if(!list)el.append(list=make('ul','list'));list.append(fill(make('li','listitem'),b));continue}
  else e=fill(make(b.kind),b);el.append(e)}
 return {read,el,bits,placed:false}}
const pdfRuler=()=>{const c=Pv.ruler??=document.createElement('canvas').getContext('2d');c.font='10px sans-serif';return c};
function pdfTextPlace(i){const t=Pv.texts.get(i);if(!t)return;const m=pdfView(i).matrix;t.el.style.transform=`matrix(${m.join()})`;if(t.placed)return;t.placed=true;const c=pdfRuler();
 for(const b of t.bits){const {t:{matrix:M,steps:s,width,vertical},from,n}=b;let x0=0,x1=width;if(from>=0){x0=Infinity;x1=-Infinity;for(let j=2*from;j<2*(from+n);j++){if(s[j]<x0)x0=s[j];if(s[j]>x1)x1=s[j]}}
  // u: la direzione della riga; v: verso il basso delle lettere. Il verticale giapponese scende, e la linea di base sta al centro.
  const h=Math.hypot(M[2],M[3])||1,u=vertical?[-M[2]/h,-M[3]/h]:[M[0],M[1]].map(x=>x/(Math.hypot(M[0],M[1])||1)),v=vertical?[-u[1]*-1,u[0]*-1]:[-M[2]/h,-M[3]/h],size=h,w=c.measureText(b.node.data.trimEnd()||' ').width||1,k=(x1-x0)/w||.01,o=[M[4]+u[0]*x0,M[5]+u[1]*x0];
  Object.assign(b,{u,v,size,o,x0,w:x1-x0});const up=vertical?5:8.5,q=size/10;b.span.style.transform=`matrix(${[u[0]*k,u[1]*k,v[0]*q,v[1]*q,o[0]-v[0]*q*up,o[1]-v[1]*q*up].map(x=>+x.toFixed(4)).join()})`}}

// Selezione con il mouse: il punto del testo più vicino si trova con le posizioni vere delle lettere, non con quelle del browser.
function pdfCaret(X,Y){const s=$('pdfScroll'),r=s.getBoundingClientRect(),i=pdfPageAt(s.scrollTop+Y-r.top),q=pdfInverse(pdfView(i).matrix),b=pdfBoxOf(i).getBoundingClientRect(),x=X-b.left,y=Y-b.top,p=[q[0]*x+q[2]*y+q[4],q[1]*x+q[3]*y+q[5]];let best=null,least=Infinity;
 for(const t of Pv.texts.get(i)?.bits||[]){if(!t.u)continue;const dx=p[0]-t.o[0],dy=p[1]-t.o[1],a=dx*t.u[0]+dy*t.u[1],c=dx*t.v[0]+dy*t.v[1],far=Math.max(0,-a,a-t.w)+3*Math.max(0,c-.3*t.size,-c-.9*t.size);if(far<least){least=far;best=[t,a+t.x0]}}
 if(!best)return null;const [t,a]=best;let at=0;if(t.from<0)at=Math.round(pdfClamp((a-t.x0)/(t.w||1),0,1)*t.n);else{const st=t.t.steps;let near=Infinity;for(let j=0;j<t.n;j++){const k=2*(t.from+j),m=(st[k]+st[k+1])/2,d=Math.abs(a-m);if(d<near){near=d;const back=j+1<t.n?st[k+2]<st[k]:j>0&&st[k]<st[k-2];at=j+(a>m!==back?1:0)}}}
 return {node:t.node,at}}
const pdfTextBlock=n=>(n.nodeType===3?n.parentElement:n).closest('p,h1,h2,h3,h4,h5,h6,li,td');
$('pdfPages').addEventListener('pointerdown',e=>{Pv.touch=e.pointerType==='touch'});
$('pdfPages').addEventListener('mousedown',e=>{if(e.button||Pv.touch||e.target.closest('a,button,input'))return;const c=pdfCaret(e.clientX,e.clientY);if(!c)return;const sel=getSelection(),s=$('pdfScroll');e.preventDefault();s.focus({preventScroll:true});
 if(e.detail>1){pdfPickMore(c,e.detail>2);return}
 if(e.shiftKey&&sel.anchorNode&&$('pdfPages').contains(sel.anchorNode))sel.extend(c.node,c.at);else sel.collapse(c.node,c.at);
 let X=e.clientX,Y=e.clientY,timer=0;const move=()=>{const c=pdfCaret(X,Y);if(c)sel.extend(c.node,c.at)},on=e=>{X=e.clientX;Y=e.clientY;move()},end=()=>{clearInterval(timer);removeEventListener('mousemove',on);removeEventListener('mouseup',end)};
 // Vicino ai bordi la vista scorre da sola.
 timer=setInterval(()=>{const r=s.getBoundingClientRect(),d=Y<r.top+20?Y-r.top-20:Y>r.bottom-20?Y-r.bottom+20:0;if(d){s.scrollTop+=d*.6;move()}},40);addEventListener('mousemove',on);addEventListener('mouseup',end)});
// Due clic scelgono la parola, tre il paragrafo.
function pdfPickMore(c,all){const sel=getSelection();if(all){const b=pdfTextBlock(c.node);if(b)sel.selectAllChildren(b);return}const t=c.node.data,w=/[\p{L}\p{N}\p{M}_'’]/u;let a=c.at,b=c.at;while(a&&w.test(t[a-1]))a--;while(b<t.length&&w.test(t[b]))b++;if(a===b)b=Math.min(t.length,b+1);sel.setBaseAndExtent(c.node,a,c.node,b)}
// Il testo selezionato, con un a capo fra i paragrafi e una tabulazione fra le celle.
function pdfSelected(){const sel=getSelection();if(!sel.rangeCount||sel.isCollapsed)return '';const g=sel.getRangeAt(0),top=$('pdfPages');if(!g.intersectsNode(top))return '';const w=document.createTreeWalker(top,4,{acceptNode:n=>g.intersectsNode(n)?1:2});let out='',was=null;
 while(w.nextNode()){const n=w.currentNode,b=pdfTextBlock(n);if(!b)continue;const s=n.data.slice(n===g.startContainer?g.startOffset:0,n===g.endContainer?g.endOffset:undefined);if(!s)continue;if(was&&b!==was)out=out.trimEnd()+(b.parentNode===was.parentNode&&b.tagName==='TD'?'\t':'\n');out+=s;was=b}return out.trimEnd()}
document.addEventListener('copy',e=>{if(!isPdf()||overlayOpen()||/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName))return;const t=pdfSelected();if(!t)return;e.preventDefault();e.clipboardData.setData('text/plain',t)});
function pdfCopy(){if(Pv.doc){download(new Blob([Pv.bytes],{type:'application/pdf'}),extName(Pv.name,'pdf'),'application/pdf');toast('Copia del PDF scaricata')}else toast('Apri prima un PDF')}
// I comandi che vogliono un documento lo dicono, se non c'è.
const pdfNeed=f=>()=>Pv.doc?f():toast('Apri prima un PDF');
const PDF_ACTIONS={open:()=>$('fileInput').click(),pdCopy:pdfCopy,...Object.fromEntries(Object.entries({pdNext:()=>pdfStep(1),pdPrev:()=>pdfStep(-1),pdFirst:()=>{pdfGoTo(0);pdfPageSay()},pdLast:()=>{pdfGoTo(Pv.doc.pages.length-1);pdfPageSay()},pdGoto:pdfAsk,
 pdFitWidth:()=>{pdfZoom('width');pdfZoomSay()},pdFitPage:()=>{pdfZoom('page');pdfZoomSay()},zoomUp:()=>pdfZoomBy(1),zoomDown:()=>pdfZoomBy(-1),zoomReset:()=>{pdfZoom(1);pdfZoomSay()},pdTurnRight:()=>pdfRotate(90),pdTurnLeft:()=>pdfRotate(-90)}).map(([k,f])=>[k,pdfNeed(f)]))};
$('pdfOpenBtn').onclick=()=>runCommand('open');
const pdfFileDetails=dd=>Pv.doc?dd('Nome',Pv.name)+dd('Tipo','Documento PDF')+dd('Contenuto',pdfPagesSay(Pv.doc.pages.length)):dd('Documento','Nessun PDF aperto');
