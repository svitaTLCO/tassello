// Testo di un PDF nell'ordine in cui si legge: paragrafi, titoli, elenchi, tabelle, campi. Non tocca l'interfaccia.
// pdfRead(doc,pagina) restituisce {order,lang,scan,unreadable,blocks}. order è 'tag' se l'ordine lo dice il PDF, 'dedotto' se lo ricaviamo dalla posizione.
// Un blocco è {kind,text,alt?,rows?,runs}. I runs dicono da quale scritta viene ogni pezzo: {t,from,to,text,lang?,title?}; messi in fila danno text.
// Un pezzo (piece) è una parte di scritta con la sua posizione: x0 e x1 lungo la riga, y la linea di base, in punti, con la pagina dritta.
const PDF_CJK=/[⺀-鿿가-힯豈-﫿＀-￯\u{20000}-\u{3FFFF}]/u;
const PDF_BULLET=/^(?:[•◦▪▫‣⁃●○■□◆➢✓·*–—•-]|\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,5})[.)])(?=\s|$)/;
const pdfMid=l=>{const s=l.slice().sort((a,b)=>a-b);return s[s.length>>1]??0};

async function pdfRead(doc,page,{signal=null,first=false}={}){const n=typeof page==='number'?page:doc.pages.indexOf(page),pg=doc.pages[n],{texts,warnings,photo,lost}=await pdfPageText(doc,pg,{signal,first});
 const halt=()=>{if(signal?.aborted||doc.closed)throw pdfError('interrotto','Lettura interrotta')},view=pdfViewport(pg,1/(pg.unit>0&&pg.unit<1e4?pg.unit:1),false).matrix,root=await doc.get(doc.trailer.get('Root')),{fields,notes,links,byRef}=await pdfFields(doc,pg,view),form=new Set(fields.filter(f=>!f.sign).map(f=>f.annot));halt();
 const use=texts.filter(t=>!t.artifact&&!t.outside&&!form.has(t.annot)),all=pdfPieces(use,view,links),size=l=>l.reduce((s,p)=>s+p.text.length,0);let order='dedotto',blocks=null,rest=all,left=fields;
 const z=doc.pause();if(z)await z;const tags=all.length||fields.length||photo?(await pdfTags(doc)).get(n):null;halt();
 if(tags){const r=pdfTagged(tags,all,byRef);if(r.blocks.length&&size(r.used)>=size(all)*.5){order='tag';blocks=r.blocks;const seen=new Set(r.used),had=new Set(r.fields);rest=all.filter(p=>!seen.has(p));left=fields.filter(f=>!had.has(f))}}
 blocks=[...(blocks||[]),...await pdfInfer(doc,rest,left),...notes];halt();
 for(const l of pdfLeaves({blocks}))for(const r of l.runs)if(r.link)r.link.text=(r.link.text||'')+r.text;for(const l of links)if(l.text)l.text=l.text.trim();
 const lang=await doc.key(root,'Lang'),text=blocks.some(b=>b.kind!=='field'&&(b.text.trim()||b.alt));
 return {order,lang:lang instanceof PdfStr?pdfLang(pdfText(lang)):'',scan:!text&&photo>=.5&&!lost,unreadable:lost>.3||lost>0&&!text,blocks,links,warnings}}
// Il testo semplice: un blocco per riga, le celle separate da tabulazioni.
const pdfAsText=r=>r.blocks.map(b=>b.kind==='field'?`${b.alt}: ${b.text}`:b.kind==='note'?`Nota${b.alt?' di '+b.alt:''}: ${b.text}`:b.text||b.alt||'').join('\n');
const pdfLang=s=>/^[a-zA-Z]{2,3}([-_][a-zA-Z0-9]{2,8})*$/.test(s)?s.replace(/_/g,'-'):'';

// Le scritte diventano pezzi. Dove c'è uno spazio largo (colonne o celle scritte insieme) si dividono; i puntini di guida degli indici si tolgono.
function pdfPieces(texts,view,links=[]){const all=[],over=pdfOver(links);for(const t of texts){const m=pdfMul(t.matrix,view),v=t.vertical,dx=v?-m[2]:m[0],dy=v?-m[3]:m[1],size=Math.hypot(m[2],m[3])||1,s=t.steps,ang=Math.atan2(dy,dx);if(!m.every(Number.isFinite))continue;
  const put=(from,to,link)=>{const raw=t.text.slice(from,to),cut=raw.trimStart(),text=cut.trimEnd();if(!text)return;const a=from+raw.length-cut.length,b=a+text.length;let x0=0,x1=t.width;if(s){x0=Infinity;x1=-Infinity;for(let i=2*a;i<2*b;i++){if(s[i]<x0)x0=s[i];if(s[i]>x1)x1=s[i]}}all.push({t,from:a,to:b,text,l0:x0,l1:x1,ox:m[4],oy:m[5],size,ang,sl:a>0||raw.length>cut.length,sr:b<t.text.length||cut.length>text.length,link})},near=over&&over(t),
   // Dove cambia il link, la scritta si divide.
   add=near?(from,to)=>{for(let a=from,was=near(a),i=a+1;i<=to;i++){const l=i<to?near(i):null;if(i===to||l!==was){put(a,i,was);a=i;was=l}}}:put;
  let at=0;if(s)for(const k of t.text.matchAll(/(?:[.·_…]\s*){5,}|\s+/g)){const a=k.index,b=a+k[0].length;if(k[0].trim()){add(at,a);at=b}else if(a&&b<t.text.length&&Math.abs(s[2*b-1]-s[2*a])>1.5*size){add(at,a);at=b}}add(at,t.text.length)}
 // Pezzi con la stessa direzione: si raddrizzano insieme, così anche una pagina storta o girata ha righe orizzontali.
 const turns=new Map();for(const p of all){const k=((Math.round(p.ang*18/Math.PI)%36)+36)%36;(turns.get(k)||turns.set(k,[]).get(k)).push(p)}
 for(const [k,l] of turns){const base=k*Math.PI/18;let sum=0,w=0;for(const p of l){let d=p.ang-base;d-=2*Math.PI*Math.round(d/(2*Math.PI));const n=p.l1-p.l0+.01;sum+=d*n;w+=n}const a=base+sum/w,c=Math.cos(a),s=Math.sin(a);for(const p of l){const x=p.ox*c+p.oy*s;p.y=p.oy*c-p.ox*s;p.x0=x+p.l0;p.x1=x+p.l1;p.dir=k}}
 // Il testo nascosto (di solito riconosciuto da una scansione) vale solo dove non ce n'è già di visibile.
 const some=all.some(p=>p.t.hidden),cell=(p,x)=>Math.floor(x/8)+','+Math.round(p.y/8)+','+p.dir;if(!some)return all;const seen=new Set();for(const p of all)if(!p.t.hidden)for(let x=p.x0,n=0;x<p.x1+8&&n<500;x+=8,n++)for(const d of [0,8])seen.add(cell({y:p.y+d-4,dir:p.dir},Math.min(x,p.x1)));
 return all.filter(p=>!p.t.hidden||!seen.has(cell({y:p.y-4,dir:p.dir},(p.x0+p.x1)/2))&&!seen.has(cell({y:p.y+4,dir:p.dir},(p.x0+p.x1)/2)))}

