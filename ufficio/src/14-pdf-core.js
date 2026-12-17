// Motore PDF, nucleo: oggetti, lettura, documento (xref, riparazione, pagine) e password.
// Scritto dalla specifica ISO 32000 senza librerie. Non tocca l'interfaccia: si prova con node (ufficio/prove/pdf-*.mjs).
// Un PDF è un file non fidato: ogni lettura ha un limite, e quello che non si capisce diventa un avviso.
const PDF_LIMITS={depth:100,stream:256e6,total:1e9,image:100e6,raster:16e6,canvas:16e6,forms:20,ops:1e6};
class PdfName{constructor(name){this.name=name}}
class PdfRef{constructor(num,gen){this.num=num;this.gen=gen}}
class PdfStr{constructor(bytes){this.bytes=bytes}}
class PdfOp{constructor(op){this.op=op}}
class PdfDict{constructor(map=new Map()){this.map=map}get(k){return this.map.get(k)}has(k){return this.map.has(k)}}
// num e gen: l'oggetto da cui viene il flusso, serve alla decifratura.
class PdfStream{constructor(dict,bytes,num=-1,gen=0){this.dict=dict;this.bytes=bytes;this.num=num;this.gen=gen}}
const pdfTry=(fn,no=null)=>{try{return fn()}catch(e){return no}};
const PDF_EOF=new PdfOp(''),PDF_SHUT=new PdfOp('>>'),PDF_DELIM={__proto__:null};for(const c of '()<>[]{}/%')PDF_DELIM[c.charCodeAt(0)]=new PdfOp(c);
// Le parole fino a tre byte (quasi tutti i comandi di una pagina) si creano una volta sola.
const PDF_SHORT=new Map();
const pdfIsName=(o,n)=>o instanceof PdfName&&(n===undefined||o.name===n);
// Classi dei byte: 1 spazio, 2 delimitatore, 4 inizio di un numero.
const PDF_CH=(()=>{const t=new Uint8Array(256);for(const c of [0,9,10,12,13,32])t[c]=1;for(const c of '()<>[]{}/%')t[c.charCodeAt(0)]=2;for(const c of '0123456789+-.')t[c.charCodeAt(0)]=4;return t})();
const pdfHex=c=>c>=48&&c<=57?c-48:c>=65&&c<=70?c-55:c>=97&&c<=102?c-87:-1;
function pdfLatin(b,from=0,to=b.length){let s='';for(let i=from;i<to;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,Math.min(to,i+8192)));return s}

// Legge un oggetto alla volta. Le parole chiave e le chiusure senza apertura escono come PdfOp.
class PdfLexer{
 constructor(bytes,pos=0){this.b=bytes;this.pos=pos>0?pos:0;this.depth=this.made=0}
 skip(){const b=this.b;for(;;){const c=b[this.pos];if(PDF_CH[c]===1)this.pos++;else if(c===37){while(this.pos<b.length&&b[this.pos]!==10&&b[this.pos]!==13)this.pos++}else return}}
 next(){this.skip();const b=this.b,c=b[this.pos];if(this.pos>=b.length)return PDF_EOF;
  if(PDF_CH[c]===4)return this.number();
  if(c===47)return this.name();
  if(c===40)return this.string();
  if(c===60){if(b[this.pos+1]===60){this.pos+=2;return this.nest(true)}return this.hex()}
  if(c===91){this.pos++;return this.nest(false)}
  if(c===62&&b[this.pos+1]===62){this.pos+=2;return PDF_SHUT}
  if(PDF_CH[c]===2){this.pos++;return PDF_DELIM[c]}
  // Nessuna parola vera supera 127 byte: oltre, il resto si legge come un'altra parola.
  const s=this.pos,L=Math.min(b.length,s+127);let p=s+1;while(p<L&&!(PDF_CH[b[p]]&3))p++;this.pos=p;const n=p-s;
  if(n<4){const k=n===1?c:n===2?c<<8|b[s+1]:(c|256)<<16|b[s+1]<<8|b[s+2],o=PDF_SHORT.get(k);if(o)return o;const w=new PdfOp(pdfLatin(b,s,p));if(PDF_SHORT.size<4096)PDF_SHORT.set(k,w);return w}
  const w=pdfLatin(b,s,p);return w==='true'?true:w==='false'?false:w==='null'?null:new PdfOp(w)}
 // made conta gli elementi dell'oggetto che si sta leggendo: pochi kB compressi possono chiederne decine di milioni.
 more(){if(++this.made>1e6)throw Error('Oggetto PDF troppo grande')}
 nest(dict){if(!this.depth)this.made=0;if(++this.depth>PDF_LIMITS.depth)throw Error('Oggetti PDF annidati troppo in profondità');try{return dict?this.dict():this.array()}finally{this.depth--}}
 // Un numero; due interi seguiti da R sono un riferimento. I numeri malformati si leggono fin dove hanno senso.
 number(){const v=this.num();if(!Number.isInteger(v)||v<0)return v;const at=this.pos,b=this.b;let p=at;
  while(PDF_CH[b[p]]===1)p++;if(p===at)return v;const g0=p;let gen=0;while(b[p]>=48&&b[p]<=57&&p-g0<6)gen=gen*10+b[p++]-48;if(p===g0)return v;
  const g1=p;while(PDF_CH[b[p]]===1)p++;if(p===g1||b[p]!==82||p+1<b.length&&!(PDF_CH[b[p+1]]&3))return v;this.pos=p+1;return new PdfRef(v,gen)}
 num(){const b=this.b;let neg=false,v=0,k=0,c=b[this.pos];while(c===43||c===45){if(c===45)neg=true;c=b[++this.pos]}
  while(c>=48&&c<=57){v=v*10+c-48;c=b[++this.pos]}
  if(c===46){c=b[++this.pos];k=1;while(c>=48&&c<=57){if(k<1e15){v=v*10+c-48;k*=10}c=b[++this.pos]}v/=k}
  while(PDF_CH[b[this.pos]]===4)this.pos++;return neg&&v?-v:v}
 name(){const b=this.b;let s='';this.pos++;while(this.pos<b.length&&!(PDF_CH[b[this.pos]]&3)){let c=b[this.pos++];
   if(c===35){const h=pdfHex(b[this.pos]),l=pdfHex(b[this.pos+1]);if(h>=0&&l>=0){c=h*16+l;this.pos+=2}}if(s.length<1024)s+=String.fromCharCode(c)}return new PdfName(s)}
 // Prima si cerca la fine, poi si copia: quasi nessuna stringa ha caratteri speciali.
 string(){const b=this.b,n=b.length,s=++this.pos;let deep=1,odd=false,p=s;for(;p<n;p++){const c=b[p];if(c===92){odd=true;p++}else if(c===13)odd=true;else if(c===40)deep++;else if(c===41&&!--deep)break}
  if(p>n)p=n;this.pos=p<n?p+1:n;if(!odd)return new PdfStr(b.slice(s,p));const out=new Uint8Array(p-s);let k=0;
  for(let i=s;i<p;){let c=b[i++];if(c===13){if(b[i]===10)i++;c=10}
   else if(c===92){if(i>=p)break;c=b[i++];const e='nrtbf'.indexOf(String.fromCharCode(c));if(e>=0)c=[10,13,9,8,12][e];else if(c===13){if(b[i]===10)i++;continue}else if(c===10)continue;
    else if(c>=48&&c<=55){c-=48;for(let j=0;j<2&&b[i]>=48&&b[i]<=55;j++)c=c*8+b[i++]-48}}
   out[k++]=c}
  return new PdfStr(out.slice(0,k))}
 hex(){const b=this.b,s=++this.pos;let e=b.indexOf(62,s),k=0,h=-1;if(e<0)e=b.length;this.pos=Math.min(e+1,b.length);const out=new Uint8Array(e-s+1>>1);for(let i=s;i<e;i++){const v=pdfHex(b[i]);if(v<0)continue;if(h<0)h=v;else{out[k++]=h*16+v;h=-1}}
  if(h>=0)out[k++]=h*16;return new PdfStr(k<out.length?out.slice(0,k):out)}
 // Un elenco o un dizionario mai chiuso finisce dove comincia l'oggetto seguente.
 stops(o){return o===PDF_EOF||o instanceof PdfOp&&/^(endobj|obj|stream|endstream|xref|trailer|startxref)$/.test(o.op)}
 array(){const a=[];for(;;){const at=this.pos,o=this.next();if(o instanceof PdfOp){if(o.op===']')return a;if(this.stops(o)){this.pos=at;return a}if(o.op==='>>'){this.pos=at;return a}continue}this.more();a.push(o)}}
 dict(){const m=new Map();for(;;){let at=this.pos;const k=this.next();if(k instanceof PdfOp){if(k.op==='>>')break;if(this.stops(k)){this.pos=at;break}continue}if(!(k instanceof PdfName))continue;
   at=this.pos;const v=this.next();if(v instanceof PdfOp){if(v.op==='>>')break;if(this.stops(v)){this.pos=at;break}continue}this.more();m.set(k.name,v)}
  return new PdfDict(m)}
}
// Testo delle stringhe fuori dai contenuti (titoli, campi, segnalibri): UTF-16 o UTF-8 con il segno iniziale, altrimenti PDFDocEncoding.
const PDF_DOC_HI='•†‡…—–ƒ⁄‹›−‰„“”‘’‚™ﬁﬂŁŒŠŸŽıłœšž�€',PDF_DOC_LO='˘ˇˆ˙˝˛˚˜';
function pdfText(s){const b=s?.bytes;if(!b)return '';
 if(b[0]===0xFE&&b[1]===0xFF)return new TextDecoder('utf-16be').decode(b);if(b[0]===0xFF&&b[1]===0xFE)return new TextDecoder('utf-16le').decode(b);
 if(b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF)return new TextDecoder().decode(b);
 let t='';for(const c of b)t+=c>=24&&c<32?PDF_DOC_LO[c-24]:c>=128&&c<=160?PDF_DOC_HI[c-128]:String.fromCharCode(c);return t}

// Via i caratteri che non si vedono e cambiano ciò che si legge o si incolla: controlli, versi di scrittura forzati, spazi di larghezza zero, etichette invisibili.
const pdfTame=s=>s.replace(/\r\n?|[\u2028\u2029]/g,'\n').replace(/[^\P{Cc}\n]+/gu,' ').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu,''),pdfClean=s=>pdfTame(s).replace(/\s+/g,' ').trim();
// Il testo di una stringa del PDF, al massimo n caratteri: si taglia prima di decodificare, perché la stessa stringa enorme può essere richiamata migliaia di volte.
const PDF_SAID=new WeakMap();
function pdfSay(v,n){const c=PDF_SAID.get(v);if(c?.n>=n)return c.n===n?c.text:c.text.slice(0,n);const text=pdfTame(pdfText(v.bytes.length>2*n+4?new PdfStr(v.bytes.subarray(0,2*n+4)):v)).slice(0,n);PDF_SAID.set(v,{n,text});return text}