// Mette in fila i pezzi e decide che cosa c'è fra l'uno e l'altro: niente, uno spazio, o un a capo da ricucire.
function pdfFlow(list){const runs=[];let a=null,last=null;for(const p of list){if(p.say==='')continue;const r={t:p.t,from:p.from,to:p.to,text:p.say??p.text};if(p.lang)r.lang=p.lang;if(p.title)r.title=p.title;if(p.link)r.link=p.link;
  if(a){const s=Math.max(a.size,p.size),near=a.dir===p.dir&&Math.abs(a.y-p.y)<.5*s,wide=PDF_CJK.test(last.text.slice(-1))&&PDF_CJK.test(r.text[0]),gap=near?Math.max(p.x0-a.x1,a.x0-p.x1):Infinity;
   if(near){if(a.sr||p.sl||gap>(wide?.9:.18)*s)last.text+=' '}
   else if(/­$/.test(last.text)||/\p{L}[-‐]$/u.test(last.text)&&/^\p{Ll}/u.test(r.text)){last.text=last.text.slice(0,-1);last.to=Math.max(last.from,last.to-1)}
   else if(!wide&&!/[\p{L}\p{N}][-‐]$/u.test(last.text))last.text+=' '}
  runs.push(r);a=p;last=r}
 return runs}
const pdfBlock=(kind,list,more)=>{const runs=pdfFlow(list);return {kind,text:runs.map(r=>r.text).join(''),runs,...more}};