// Documento. get segue i riferimenti, stream apre un flusso, pages elenca le pagine con i valori ereditati già risolti.
// La xref si verifica mentre si usa: se a una posizione non c'è l'oggetto promesso, si ricostruisce una volta scorrendo il file.
const PDF_INHERIT=['Resources','MediaBox','CropBox','Rotate'];
const pdfError=(code,message)=>Object.assign(Error(message),{code});
function pdfFind(b,word,from=0,to=b.length){const c=word.charCodeAt(0),n=word.length;for(let i=b.indexOf(c,from);i>=0&&i+n<=to;i=b.indexOf(c,i+1)){let k=1;while(k<n&&b[i+k]===word.charCodeAt(k))k++;if(k===n)return i}return -1}
function pdfFindLast(b,word){const c=word.charCodeAt(0),n=word.length;for(let i=b.lastIndexOf(c,b.length-n);i>=0;i=i?b.lastIndexOf(c,i-1):-1){let k=1;while(k<n&&b[i+k]===word.charCodeAt(k))k++;if(k===n)return i}return -1}
// Un avviso. quiet: riguarda il file e di solito non cambia ciò che si vede, quindi non va messo davanti a chi legge.
const pdfNote=(code,detail,page)=>({code,detail,page,quiet:/^(file-riparato|flusso-troncato|font-sostituito|sovrastampa|filtro-sconosciuto|mappa-del-testo-illeggibile)$/.test(code)});
// setTimeout aspetterebbe almeno 4 ms ogni volta; un messaggio no.
// scheduler.yield riprenderebbe prima di tutto il resto, lasciando indietro i timer e i quadri dello schermo: si passa dalla fila normale.
const pdfYield=()=>globalThis.scheduler?.postTask?scheduler.postTask(()=>{},{priority:'user-visible'}):typeof MessageChannel==='function'?new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)}):new Promise(r=>setTimeout(r,0));
class PdfDoc{
 constructor(bytes,limits){this.bytes=bytes;this.limits={...PDF_LIMITS,...limits};this.warnings=[];this.said=new Set();this.page=null;this.xref=new Map();this.cache=new Map();this.ready=new Map();this.packs=new Map();this.trailer=new PdfDict();this.crypt=null;this.encrypted=false;this.may={print:true,copy:true,edit:true};this.drawing=this.closed=false;this.line=[];this.repaired=false;this.pages=[];this.used=0;this.read=0;this.near={__proto__:null};this.ears=new Set();this.tally=new Map();this.busy=new Set();
  // Le posizioni contano dall'intestazione, che può non essere all'inizio del file.
  const h=pdfFind(bytes,'%PDF-',0,Math.min(bytes.length,4096));this.headed=h>=0;this.data=h>0?bytes.subarray(h):bytes;
  // Quanto si può rileggere del file: oggetti che si accavallano lo farebbero scorrere all'infinito. made: gli elementi letti in tutto.
  this.most=Math.min(20*this.data.length+1e6,2*this.data.length+3e8);this.made=0;this.signal=null;this.beat=12;this.turn=performance.now()}
 // Cede il passo al browser se è passato abbastanza tempo; restituisce una promessa solo in quel caso. signal vale solo mentre si apre: un disegno annullato non deve rovinare ciò che resta in memoria.
 pause(){if(this.signal?.aborted||this.closed)throw pdfError('interrotto','Lettura interrotta');return performance.now()-this.turn<this.beat?undefined:this.rest()}
 async rest(){await pdfYield();this.turn=performance.now();if(this.signal?.aborted||this.closed)throw pdfError('interrotto','Lettura interrotta')}
 // Chiude il documento: ferma chi lavora, manda via chi aspetta e libera la memoria. Un lavoro in corso la libera quando si accorge della chiusura.
 close(){this.closed=true;for(const e of this.line.splice(0))e.no(pdfError('interrotto','Documento chiuso'));if(!this.drawing)this.wipe()}
 wipe(){for(const k of ['cache','ready','packs','pictures','kept','inked','xref'])this[k]?.clear();this.fonts=this.inlines=this.functions=this.mixed=this.lines=this.layers=undefined;this.keeping=0;this.pages=[];this.bytes=this.data=new Uint8Array(0)}
 quota(){return {...this.limits,room:this.limits.total-this.used}}
 // Ogni pagina ha al massimo 200 avvisi; l'ultimo dice che ce ne sono altri.
 warn(code,detail=''){detail=String(detail??'').replace(/[\x00-\x1f\x7f-\x9f]/g,'').slice(0,80);const what=code+'|'+detail;for(const e of this.ears){const k=e.seen??=new Set();if(e.length<200&&!k.has(what)){k.add(what);e.push([code,detail])}}const key=what+'|'+this.page,n=this.tally.get(this.page)||0;if(this.said.has(key)||n>200)return;this.said.add(key);this.tally.set(this.page,n+1);this.warnings.push(n<200?pdfNote(code,detail,this.page):pdfNote('troppi-avvisi','',this.page))}
 // Ascolta gli avvisi dati mentre gira fn: chi tiene in memoria il risultato li ripete a ogni pagina che lo usa.
 hear(fn){const said=[];this.ears.add(said);const end=()=>this.ears.delete(said);let r;try{r=fn()}catch(e){end();throw e}if(r instanceof Promise)r=r.finally(end);else end();return {r,said}}
 again(said){for(const [c,d] of said)this.warn(c,d)}
 remember(map,key,fn){let e=map.get(key);if(e)this.again(e.said);else{e=this.hear(fn);map.set(key,e)}return e.r}

 // Legge la catena delle xref dalla più recente; la prima voce trovata per un oggetto vince.
 async readXref(){const b=this.data,at=pdfFindLast(b,'startxref');if(at<0)throw Error('startxref');const todo=[new PdfLexer(b,at+9).next()],seen=new Set();
  while(todo.length){const pos=todo.shift();if(!Number.isInteger(pos)||pos<0||pos>=b.length){if(!seen.size)throw Error('startxref');continue}if(seen.has(pos))continue;seen.add(pos);
   const lx=new PdfLexer(b,pos),o=lx.next();let d;
   if(o instanceof PdfOp&&o.op==='xref'){
    // Nei file ibridi la tabella segna liberi gli oggetti che il flusso XRefStm conosce: le voci libere si registrano dopo.
    const free=[];d=await this.xrefTable(lx,free);const x=d.get('XRefStm');if(Number.isInteger(x)&&!seen.has(x)){seen.add(x);await this.xrefStream(x)}for(const n of free)if(!this.xref.has(n))this.xref.set(n,null)}
   else d=await this.xrefStream(pos);
   for(const [k,v] of d.map)if(!this.trailer.has(k))this.trailer.map.set(k,v);if(d.has('Prev')){const p=d.get('Prev');todo.push(p instanceof PdfRef?p.num:p)}}}
 async xrefTable(lx,free){const b=lx.b,map=this.xref;for(;;){let start=lx.next();if(start instanceof PdfOp){if(start.op!=='trailer')throw Error('xref');const d=lx.next();if(!(d instanceof PdfDict))throw Error('trailer');return d}
   const n=lx.next();if(!Number.isInteger(start)||!Number.isInteger(n))throw Error('xref');
   for(let i=0;i<n;i++){if(!(i&4095)){const z=this.pause();if(z)await z}
    // Le voci scritte come vuole la norma (dieci cifre, cinque cifre, una lettera) si leggono senza passare dal lettore.
    let q=lx.pos;while(PDF_CH[b[q]]===1)q++;const k=b[q+17];if(i&&(k===110||k===102)&&b[q+10]===32&&b[q+16]===32&&PDF_CH[b[q+18]]===1){let v=0,g=0,j=0;for(;j<10;j++){const c=b[q+j]-48;if(c<0||c>9)break;v=v*10+c}if(j===10)for(j=11;j<16;j++){const c=b[q+j]-48;if(c<0||c>9)break;g=g*10+c}
     if(j===16){lx.pos=q+18;if(k===102)free.push(start+i);else if(!map.has(start+i))map.set(start+i,{pos:v,gen:g});continue}}
    const back=lx.pos,pos=lx.next(),gen=lx.next(),t=lx.next();if(pos instanceof PdfOp){lx.pos=back;break}if(!(t instanceof PdfOp)||t.op!=='n'&&t.op!=='f')throw Error('xref');
    // Alcuni programmi numerano da 1 una tabella che comincia con la voce libera 0.
    if(!i&&start===1&&t.op==='f'&&gen===65535)start=0;
    if(t.op==='f')free.push(start+i);else if(!this.xref.has(start+i))this.xref.set(start+i,{pos,gen})}}}
 async xrefStream(pos){const s=this.parseAt(pos)?.value;if(!(s instanceof PdfStream)||!pdfIsName(s.dict.get('Type'),'XRef'))throw Error('xref');
  const {bytes:b,spent}=await pdfDecode(s,(c,x)=>{if(c==='filtro-sconosciuto'){this.warn(c,x);throw Error('xref')}},{limits:this.quota(),pause:()=>this.pause()}),w=s.dict.get('W'),idx=s.dict.get('Index')||[0,s.dict.get('Size')||0];if(!Array.isArray(w)||w.length<3||!w.every(x=>Number.isInteger(x)&&x>=0&&x<9))throw Error('xref');
  this.used+=spent;const row=w[0]+w[1]+w[2];if(!row)throw Error('xref');let p=0;const num=n=>{let v=0;while(n--)v=v*256+b[p++];return v};
  for(let i=0;i+1<idx.length;i+=2)for(let k=0;k<idx[i+1]&&p+row<=b.length;k++){if(!(k&4095)){const z=this.pause();if(z)await z}if(this.xref.size>5e6)throw Error('xref');const t=w[0]?num(w[0]):1,a=num(w[1]),c=num(w[2]),n=idx[i]+k;if(!this.xref.has(n))this.xref.set(n,t===1?{pos:a,gen:c}:t===2?{pack:a,index:c}:null)}
  return s.dict}

 // L'oggetto scritto a una posizione: {num, gen, value}, oppure null se lì non comincia un oggetto.
 parseAt(pos){const b=this.data;if(!(pos>=0&&pos<b.length))return null;const lx=new PdfLexer(b,pos),num=lx.next(),gen=lx.next(),op=lx.next();if(!Number.isInteger(num)||!Number.isInteger(gen)||!(op instanceof PdfOp)||!op.op.startsWith('obj'))return null;
  if(op.op!=='obj')lx.pos-=op.op.length-3;
  let value;
  if(this.read>this.most||this.made>2e7){this.warn('oggetto-illeggibile',num);return null}
  try{value=lx.next()}catch(e){this.warn('oggetto-illeggibile',num);return {num,gen,value:null}}finally{this.read+=lx.pos-pos;this.made+=lx.made}if(value instanceof PdfOp)value=null;
  if(value instanceof PdfDict){lx.skip();const p=lx.pos;if(pdfLatin(b,p,p+6)==='stream'){let s=p+6;while(b[s]===32)s++;if(b[s]===13)s++;if(b[s]===10)s++;value=new PdfStream(value,b.subarray(s,this.streamEnd(s,value.get('Length'))),num,gen)}}
  return {num,gen,value}}
 // La fine di un flusso: Length vale solo se subito dopo c'è endstream, altrimenti si cerca endstream.
 streamEnd(s,len){const b=this.data;if(len instanceof PdfRef){const e=this.xref.get(len.num);if(e?.pos>=0){const lx=new PdfLexer(b,e.pos),n=lx.next();lx.next();const o=lx.next();len=n===len.num&&o instanceof PdfOp&&o.op==='obj'?lx.next():null}}
  if(Number.isInteger(len)&&len>=0&&s+len<=b.length){let p=s+len;while(PDF_CH[b[p]]===1)p++;if(pdfLatin(b,p,p+9)==='endstream')return s+len}
  let e=this.seek('endstream',s);const o=this.seek('endobj',s);if(o>=0&&(e<0||o<e)){e=o;const w=/\s(ends[a-z]*)?\s*$/.exec(pdfLatin(b,Math.max(s,o-20),o));if(w)return o-w[0].length}if(e<0)return b.length;if(e>s&&b[e-1]===10)e--;if(e>s&&b[e-1]===13)e--;return e}

 // La prossima parola dopo s. Ricorda l'ultima risposta: senza, molti flussi mai chiusi farebbero scorrere il file ogni volta.
 seek(word,s){const b=this.data,m=this.near[word];if(m&&s>=m.from&&(m.to<0||s<=m.to))return m.to;let to=pdfFind(b,word,s,m&&s<m.from?Math.min(b.length,m.from+word.length):b.length);if(to<0&&m&&s<m.from)to=m.to;this.near[word]={from:s,to};return to}