// Ordine dedotto. Prima la direzione con più testo, poi le altre (scritte di lato).
async function pdfInfer(doc,pieces,fields){if(!pieces.length)return fields.map(f=>f.block);const turns=new Map(),count=l=>l.reduce((s,p)=>s+p.text.length,0);for(const p of pieces)(turns.get(p.dir)||turns.set(p.dir,[]).get(p.dir)).push(p);
 const groups=[...turns.values()].sort((a,b)=>count(b)-count(a)),main=groups[0],out=[];
 // Dimensione e peso più comuni: servono a riconoscere i titoli.
 const sizes=new Map();let fat=0;for(const p of pieces){const k=Math.round(p.size*2)/2;sizes.set(k,(sizes.get(k)||0)+p.text.length);if(p.t.bold)fat+=p.text.length}const body=[...sizes].reduce((a,b)=>b[1]>a[1]?b:a)[0]||1,light=fat<count(pieces)*.5;
 for(const g of groups){const w=doc.pause();if(w)await w;const segs=pdfSegs(g),z=doc.pause();if(z)await z;if(g===main)for(const f of fields)segs.push({x0:f.x0,x1:f.x1,y:f.y,size:Math.min(f.y1-f.y0,body*1.5),ps:[],n:0,field:f.block});
  const rtl=g.filter(p=>PDF_RTL.test(p.text)).length>g.length/2;for(const leaf of pdfColumns(segs,rtl)){const n=out.length;pdfLeaf(leaf,body,light,out);const a=out[n-1],b=out[n];
   // Un paragrafo che continua in cima alla colonna dopo resta uno solo.
   if(a?.kind==='p'&&b?.kind==='p'&&a.l&&b.l&&Math.abs(a.size-b.size)<.1*b.size&&!/[.:;!?»”"]$/.test(a.text)&&/^\p{Ll}/u.test(b.text))out.splice(n-1,2,pdfBlock('p',a.l=[...a.l,...b.l],{l:a.l,size:a.size}))}}
 for(const b of out){delete b.l;delete b.size}
 return out}
// Pezzi vicini sulla stessa linea: un segmento. Fra due colonne o due celle lo spazio è più largo di una lettera.
function pdfRows(l){l.sort((a,b)=>a.y-b.y);const rows=[];let r=null;for(const p of l){if(r&&p.y-r.y<=.5*Math.max(p.size,r.size)){r.l.push(p);if(p.size>r.size){r.y=p.y;r.size=p.size}}else rows.push(r={y:p.y,size:p.size,l:[p]})}for(const r of rows)r.l.sort((a,b)=>a.x0-b.x0);return rows}
function pdfSegs(pieces){const out=[];for(const r of pdfRows(pieces)){let s=null;for(const p of r.l){if(s&&p.x0-s.x1<Math.max(p.size,s.size)){s.ps.push(p);if(p.x1>s.x1)s.x1=p.x1;if(p.text.length>s.big){s.big=p.text.length;s.size=p.size;s.y=p.y}}else out.push(s={x0:p.x0,x1:p.x1,y:p.y,size:p.size,ps:[p],big:p.text.length,n:0});s.n+=p.text.length*(PDF_CJK.test(p.text)?2:1)}}return out}
// Colonne: una striscia verticale vuota con righe di testo piene da una parte e dall'altra. Ciò che la attraversa (titoli, figure) divide la pagina in fasce.
function pdfColumns(segs,rtl,deep=0){const x=deep<12&&segs.length>5?pdfGutter(segs):null,out=[];if(x===null){const c=deep<12&&segs.length>5?pdfBand(segs):null;return c?c.flatMap(l=>pdfColumns(l,rtl,deep+1)):[segs]}const side=l=>{const a=l.filter(s=>(s.x0+s.x1)/2<x),b=l.filter(s=>(s.x0+s.x1)/2>=x);for(const h of rtl?[b,a]:[a,b])if(h.length)out.push(...pdfColumns(h,rtl,deep+1))};
 let band=[],wide=[];for(const s of segs.sort((a,b)=>a.y-b.y)){if(s.x0<x&&s.x1>x){if(band.length){side(band);band=[]}wide.push(s)}else{if(wide.length){out.push(wide);wide=[]}band.push(s)}}if(band.length)side(band);if(wide.length)out.push(wide);return out}
// Niente colonne in tutta la zona: forse ci sono sopra o sotto uno spazio vuoto, per esempio sotto il titolo e gli autori.
function pdfBand(segs){segs.sort((a,b)=>a.y-b.y);const holes=[];for(let i=3,end=-Infinity;i<segs.length-2;i++){const s=segs[i];end=segs[i-1].y;if(s.y-end>1.3*s.size)holes.push([s.y-end,i])}for(const [,i] of holes.sort((a,b)=>b[0]-a[0]).slice(0,8)){const a=segs.slice(0,i),b=segs.slice(i);if(pdfGutter(a)!==null||pdfGutter(b)!==null)return [a,b]}return null}
function pdfGutter(segs){let a=Infinity,b=-Infinity;for(const s of segs){if(s.x0<a)a=s.x0;if(s.x1>b)b=s.x1}const size=pdfMid(segs.map(s=>s.size)),n=Math.min(1000,Math.ceil(b-a)),k=n/(b-a);if(!(n>3))return null;const d=new Int32Array(n+1);for(const s of segs){d[Math.floor((s.x0-a)*k)]++;d[Math.min(n,Math.ceil((s.x1-a)*k))]--}
 let most=0;for(let i=1;i<n;i++){d[i]+=d[i-1];if(d[i]>most)most=d[i]}const few=Math.max(2,Math.floor(most*.3)),holes=[];for(let i=0,from=-1;i<=n;i++){const free=i<n&&d[i]<=few;if(free&&from<0)from=i;if(!free&&from>=0){if(from>0&&i<n&&(i-from)/k>=.8*size)holes.push([from,i]);from=-1}}
 // Provate dalla più larga; bastano le prime.
 for(const [i,j] of holes.sort((p,q)=>q[1]-q[0]-p[1]+p[0]).slice(0,12)){const x=a+(i+j)/2/k,L=[],R=[];for(const s of segs)if(s.x1<=x)L.push(s);else if(s.x0>=x)R.push(s);if(pdfProse(L)&&pdfProse(R)){const top=Math.max(pdfTop(L),pdfTop(R)),end=Math.min(-pdfTop(L,-1),-pdfTop(R,-1));if(end>top)return x}}
 return null}
const pdfTop=(l,k=1)=>l.reduce((m,s)=>Math.min(m,s.y*k),Infinity);
// Testo corrente e non celle: righe abbastanza lunghe, quasi tutte larghe uguali. Le righe pesano quanto il loro testo: le etichette di una figura non contano.
function pdfProse(l){let most=1,sum=0,sq=0,some=0;for(const s of l){most=Math.max(most,s.x1-s.x0);sum+=s.n;sq+=s.n*s.n;if(s.n>=14)some++}if(some<3)return false;const w=l.map(s=>[(s.x1-s.x0)/most,s.n]).sort((a,b)=>a[0]-b[0]);let half=sum/2,i=0;while(i<w.length-1&&(half-=w[i][1])>0)i++;const n=sq/sum,full=w[i][0];return n>=14&&full>=.7||n>=28&&full>=.45}

// Una zona senza più colonne: righe, poi tabelle, elenchi, titoli e paragrafi.
const pdfLine=r=>{const l=r.l.flatMap(s=>s.ps);let rtl=0;for(const p of l)rtl+=(p.text.match(/\p{L}/gu)?.length||0)*(PDF_RTL.test(p.text)?1:-1);if(rtl<=0)return l;l.reverse();
 // In una riga da destra a sinistra le parole latine di seguito vanno comunque da sinistra.
 for(let i=0;i<l.length;){let j=i;while(j<l.length&&!PDF_RTL.test(l[j].text))j++;if(j-i>1)l.splice(i,j-i,...l.slice(i,j).reverse());i=j+1}return l};
function pdfLeaf(segs,body,light,out){const rows=pdfRows(segs),right=segs.reduce((m,s)=>Math.max(m,s.x1),-Infinity),left=segs.reduce((m,s)=>Math.min(m,s.x0),Infinity),leads=[];for(const r of rows){r.x0=r.l[0].x0;r.x1=r.l.reduce((m,s)=>Math.max(m,s.x1),-Infinity);r.many=r.l.length>1&&!r.l.some(s=>s.field);r.mark=PDF_BULLET.test(r.l[0].ps[0]?.text||'')}
 for(let i=1;i<rows.length;i++)if(Math.abs(rows[i].size-rows[i-1].size)<.1*rows[i].size)leads.push((rows[i].y-rows[i-1].y)/rows[i].size);const lead=Math.min(2,Math.max(1,leads.length?pdfMid(leads):1.2));let cur=null;
 const flush=()=>{if(!cur)return;const side=Math.abs(cur.x0-left)<1.5*cur.size||Math.abs(cur.x0+cur.row.x1-left-right)<2*cur.size,b=pdfBlock(cur.kind,cur.l,{l:cur.l,size:cur.size}),k=cur.size/body;if((cur.kind==='p'||cur.kind==='li'&&/^\d/.test(b.text))&&b.text.length<=250){if(k>=1.12)b.kind=k>=1.7?'h1':k>=1.3?'h2':'h3';else if(light&&cur.bold&&side&&/\p{L}{2}/u.test(b.text)&&b.text.length<=120&&!/[.,;:]$/.test(b.text))b.kind='h3'}if(b.text.trim())out.push(b);cur=null};
 for(let i=0;i<rows.length;i++){const r=rows[i];if(r.many){const t=pdfTable(rows,i);if(t){flush();out.push(t.block);i=t.end-1;continue}}
  if(r.l.some(s=>s.field)){flush();for(const s of r.l)if(s.field)out.push(s.field);else{const b=pdfBlock('p',s.ps);if(b.text)out.push(b)}continue}
  const l=pdfLine(r),bold=l.every(p=>p.t.bold),p=cur?.row;
  if(cur){const dy=r.y-p.y,mid=Math.abs(r.x0+r.x1-p.x0-p.x1)<2*r.size;if(r.mark||Math.abs(r.size-cur.size)>.12*cur.size||bold!==cur.bold||dy>Math.min(2.2,1.35*lead)*r.size||cur.kind==='p'&&r.x0>p.x0+.8*r.size&&!mid||p.x1<right-.25*(right-left)&&!mid&&/[.:;!?]$/.test(p.end)||cur.kind==='li'&&r.x0<cur.x0+.3*r.size&&p.x1<right-.15*(right-left))flush()}
  if(!cur)cur={kind:r.mark&&r.l[0].ps.length+r.l.length>1||r.mark&&/\s/.test(l[0].text)?'li':'p',l:[],size:r.size,bold,x0:r.x0};cur.l.push(...l);r.end=l.at(-1)?.text||'';cur.row=r}
 flush()}
// Tabella: almeno due righe con più segmenti incolonnati. Le celle su più righe si riuniscono. Restituisce la prima riga dopo, oppure null.
function pdfTable(rows,from){let end=from,many=0,marks=0,lone=0;for(let i=from;i<rows.length;i++){const r=rows[i];if(i>from&&r.y-rows[i-1].y>4*r.size||r.l.some(s=>s.field))break;if(r.many){many++;lone=0;if(r.mark&&r.l.length===2)marks++;end=i+1}else if(++lone>3)break}
 if(many<2||marks*2>many)return null;
 const l=[],size=rows[from].size;for(let i=from;i<end;i++)if(rows[i].many)for(const s of rows[i].l)l.push([s.x0,s.x1]);l.sort((a,b)=>a[0]-b[0]);const cols=[];for(const [a,b] of l){const c=cols.at(-1);if(c&&a<c[1]+.2*size){if(b>c[1])c[1]=b}else cols.push([a,b])}if(cols.length<2)return null;
 const col=s=>{const c=(s.x0+s.x1)/2;return cols.findIndex(([a,b])=>c>=a-size&&c<=b+size&&s.x0>=a-size&&s.x1<=b+size)},out=[],gaps=[];for(let i=from+1;i<end;i++)if(rows[i].many&&rows[i-1].many)gaps.push(rows[i].y-rows[i-1].y);const gap=gaps.length?pdfMid(gaps):Infinity;
 let i=from,prev=null;for(;i<rows.length;i++){const r=rows[i],dy=prev?r.y-prev.y:0;if(i>=end&&(r.many||r.l[0].field||dy>1.6*r.size||dy>=.9*gap))break;const at=r.many?r.l.map(col):[col(r.l[0])];if(!r.many&&at[0]<0)break;
  const more=prev&&dy<.9*gap&&dy<1.8*r.size&&(!r.many||at[0]>0);if(!more)out.push(cols.map(()=>[]));r.l.forEach((s,j)=>out.at(-1)[Math.max(0,at[j])].push(...s.ps));prev=r}
 if(out.length<2)return null;return {end:i,block:pdfCells(out.map(r=>r.map(c=>pdfBlock('cell',pdfLine({l:[{ps:c}]})))))}}
const pdfCells=rows=>({kind:'table',rows,runs:[],text:rows.map(r=>r.map(c=>c.text).join('\t')).join('\n')});

// Albero dei tag: si percorre una volta sola, senza ricorsione, e per ogni pagina si tiene l'elenco dei contenuti nell'ordine giusto.
const PDF_ROLE={__proto__:null,H:'h2',H1:'h1',H2:'h2',H3:'h3',H4:'h4',H5:'h5',H6:'h6',Title:'h1',P:'p',Caption:'p',Note:'p',FENote:'p',BlockQuote:'p',Code:'p',LI:'li',TOCI:'li',BibEntry:'li',TD:'cell',TH:'cell',Figure:'figure',Formula:'figure',Artifact:'none'};
function pdfTags(doc){return doc.tags??=pdfTagWalk(doc).catch(e=>{if(doc.closed||e.code==='interrotto'){doc.tags=null;throw e}doc.warn('tag-illeggibili');return new Map()})}
async function pdfTagWalk(doc){const out=new Map(),root=await doc.key(await doc.get(doc.trailer.get('Root')),'StructTreeRoot');if(!(root instanceof PdfDict))return out;const map=await doc.key(root,'RoleMap'),names=new Map(),where=new Map(),seen=new Set();doc.pages.forEach((p,i)=>{if(p.ref&&!where.has(p.ref.num))where.set(p.ref.num,i)});
 const role=async s=>{if(names.has(s))return names.get(s);let r=s;for(let i=0;i<20&&!(r in PDF_ROLE)&&map instanceof PdfDict;i++){const n=await doc.key(map,r);if(!(n instanceof PdfName)||n.name===r)break;r=n.name}names.set(s,r);return r},str=async(d,k)=>{if(!d.has(k))return;const v=await doc.key(d,k);return v instanceof PdfStr?pdfText(v).slice(0,20000):undefined};
 const leaf=(node,pg,o)=>{const i=pg instanceof PdfRef?where.get(pg.num):undefined;if(i===undefined)return;o.node=node;(out.get(i)||out.set(i,[]).get(i)).push(o)},kids=async d=>{const k=d.get('K'),v=k instanceof PdfRef?await doc.get(k):k;return Array.isArray(v)?v:k==null?[]:[k]};
 let count=0;const stack=[{kids:await kids(root),i:0,node:{},pg:null}];
 while(stack.length){const f=stack.at(-1);if(f.i>=f.kids.length){stack.pop();continue}const w=++count&63?0:doc.pause();if(w)await w;if(count>3e6)break;let k=f.kids[f.i++];
  if(Number.isInteger(k)){leaf(f.node,f.pg,{id:k});continue}if(k instanceof PdfRef){if(seen.has(k.num))continue;seen.add(k.num);k=await doc.get(k)}if(!(k instanceof PdfDict))continue;
  const type=k.get('Type')?.name,pg=k.get('Pg')||f.pg;if(type==='MCR'||k.has('MCID')&&!k.has('S')){const s=k.get('Stm');leaf(f.node,pg,{id:await doc.key(k,'MCID'),form:s instanceof PdfRef?s.num:undefined});continue}
  if(type==='OBJR'||k.has('Obj')&&!k.has('S')){const o=k.get('Obj');if(o instanceof PdfRef)leaf(f.node,pg,{obj:o.num});continue}
  const s=await role((await doc.key(k,'S'))?.name||''),up=f.node,kind=PDF_ROLE[s],node={up,kind,head:s==='TH',lang:up.lang,title:up.title,say:up.say,blk:up.blk,row:up.row,table:up.table},alt=await str(k,'Alt'),say=await str(k,'ActualText'),lang=await str(k,'Lang'),more=await str(k,'E');
  if(lang)node.lang=pdfLang(lang);if(more)node.title=more;if(say!==undefined&&!up.say)node.say={text:say};
  if(s==='Table'&&!up.table){node.table=node;node.blk=node}else if(s==='TR')node.row=node;
  else if(kind==='cell'&&up.table){if(up.blk?.kind!=='cell')node.blk=node}
  else if(kind&&kind!=='cell'&&up.blk?.kind!=='cell'&&up.blk?.kind!=='figure'){if(kind==='figure'){if(alt!==undefined){node.alt=alt;node.blk=node}}else if(kind==='li'||kind==='none'||up.blk?.kind!=='li')node.blk=node}
  if(alt!==undefined&&!node.alt&&!node.say&&!up.blk?.alt)node.say={text:alt};
  stack.push({kids:await kids(k),i:0,node,pg})}
 return out}
// I contenuti di una pagina, presi nell'ordine dei tag.
function pdfTagged(leaves,pieces,byRef){const by=new Map(),loose=new Map(),blocks=[],used=[],fields=[],put=(m,k,p)=>(m.get(k)||m.set(k,[]).get(k)).push(p);for(const p of pieces)if(p.t.mcid!==undefined){put(by,(p.t.form??'')+':'+p.t.mcid,p);put(loose,p.t.mcid,p)}
 const done=new Set(),said=new Set();let cur=null;const open=(node,b)=>{cur={node,b,l:[]};blocks.push(cur)};
 for(const {id,form,obj,node} of leaves){if(obj!==undefined){const f=byRef.get(obj);if(f&&!fields.includes(f)){fields.push(f);blocks.push({field:f.block});cur=null}continue}
  const key=(form??'')+':'+id;let l=by.get(key);if(!l&&form===undefined)l=loose.get(id);l=(l||[]).filter(p=>!done.has(p));for(const p of l){done.add(p);used.push(p)}const b=node.blk||node;if(b.kind==='none')continue;
  if(b.alt!==undefined){if(!said.has(b)){said.add(b);blocks.push({node:b,figure:l});cur=null}continue}
  // ActualText e Alt di un elemento stanno al posto di tutto ciò che contiene: lo dice il primo pezzo, gli altri tacciono.
  const say=node.say;if(say){if(!l.length)continue;l.forEach((p,i)=>{p.say=i||said.has(say)?'':say.text});said.add(say)}if(!l.length)continue;for(const p of l){if(node.lang)p.lang=node.lang;if(node.title)p.title=node.title}
  const top=node.table||b;if(cur?.node!==top)open(top);if(node.table)for(const p of l)cur.l.push([node.row,b,p]);else cur.l.push(...l)}
 const out=[];for(const c of blocks){if(c.field){out.push(c.field);continue}if(c.figure){if(c.node.alt.trim())out.push({kind:'figure',text:'',alt:c.node.alt,runs:pdfFlow(c.figure).map(r=>({...r,text:''}))});continue}
  if(c.node.table!==c.node){const b=pdfBlock(/^(h\d|li)$/.test(c.node.kind)?c.node.kind:'p',c.l);if(b.text.trim())out.push(b);continue}
  const rows=new Map(),free=[];for(const [r,cell,p] of c.l){if(cell.kind!=='cell'){free.push(p);continue}const m=rows.get(r)||rows.set(r,new Map()).get(r);(m.get(cell)||m.set(cell,[]).get(cell)).push(p)}if(free.length)out.push(pdfBlock('p',free));if(rows.size)out.push(pdfCells([...rows.values()].map(m=>[...m].map(([cell,l])=>pdfBlock('cell',l,cell.head?{head:true}:{})))))}
 return {blocks:out,used,fields}}

// Campi dei moduli e note: nome, valore e posizione. byRef: dal numero dell'oggetto al campo.
async function pdfFields(doc,page,view){const fields=[],notes=[],links=[],byRef=new Map(),raw=await doc.get(page.dict.get('Annots'));if(!Array.isArray(raw))return {fields,notes,links,byRef};
 for(let i=0;i<raw.length&&i<20000;i++){const w=doc.pause();if(w)await w;const a=await doc.get(raw[i]);if(!(a instanceof PdfDict)||Number(await doc.key(a,'F'))&34)continue;const kind=(await doc.key(a,'Subtype'))?.name,say=async(d,k,n=5000)=>{const v=await doc.key(d,k);return v instanceof PdfStr?pdfText(v).slice(0,n):''};
  if(kind==='Link'){const box=await doc.box(await doc.key(a,'Rect'));if(box&&links.length<5000)links.push({box,...await pdfAct(doc,a),alt:pdfClean(await say(a,'Contents',500))});continue}
  if(kind!=='Widget'){if(/^(Text|Highlight|Underline|StrikeOut|Squiggly|Stamp|Caret|Ink|Square|Circle|Line|Polygon|PolyLine)$/.test(kind)&&notes.length<500){const text=(await say(a,'Contents')).trim();if(text)notes.push({kind:'note',text,alt:await say(a,'T',200),runs:[{text}]})}continue}
  const b=await doc.box(await doc.key(a,'Rect'));let name='',type,v,tip='',flags=0;for(let d=a,n=0;n<32&&d instanceof PdfDict;d=await doc.key(d,'Parent'),n++){const t=await say(d,'T',200);name||=t.replace(/\[\d+\]$/,'');tip||=await say(d,'TU',500);type??=(await doc.key(d,'FT'))?.name;v??=await doc.key(d,'V');flags||=Number(await doc.key(d,'Ff'))||0}
  if(!b||!type)continue;let text;if(type==='Btn'){const on=(await doc.key(a,'AS'))?.name;if(flags&65536){tip||=await say(await doc.key(a,'MK'),'CA',200);text='pulsante'}else text=(flags&32768?'scelta ':'casella ')+(on&&on!=='Off'?'':'non ')+'selezionata'}else if(type==='Sig')text=v?'firma presente':'firma mancante';
  else{const l=[];for(const x of Array.isArray(v)?v.slice(0,50):[v])l.push(x instanceof PdfStr?pdfText(x):x instanceof PdfName?x.name:x instanceof PdfStream?pdfText(new PdfStr((await doc.stream(x)).slice(0,5000))):'');text=flags&8192&&type==='Tx'?'nascosto':l.filter(Boolean).join(', ').slice(0,5000)||'vuoto'}
  const r=pdfBounds(view,b),f={annot:i,sign:type==='Sig',x0:r[0],x1:r[2],y0:r[1],y1:r[3],y:r[1]+(r[3]-r[1])*.7,block:{kind:'field',alt:tip||name||'campo senza nome',text,mute:type==='Btn'||type==='Sig'||text==='vuoto'||text==='nascosto',runs:[{text}]}};fields.push(f);if(raw[i] instanceof PdfRef)byRef.set(raw[i].num,f)}
 return {fields,notes,links,byRef}}

// Ricerca. Testo e parole cercate si riducono alla stessa forma: legature sciolte, accenti composti, virgolette semplici. odd segna i tratti cambiati, per tornare alle posizioni vere.
const PDF_ODD=/(?:[^\t\n -~«»°À-įı-ıĴ-ľŁ-ňŊ-ž]|[^](?=\p{M}))\p{M}*/gu,PDF_HITS=10000,PDF_LIKE={'’':"'",'‘':"'",'‛':"'",'“':'"','”':'"','„':'"','‐':'-','‑':'-','–':'-','—':'-','­':'','​':''};
function pdfFold(s,match){const odd=[];let out=s,grow=0;if(/[^\t\n -~]/.test(s))out=s.replace(PDF_ODD,(c,at)=>{const t=PDF_LIKE[c]??c.normalize('NFKC'),n=match?t:t.toLowerCase();if(n.length!==c.length){odd.push([at+grow,at+grow+n.length,at,at+c.length]);grow+=n.length-c.length}return n}).replace(/[\t ]/g,' ');return {text:match?out:out.toLowerCase(),odd}}
// Dalla posizione nella forma ridotta a quella vera; end: la fine di un risultato.
function pdfUnfold(odd,p,end){let a=0,b=odd.length;while(a<b){const m=(a+b)>>1;if(end?odd[m][0]<p:odd[m][0]<=p)a=m+1;else b=m}if(!a)return p;const [f,t,x,y]=odd[a-1];return p<t?end?y:x:p===t&&end?y:y+p-t}
// Le parti di una pagina in cui si cerca, nello stesso ordine in cui lo strato di testo le mette nella pagina.
const pdfLeaves=read=>read.blocks.flatMap(b=>b.rows?b.rows.flat():[b]),pdfLeafText=b=>b.kind==='field'?`${b.alt}: ${b.text}`:b.kind==='note'?`Nota${b.alt?' di '+b.alt:''}: ${b.text}`:b.text||b.alt||'';
function pdfSearcher(doc){const pages=[],word=/[\p{L}\p{N}_]/u;let kept=0;
 const load=async(i,signal)=>{const read=await pdfRead(doc,i,{signal}),l=pdfLeaves(read).map(pdfLeafText),at=[];let n=0;for(const s of l){at.push(n);n+=s.length+1}const p={text:l.join('\n'),at,blind:read.scan||read.unreadable};if(kept+n<5e7){kept+=n;pages[i]=p}return p};
 // onPage(pagina,risultati) arriva man mano, cominciando dalla pagina from. I risultati finali sono nell'ordine del documento.
 return {pages,async find(words,{match=false,whole=false,signal=null,from=0,onPage}={}){const q=pdfFold(words.trim().replace(/\s+/g,' '),match).text,by=[],n=doc.pages.length;let total=0,blind=0,more=false;if(!q)return {hits:[],blind,more};
  const halt=()=>{if(signal?.aborted)throw pdfError('interrotto','Ricerca interrotta')};
  for(let k=0;k<n&&!more;k++){const i=(from+k)%n,p=pages[i]||await load(i,signal);halt();if(p.blind)blind++;const {text,odd}=pdfFold(p.text,match),hits=[];let leaf=0;
   for(let a=text.indexOf(q),turn=0;a>=0;a=text.indexOf(q,a)){const b=a+q.length;if(!(++turn&1023)){const w=doc.pause();if(w){await w;halt()}}
    if(whole&&(word.test(text[a-1]||'')&&word.test(text[a])||word.test(text[b]||'')&&word.test(text[b-1]))){a++;continue}
    if(total>=PDF_HITS){more=true;break}const x=pdfUnfold(odd,a),y=pdfUnfold(odd,b,true);while(leaf+1<p.at.length&&p.at[leaf+1]<=x)leaf++;const o=p.at[leaf],end=(p.at[leaf+1]??p.text.length+1)-1;let l=Math.max(o,x-60),r=Math.min(end,y+60);let before=p.text.slice(l,x),after=p.text.slice(y,r);if(l>o)before=before.slice(before.indexOf(' ')+1);if(r<end&&after.includes(' '))after=after.slice(0,after.lastIndexOf(' '));
    hits.push({page:i,leaf,start:x-o,end:y-o,before,hit:p.text.slice(x,y),after});total++;a=b}
   halt();by[i]=hits;if(onPage)onPage(i,hits);halt();const w=doc.pause();if(w){await w;halt()}}
  return {hits:by.flat(),blind,more}}}}

// Link e segnalibri. Un link ha {box,text,alt} e una fra queste cose: url (indirizzo ammesso), dest (da dare a pdfDest), named (pagina dopo, prima…), why (perché non si può aprire).
// Per ogni scritta dice quali lettere stanno sotto un link. Le fasce orizzontali evitano di confrontare tutto con tutto.
function pdfOver(links){if(!links.length)return null;const bands=new Map();for(const l of links.slice(0,1000)){const a=Math.floor(l.box[1]/16),b=Math.min(a+500,Math.floor(l.box[3]/16));for(let i=a;i<=b;i++)(bands.get(i)||bands.set(i,[]).get(i)).push(l)}
 return t=>{const [a,b,c,d,e,f]=t.matrix,k=Math.hypot(a,b)||1,s=t.steps,v=t.vertical,h=Math.hypot(c,d)||1,ux=v?-c/h:a/k,uy=v?-d/h:b/k,ox=e+(v?0:c*.3),oy=f+(v?0:d*.3),y0=Math.floor(Math.min(oy,oy+uy*t.width)/16),y1=Math.min(y0+500,Math.floor(Math.max(oy,oy+uy*t.width)/16)),x0=Math.min(ox,ox+ux*t.width),x1=Math.max(ox,ox+ux*t.width),l=new Set();
  for(let i=y0;i<=y1;i++)for(const z of bands.get(i)||[])if(z.box[0]<x1+1&&z.box[2]>x0-1)l.add(z);if(!l.size)return null;const at=p=>{const x=ox+ux*p,y=oy+uy*p;for(const z of l)if(x>=z.box[0]&&x<=z.box[2]&&y>=z.box[1]&&y<=z.box[3])return z};
  if(!s){const z=at(t.width/2);return ()=>z}return i=>at((s[2*i]+s[2*i+1])/2)}}
const pdfClean=s=>s.replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim();
const PDF_ACT={JavaScript:'esegue uno script',Launch:'avvia un programma',GoToR:'porta a un altro file',GoToE:'porta a un altro file',SubmitForm:'invia dati',ImportData:'importa dati',ResetForm:'svuota un modulo',Sound:'riproduce un suono',Movie:'riproduce un video',Rendition:'riproduce un video'};
async function pdfAct(doc,d){const a=await doc.key(d,'A');if(d.has('Dest'))return {dest:d.get('Dest')};if(!(a instanceof PdfDict))return {why:'non porta da nessuna parte'};const s=(await doc.key(a,'S'))?.name;if(s==='GoTo'&&a.has('D'))return {dest:a.get('D')};
 if(s==='URI'){const u=await doc.key(a,'URI');let t=u instanceof PdfStr?new TextDecoder().decode(u.bytes.subarray(0,8000)).trim():'';if(/^www\./i.test(t))t='https://'+t;try{const x=new URL(t);if(/^(https?|mailto|tel):$/.test(x.protocol))return {url:x.href}}catch(e){return {why:'l’indirizzo non è valido'}}return {why:'l’indirizzo è di un tipo non permesso'}}
 if(s==='Named'){const n=(await doc.key(a,'N'))?.name;if(/^(Next|Prev|First|Last)Page$/.test(n))return {named:n}}return {why:PDF_ACT[s]||'usa un’azione non prevista'}}
// Un albero di nomi o di numeri, tutto in fila: coppie chiave, valore. Regge cicli e dimensioni assurde.
async function pdfTree(doc,root,field){const out=[],seen=new Set(),stack=[root];while(stack.length&&out.length<4e5){const w=doc.pause();if(w)await w;let d=stack.pop();if(d instanceof PdfRef){if(seen.has(d.num))continue;seen.add(d.num);d=await doc.get(d)}if(!(d instanceof PdfDict))continue;const l=await doc.key(d,field),k=await doc.key(d,'Kids');if(Array.isArray(l))for(let i=0;i+1<l.length;i+=2)out.push([l[i],l[i+1]]);if(Array.isArray(k))for(let i=k.length;i--;)if(k[i] instanceof PdfRef)stack.push(k[i])}return out}
const pdfRaw=s=>{let t='';for(const c of s.bytes.subarray(0,4000))t+=String.fromCharCode(c);return t};
async function pdfNames(doc){const out=new Map(),root=await doc.get(doc.trailer.get('Root')),old=await doc.key(root,'Dests'),names=await doc.key(root,'Names');if(names instanceof PdfDict)for(const [k,v] of await pdfTree(doc,names.get('Dests'),'Names')){const s=k instanceof PdfRef?await doc.get(k):k;if(s instanceof PdfStr&&!out.has(pdfRaw(s)))out.set(pdfRaw(s),v)}if(old instanceof PdfDict)for(const [k,v] of old.map)if(!out.has(k))out.set(k,v);return out}
// Destinazione: {page,at}, con at il punto in alto a sinistra in coordinate del PDF (null dove non è detto); null se non porta a una pagina.
async function pdfDest(doc,v){for(let n=0;n<8;n++){if(v instanceof PdfRef)v=await doc.get(v);if(v instanceof PdfStr||v instanceof PdfName){const names=await (doc.names??=pdfNames(doc));v=names.get(v instanceof PdfName?v.name:pdfRaw(v))}else if(v instanceof PdfDict)v=v.get('D');else break}if(!Array.isArray(v))return null;
 const l=[];for(const x of v.slice(0,6))l.push(x instanceof PdfRef&&l.length?await doc.get(x):x);const [p,kind,...k]=l,page=p instanceof PdfRef?doc.pages.findIndex(x=>x.ref?.num===p.num):Number.isInteger(p)&&p>=0&&p<doc.pages.length?p:-1;if(page<0)return null;
 const num=x=>Number.isFinite(x)&&Math.abs(x)<1e6?x:null,t=kind?.name,[x,y]=t==='XYZ'?[num(k[0]),num(k[1])]:t==='FitR'?[num(k[0]),num(k[3])]:/^FitB?H$/.test(t)?[null,num(k[0])]:/^FitB?V$/.test(t)?[num(k[0]),null]:[null,null];return {page,at:x===null&&y===null?null:[x,y]}}
// Segnalibri in fila, ognuno con il suo livello: {title,level,kids,open,dest|url|named|why}.
async function pdfOutline(doc){const out=[],root=await doc.key(await doc.get(doc.trailer.get('Root')),'Outlines'),seen=new Set(),stack=[];if(!(root instanceof PdfDict))return out;const top=(await doc.get(doc.trailer.get('Root'))).get('Outlines');if(top instanceof PdfRef)seen.add(top.num);stack.push([root.get('First'),1]);
 while(stack.length&&out.length<5e4){const w=doc.pause();if(w)await w;const [ref,level]=stack.pop();if(!(ref instanceof PdfRef)||seen.has(ref.num))continue;seen.add(ref.num);const d=await doc.get(ref);if(!(d instanceof PdfDict))continue;const t=await doc.key(d,'Title'),kids=d.get('First') instanceof PdfRef&&!seen.has(d.get('First').num);
  out.push({title:t instanceof PdfStr?pdfClean(pdfText(new PdfStr(t.bytes.subarray(0,2000)))).slice(0,500)||'Senza titolo':'Senza titolo',level,kids,open:kids&&Number(await doc.key(d,'Count'))>0,...await pdfAct(doc,d)});stack.push([d.get('Next'),level]);if(kids)stack.push([d.get('First'),Math.min(level+1,100)])}return out}
// Numeri di pagina scritti nel documento («iv», «A-3»), oppure null se sono quelli normali.
async function pdfLabels(doc){const root=await doc.get(doc.trailer.get('Root')),tree=root instanceof PdfDict&&root.get('PageLabels');if(!tree)return null;const list=(await pdfTree(doc,tree,'Nums')).filter(([k])=>Number.isInteger(k)&&k>=0).sort((a,b)=>a[0]-b[0]),n=doc.pages.length,out=[];let at=0,now={pre:'',kind:'D',from:0,st:1};
 for(let i=0;i<n;i++){while(at<list.length&&list[at][0]<=i){const d=await doc.get(list[at][1]);if(d instanceof PdfDict){const st=Number(await doc.key(d,'St')),p=await doc.key(d,'P');now={pre:p instanceof PdfStr?pdfClean(pdfText(new PdfStr(p.bytes.subarray(0,200)))).slice(0,40):'',kind:(await doc.key(d,'S'))?.name,from:list[at][0],st:st>0&&st<1e9?Math.floor(st):1}}at++}
  const v=now.st+i-now.from,k=now.kind;let s='';if(k==='D')s+=v;else if(/^r$/i.test(k)){if(v>4999)s+=v;else{let x=v;for(const [m,c] of [[1e3,'m'],[900,'cm'],[500,'d'],[400,'cd'],[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']])while(x>=m){s+=c;x-=m}if(k==='R')s=s.toUpperCase()}}else if(/^a$/i.test(k)){const r=Math.ceil(v/26);s=r>20?String(v):String.fromCharCode((k==='a'?97:65)+(v-1)%26).repeat(r)}out.push(now.pre+s||String(i+1))}
 return out.every((s,i)=>s===String(i+1))?null:out}