 // Un oggetto dal suo numero. Le promesse restano in memoria: chi chiede due volte lo stesso oggetto ha lo stesso valore.
 object(num){let p=this.cache.get(num);if(!p){p=this.loadObject(num);this.cache.set(num,p);const all=this.ready;p.then(v=>all.set(num,v),()=>{})}return p}
 async loadObject(num){if(this.scan)await this.scan;const e=this.xref.get(num);if(!e)return null;
  if(e.pack!==undefined)return (await this.pack(e.pack)).get(num)??null;
  const o=this.parseAt(e.pos);if(o&&o.num===num)return this.crypt?this.crypt.object(o.value,num,o.gen):o.value;
  // Se intanto un'altra lettura ha fatto ricostruire l'indice, la posizione buona è un'altra.
  if(this.repaired){const n=this.xref.get(num);return n&&n!==e?this.loadObject(num):null}await this.repair();return this.loadObject(num)}
 // Gli oggetti di un flusso di oggetti compressi, tutti insieme.
 pack(num){let p=this.packs.get(num);if(!p){p=this.loadPack(num);this.packs.set(num,p)}return p}
 async loadPack(num){const e=this.xref.get(num),out=new Map();if(!(e?.pos>=0))return out;const s=this.parseAt(e.pos);if(!(s?.value instanceof PdfStream)||s.num!==num){if(!this.repaired){await this.repair();return this.loadPack(num)}return out}
  const {bytes:b}=await this.decode(s.value,false),n=s.value.dict.get('N'),first=s.value.dict.get('First'),lx=new PdfLexer(b),list=[];
  for(let i=0;i<n;i++){if(!(i&4095))await this.pause();const id=lx.next(),at=lx.next();if(!Number.isInteger(id)||!Number.isInteger(at))break;if(at>=0&&first+at<b.length)list.push([id,at])}
  let spent=0;
  for(const [id,at] of list){const w=this.pause();if(w)await w;if(spent>4*b.length+1e6||this.made>2e7){this.warn('oggetto-illeggibile',num);break}try{const l=new PdfLexer(b,first+at),v=l.next();spent+=l.pos-first-at;this.made+=l.made;out.set(id,v instanceof PdfOp?null:v)}catch(e){this.warn('oggetto-illeggibile',id)}}return out}

 // Ricostruisce l'indice scorrendo il file in cerca di «numero generazione obj». Vince l'ultima definizione.
 async repair(){if(this.repaired)return;this.repaired=true;this.warn('file-riparato');const b=this.data,found=[],digit=c=>c>=48&&c<=57;this.cache.clear();this.ready=new Map();this.packs.clear();this.xref=new Map();let free;this.scan=new Promise(r=>free=r);
  try{for(let i=pdfFind(b,'obj');i>=0;i=pdfFind(b,'obj',i+3)){if(!(found.length&1023)){const w=this.pause();if(w)await w}let p=i-1;while(p>=0&&PDF_CH[b[p]]===1)p--;let e=p;while(p>=0&&digit(b[p]))p--;if(p===e||e-p>5)continue;let q=p;while(q>=0&&PDF_CH[b[q]]===1)q--;if(q===p)continue;e=q;while(q>=0&&digit(b[q]))q--;if(q===e||e-q>10)continue;
   let num=0;for(let k=q+1;k<=e;k++)num=num*10+b[k]-48;this.xref.set(num,{pos:q+1,gen:0});found.push([num,q+1])}}finally{this.scan=null;free()}
  // Chi ha chiesto la riparazione mette in memoria la sua promessa subito dopo: si toglie, o aspetterebbe sé stessa.
  await null;this.cache.clear();this.ready=new Map();this.packs.clear();
  // I flussi di oggetti compressi e i dizionari finali, nell'ordine del file.
  let root=null,cat=null;const keep=d=>{for(const [k,v] of d.map)if(['Root','Encrypt','ID','Info'].includes(k))this.trailer.map.set(k,v)};
  for(let i=pdfFind(b,'trailer');i>=0;i=pdfFind(b,'trailer',i+7)){if(this.read>this.most)break;const w=this.pause();if(w)await w;const lx=new PdfLexer(b,i+7);try{const d=lx.next();if(d instanceof PdfDict&&d.has('Root')){keep(d);root=d}}catch(e){}this.read+=lx.pos-i}
  // Si aprono solo gli oggetti in cui compare uno dei tre tipi che servono qui.
  const hot=new Set();for(const w of ['ObjStm','XRef','Catalog']){await this.pause();for(let i=pdfFind(b,w),lo=0;i>=0;i=pdfFind(b,w,i+4)){let hi=found.length;while(lo<hi){const k=lo+hi>>1;if(found[k][1]<i)lo=k+1;else hi=k}if(lo)hot.add(lo-1)}}
  const packs=[];for(const k of [...hot].sort((a,b)=>a-b)){const [num,pos]=found[k];if(this.read>this.most)break;const w=this.pause();if(w)await w;if(this.xref.get(num)?.pos!==pos)continue;const v=this.parseAt(pos)?.value,d=v instanceof PdfStream?v.dict:v;if(!(d instanceof PdfDict))continue;const t=d.get('Type');
   if(pdfIsName(t,'XRef')&&!root)keep(d);else if(pdfIsName(t,'ObjStm')&&v instanceof PdfStream)packs.push([num,pos]);else if(pdfIsName(t,'Catalog'))cat=new PdfRef(num,0)}
  if(!this.crypt)await this.setup();
  for(const [num,pos] of packs)for(const [id] of await this.pack(num)){const e=this.xref.get(id);if(!e||e.pos!==undefined&&e.pos<pos||e.from<pos)this.xref.set(id,{pack:num,index:0,from:pos})}
  const r=this.trailer.get('Root');if(!((await this.get(r)) instanceof PdfDict&&(await this.get(r)).has('Pages'))){if(!cat)for(const n of this.xref.keys()){const v=await this.object(n);if(v instanceof PdfDict&&pdfIsName(v.get('Type'),'Catalog'))cat=new PdfRef(n,0)}if(cat)this.trailer.map.set('Root',cat)}
  // Chi ha chiesto un oggetto prima che l'indice fosse finito può averlo dato per mancante.
  for(const [k,v] of this.ready)if(v===null){this.ready.delete(k);this.cache.delete(k)}}

 // Ciò che è già stato letto torna subito, senza promesse: una pagina chiede le stesse voci decine di migliaia di volte.
 get(x){for(let i=0;x instanceof PdfRef;i++){if(i>20)return null;if(!this.ready.has(x.num))return this.wait(x,i);x=this.ready.get(x.num)}return x??null}
 async wait(x,i){for(;x instanceof PdfRef;i++){if(i>20)return null;x=await this.object(x.num)}return x??null}
 // Il valore della prima chiave presente tra quelle date (nome intero, poi abbreviazione).
 key(d,...names){if(d instanceof PdfStream)d=d.dict;if(!(d instanceof PdfDict))return null;for(const n of names)if(d.has(n))return this.get(d.get(n));return null}
 list(x){x=this.get(x);if(x instanceof Promise)return x.then(v=>this.list(v));if(!Array.isArray(x))return [];const l=x.map(v=>this.get(v));return l.some(v=>v instanceof Promise)?Promise.all(l):l}
 // Decifra e applica i filtri; deep risolve i filtri scritti come riferimenti.
 async decode(s,deep=true){let d=s.dict;if(deep){d=new PdfDict(new Map(d.map));for(const k of ['Filter','F','DecodeParms','DP'])if(d.has(k)){let v=await this.get(d.get(k));if(Array.isArray(v))v=await this.list(v);const open=async p=>{if(!(p instanceof PdfDict))return p;const m=new Map();for(const [n,x] of p.map)m.set(n,n==='JBIG2Globals'?x:await this.get(x));return new PdfDict(m)};d.map.set(k,Array.isArray(v)?await Promise.all(v.map(open)):await open(v))}}
  const bytes=this.crypt&&s.num>=0?await this.crypt.stream(s):s.bytes;const r=await pdfDecode(new PdfStream(d,bytes),(c,x)=>this.warn(c,x),{limits:this.quota(),pause:()=>this.pause()});this.used+=r.spent;return r}
 async stream(x){const s=await this.get(x);return s instanceof PdfStream?(await this.decode(s)).bytes:new Uint8Array(0)}

 // I disegni richiamati più volte si tengono già aperti, fino a 32 MB: i meno usati escono per primi.
 async form(st){const all=this.kept=this.kept||new Map();let b=all.get(st);if(b)all.delete(st);else{b=await this.stream(st);this.keeping=(this.keeping||0)+b.length}all.set(st,b);for(const [k,x] of all){if(this.keeping<=32e6||k===st)break;all.delete(k);this.keeping-=x.length}return b}

 async readPages(){const out=[],seen=new Set(),root=await this.get(this.trailer.get('Root'));
  const walk=async(x,up,deep)=>{let d=await this.get(x);const w=this.pause();if(w)await w;if(deep>1e4||out.length>=2e5){this.warn('troppe-pagine');return}
   // Una pagina che non c'è resta vuota al suo posto: le altre non cambiano numero.
   if(!(d instanceof PdfDict)){if(!deep)return;if(!this.repaired)throw Error('pagina');this.page=out.length;this.warn('pagina-mancante');this.page=null;d=new PdfDict()}const v={...up};for(const k of PDF_INHERIT)if(d.has(k))v[k]=d.get(k);
   if(d.has('Kids')&&!pdfIsName(d.get('Type'),'Page')){if(seen.has(d)){this.warn('pagine-circolari');return}seen.add(d);for(const k of pdfList(await this.get(d.get('Kids'))))await walk(k,v,deep+1)}
   else if(!pdfIsName(d.get('Type'),'Pages'))out.push(await this.pageOf(x instanceof PdfRef?x:null,d,v))};
  await walk(await this.key(root,'Pages')&&root.get('Pages'),{},0);return out}
 async pageOf(ref,dict,v){const media=await this.box(v.MediaBox)||[0,0,612,792],crop=await this.box(v.CropBox);let box=media;
  if(crop){const c=[Math.max(media[0],crop[0]),Math.max(media[1],crop[1]),Math.min(media[2],crop[2]),Math.min(media[3],crop[3])];if(c[2]-c[0]>.01&&c[3]-c[1]>.01)box=c}
  const rot=await this.get(v.Rotate),res=await this.get(v.Resources);// Oltre i 70 metri una misura è un errore: la pagina si vede intera ma più piccola, se no le altre non si raggiungerebbero.
  let unit=await this.get(dict.get('UserUnit'));if(!(unit>0&&unit<1e4))unit=1;unit=Math.min(unit,2e5/Math.max(box[2]-box[0],box[3]-box[1]));return {ref,dict,box,limit:this.limits.canvas,unit,rotate:typeof rot==='number'&&rot%90===0?(rot%360+360)%360:0,resources:res instanceof PdfDict?res:new PdfDict()}}
 async box(x){const a=await this.list(x);if(a.length<4||!a.slice(0,4).every(Number.isFinite))return null;const b=[Math.min(a[0],a[2]),Math.min(a[1],a[3]),Math.max(a[0],a[2]),Math.max(a[1],a[3])];return b[2]-b[0]>.01&&b[3]-b[1]>.01&&b.every(n=>Math.abs(n)<1e7)?b:null}
 // Pagine trovate senza l'albero. Ciò che ogni nodo eredita si ricorda: catene lunghe di Parent costerebbero il quadrato.
 async loosePages(){const out=[],memo=new Map(),from=async d=>{const l=[];let v={};for(let p=d;p instanceof PdfDict&&l.length<100&&!l.includes(p);p=await this.key(p,'Parent')){if(memo.has(p)){v=memo.get(p);break}l.push(p)}while(l.length){const p=l.pop();v={...v};for(const k of PDF_INHERIT)if(p.has(k))v[k]=p.get(k);memo.set(p,v)}return v};
  for(const n of [...this.xref.keys()].sort((a,b)=>a-b)){if(this.read>this.most)break;const w=this.pause();if(w)await w;const d=await this.object(n);if(d instanceof PdfDict&&pdfIsName(d.get('Type'),'Page'))out.push(await this.pageOf(new PdfRef(n,0),d,await from(d)))}return out}
}
// Apre un PDF. Errori con code: compressione-sconosciuta, non-pdf, password, cifratura-non-disponibile, senza-pagine.
// I byte non si copiano: finché il documento è aperto non vanno modificati.
async function pdfOpen(bytes,{password='',limits={},signal=null}={}){if(bytes?.BYTES_PER_ELEMENT!==1)bytes=ArrayBuffer.isView(bytes)?new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength):new Uint8Array(bytes);const doc=new PdfDoc(bytes,limits);doc.password=password;doc.signal=signal;await doc.pause();const stop=e=>{if(e.code==='interrotto')throw e};
 // Se l'indice o le pagine stanno in un flusso che non si sa aprire, lo si dice: il file è buono.
 const odd=()=>{const w=doc.warnings.find(w=>w.code==='filtro-sconosciuto');if(w)throw pdfError('compressione-sconosciuta',`Il PDF usa una compressione non prevista: ${w.detail||'senza nome'}`)};
 try{await doc.readXref()}catch(e){stop(e);await doc.repair()}
 if(!doc.xref.size&&!doc.repaired)await doc.repair();if(!doc.xref.size)odd();if(!doc.xref.size)throw pdfError('non-pdf','Il file non è un PDF');
 if(!doc.crypt)await doc.setup();
 try{doc.pages=await doc.readPages()}catch(e){if(e.code)throw e}
 if(!doc.pages.length&&!doc.repaired){await doc.repair();doc.pages=await doc.readPages()}
 if(!doc.pages.length)doc.pages=await doc.loosePages();
 if(!doc.pages.length)odd();if(!doc.pages.length)throw pdfError('senza-pagine','Il PDF non contiene pagine');
 // I moduli XFA dinamici hanno una sola pagina che dice di aspettare: il contenuto vero è in XML.
 const root=await doc.get(doc.trailer.get('Root')),form=await doc.key(root,'AcroForm');if(await doc.key(form,'XFA')&&(await doc.key(root,'NeedsRendering')===true||!(await doc.list(await doc.key(form,'Fields'))).length))doc.warn('modulo-xfa');doc.signal=null;return doc}

// Password (filtro Standard, revisioni da 2 a 6). AES e SHA sono quelli del browser; RC4 e MD5, che il browser non ha, sono qui.
function pdfMd5(b){const n=b.length,m=new Uint8Array((n+8>>6)+1<<6);m.set(b);m[n]=128;const v=new DataView(m.buffer);v.setUint32(m.length-8,n<<3,true);v.setUint32(m.length-4,n/536870912,true);
 const S=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],h=[0x67452301,0xefcdab89|0,0x98badcfe|0,0x10325476];
 for(let p=0;p<m.length;p+=64){let [a,q,c,d]=h;for(let i=0;i<64;i++){const r=i>>4,f=r===0?q&c|~q&d:r===1?d&q|~d&c:r===2?q^c^d:c^(q|~d),g=r===0?i:r===1?5*i+1&15:r===2?3*i+5&15:7*i&15,x=a+f+PDF_MD5_K[i]+v.getInt32(p+g*4,true)|0,s=S[r*4+(i&3)];a=d;d=c;c=q;q=q+(x<<s|x>>>32-s)|0}
  h[0]=h[0]+a|0;h[1]=h[1]+q|0;h[2]=h[2]+c|0;h[3]=h[3]+d|0}
 const o=new DataView(new ArrayBuffer(16));h.forEach((x,i)=>o.setInt32(i*4,x,true));return new Uint8Array(o.buffer)}
const PDF_MD5_K=Int32Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296));
function pdfRc4(key,b){const s=Uint8Array.from({length:256},(_,i)=>i),o=new Uint8Array(b.length);for(let i=0,j=0;i<256;i++){j=j+s[i]+key[i%key.length]&255;const t=s[i];s[i]=s[j];s[j]=t}
 for(let n=0,i=0,j=0;n<b.length;n++){i=i+1&255;const t=s[i];j=j+t&255;s[i]=s[j];s[j]=t;o[n]=b[n]^s[s[i]+t&255]}return o}
const PDF_PAD=Uint8Array.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A'.match(/../g),x=>parseInt(x,16));
const pdfSame=(a,b,n)=>{for(let i=0;i<n;i++)if(a[i]!==b[i])return false;return true};
const pdfCat=(...l)=>{const o=new Uint8Array(l.reduce((n,a)=>n+a.length,0));let p=0;for(const a of l){o.set(a,p);p+=a.length}return o};
// AES-CBC senza riempimento: il browser lo vuole sempre, quindi in cifratura si toglie l'ultimo blocco e in decifratura se ne aggiunge uno valido.
async function pdfAes(raw,iv,b,enc){const c=globalThis.crypto.subtle,key=await c.importKey('raw',raw,'AES-CBC',false,['encrypt','decrypt']),run=(f,v,d)=>c[f]({name:'AES-CBC',iv:v},key,d).then(x=>new Uint8Array(x));
 if(enc)return (await run('encrypt',iv,b)).subarray(0,b.length);const n=b.length&~15;if(!n)return new Uint8Array(0);b=b.subarray(0,n);return run('decrypt',iv,pdfCat(b,await run('encrypt',b.slice(n-16),new Uint8Array(0))))}
class PdfCrypt{
 constructor(doc,key,how){this.doc=doc;this.key=key;Object.assign(this,how)}
 async data(b,num,gen,method){if(method==='None'||!b.length)return b;let k=this.key;
  if(method!=='AESV3')k=pdfMd5(pdfCat(k,[num&255,num>>8&255,num>>16&255,gen&255,gen>>8&255],method==='AESV2'?[115,65,108,84]:[])).slice(0,Math.min(16,k.length+5));
  if(method==='V2')return pdfRc4(k,b);if(b.length<32)return new Uint8Array(0);
  const o=await pdfAes(k,b.slice(0,16),b.subarray(16)),p=o[o.length-1];return p>0&&p<17?o.subarray(0,o.length-p):o}
 async object(v,num,gen){if(num===this.skip)return v;if(v instanceof PdfStr)return new PdfStr(await this.data(v.bytes,num,gen,this.strF));
  if(Array.isArray(v))return Promise.all(v.map(x=>this.object(x,num,gen)));
  if(v instanceof PdfDict){const m=new Map();for(const [k,x] of v.map)m.set(k,await this.object(x,num,gen));return new PdfDict(m)}
  if(v instanceof PdfStream)return new PdfStream(await this.object(v.dict,num,gen),v.bytes,num,gen);return v}
 async stream(s){const d=s.dict,f=pdfList(d.get('Filter'))[0];let m=this.stmF;if(pdfIsName(d.get('Type'),'XRef')||!this.meta&&pdfIsName(d.get('Type'),'Metadata'))return s.bytes;
  if(pdfIsName(f,'Crypt')){const p=pdfList(await this.doc.get(d.get('DecodeParms')))[0],n=(await this.doc.key(await this.doc.get(p),'Name'))?.name;m=this.methods[n||'Identity']||'None'}return this.data(s.bytes,s.num,s.gen,m)}
}
// Trova la chiave del file con la password data (come utente o come proprietario) e prepara la decifratura.
PdfDoc.prototype.setup=async function(){const ref=this.trailer.get('Encrypt'),e=await this.get(ref);if(!(e instanceof PdfDict)){if(ref!=null)this.warn('cifratura-illeggibile');return}
 const val={};for(const k of ['Filter','V','R','P','Length','O','U','OE','UE','Perms','EncryptMetadata','CF','StmF','StrF'])val[k]=await this.get(e.get(k));
 const no=why=>pdfError('cifratura-non-disponibile',why),{V,R,P}=val,[O,U,OE,UE]=['O','U','OE','UE'].map(k=>val[k]?.bytes||new Uint8Array(0)),meta=val.EncryptMetadata!==false;
 if(!pdfIsName(val.Filter,'Standard')||![1,2,4,5].includes(V)||!(R>=2&&R<=6))throw no('Questo PDF usa una protezione che Tassello non sa aprire');
 const methods={__proto__:null,Identity:'None'};let stmF=V<4?'V2':'None',strF=stmF;
 if(V>=4){if(val.CF instanceof PdfDict)for(const k of val.CF.map.keys()){const f=await this.key(val.CF,k);const m=(await this.key(f,'CFM'))?.name||'None';methods[k]=V===5&&m==='AESV2'?'AESV3':m}stmF=methods[val.StmF?.name||'Identity']||'None';strF=methods[val.StrF?.name||'Identity']||'None';if([stmF,strF].some(m=>!/^(None|V2|AESV[23])$/.test(m)))throw no('Questo PDF usa una cifratura che Tassello non conosce')}
 if((V===5||[stmF,strF].some(m=>m.startsWith('AES')))&&!globalThis.crypto?.subtle)throw no('Qui il browser non mette a disposizione la cifratura che serve per questo PDF');
 const id=(await this.list(this.trailer.get('ID')))[0]?.bytes||new Uint8Array(0),n=V===1?5:V===4?16:Math.min(16,Math.max(5,(val.Length||40)>>3)),le=Uint8Array.from([P,P>>8,P>>16,P>>24]);
 const pad=p=>pdfCat(p,PDF_PAD).slice(0,32),many=k=>{if(R>2)for(let i=0;i<50;i++)k=pdfMd5(k.subarray(0,n));return k.slice(0,n)};
 const user=p=>{const k=many(pdfMd5(pdfCat(pad(p),O.subarray(0,32),le,id,R>=4&&!meta?[255,255,255,255]:[])));
  let u;if(R===2)u=pdfRc4(k,PDF_PAD);else{u=pdfMd5(pdfCat(PDF_PAD,id));for(let i=0;i<20;i++)u=pdfRc4(k.map(x=>x^i),u)}return U.length>=16&&pdfSame(u,U,R===2?32:16)?k:null};
 const owner=p=>{const k=many(pdfMd5(pad(p)));let o=O.subarray(0,32);if(R===2)o=pdfRc4(k,o);else for(let i=19;i>=0;i--)o=pdfRc4(k.map(x=>x^i),o);return user(o)};
 const sha=async(b,m=256)=>new Uint8Array(await globalThis.crypto.subtle.digest('SHA-'+m,b));
 const hash=async(p,salt,u)=>{let k=await sha(pdfCat(p,salt,u));if(R===5)return k;for(let i=1;;i++){const one=pdfCat(p,k,u),all=new Uint8Array(one.length*64);for(let j=0;j<64;j++)all.set(one,j*one.length);const x=await pdfAes(k.slice(0,16),k.slice(16,32),all,true);let s=0;for(let j=0;j<16;j++)s+=x[j];k=await sha(x,[256,384,512][s%3]);if(i>=64&&x[x.length-1]<=i-32)return k.slice(0,32)}};
 const fresh=async(p,s,u,box)=>pdfSame(await hash(p,s.subarray(32,40),u),s,32)?pdfAes(await hash(p,s.subarray(40,48),u),new Uint8Array(16),box.subarray(0,32)):null;
 // Le revisioni vecchie usano un byte per lettera, le nuove UTF-8.
 // Una password con lettere che lì non esistono non si tronca: diventerebbe un'altra password.
 const pw=this.password||'',one=f=>{const l=Array.from(pw,f);return l.some(v=>v>255)?[]:[Uint8Array.from(l)]},forms=R>=5?[new TextEncoder().encode(pw.normalize('NFKC')).slice(0,127)]:[...one(c=>{const k=PDF_DOC_HI.indexOf(c),l=PDF_DOC_LO.indexOf(c);return k>=0?128+k:l>=0?24+l:c.charCodeAt(0)}),...one(c=>c.charCodeAt(0)),new TextEncoder().encode(pw)],none=new Uint8Array(0);let key=null,full=false;
 for(const p of forms){key=R>=5?await fresh(p,U,none,UE):user(p);if(key)break}
 for(const p of forms){const k=R>=5?await fresh(p,O,U.slice(0,48),OE):owner(p);if(k){key=k;full=true;break}}
 this.password='';if(!key)throw pw?pdfError('password-sbagliata','La password non è giusta'):pdfError('password','Il PDF chiede una password');
 // Dalla revisione 5 i permessi sono ripetuti in forma cifrata: se non coincidono valgono quelli.
 let may=P;if(R>=5&&val.Perms?.bytes?.length>=16){const q=await pdfAes(key,new Uint8Array(16),val.Perms.bytes.slice(0,16));if(pdfLatin(q,9,12)==='adb')may=q[0]|q[1]<<8|q[2]<<16|q[3]<<24}
 this.encrypted=true;this.may={print:full||!!(may&4),copy:full||!!(may&16),edit:full||!!(may&8)};this.crypt=new PdfCrypt(this,key,{stmF,strF,methods,meta,skip:ref instanceof PdfRef?ref.num:-1});this.cache.clear();this.ready=new Map();this.packs.clear()};
