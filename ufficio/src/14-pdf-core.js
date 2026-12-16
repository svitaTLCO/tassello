// Motore PDF, nucleo: oggetti, lettura, documento (xref, riparazione, pagine) e password.
// Scritto dalla specifica ISO 32000 senza librerie. Non tocca l'interfaccia: si prova con node (ufficio/prove/pdf-*.mjs).
// Un PDF è un file non fidato: ogni lettura ha un limite, e quello che non si capisce diventa un avviso.
const PDF_LIMITS={depth:100,stream:256e6,image:100e6,canvas:16e6,forms:20,ops:1e6};
class PdfName{constructor(name){this.name=name}}
class PdfRef{constructor(num,gen){this.num=num;this.gen=gen}}
class PdfStr{constructor(bytes){this.bytes=bytes}}
class PdfOp{constructor(op){this.op=op}}
class PdfDict{constructor(map=new Map()){this.map=map}get(k){return this.map.get(k)}has(k){return this.map.has(k)}}
// num e gen: l'oggetto da cui viene il flusso, serve alla decifratura.
class PdfStream{constructor(dict,bytes,num=-1,gen=0){this.dict=dict;this.bytes=bytes;this.num=num;this.gen=gen}}
const PDF_EOF=new PdfOp('');
const pdfIsName=(o,n)=>o instanceof PdfName&&(n===undefined||o.name===n);
// Classi dei byte: 1 spazio, 2 delimitatore, 4 inizio di un numero.
const PDF_CH=(()=>{const t=new Uint8Array(256);for(const c of [0,9,10,12,13,32])t[c]=1;for(const c of '()<>[]{}/%')t[c.charCodeAt(0)]=2;for(const c of '0123456789+-.')t[c.charCodeAt(0)]=4;return t})();
const pdfHex=c=>c>=48&&c<=57?c-48:c>=65&&c<=70?c-55:c>=97&&c<=102?c-87:-1;
function pdfLatin(b,from=0,to=b.length){let s='';for(let i=from;i<to;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,Math.min(to,i+8192)));return s}

// Legge un oggetto alla volta. Le parole chiave e le chiusure senza apertura escono come PdfOp.
class PdfLexer{
 constructor(bytes,pos=0){this.b=bytes;this.pos=pos;this.depth=0}
 skip(){const b=this.b;for(;;){const c=b[this.pos];if(PDF_CH[c]===1)this.pos++;else if(c===37){while(this.pos<b.length&&b[this.pos]!==10&&b[this.pos]!==13)this.pos++}else return}}
 next(){this.skip();const b=this.b,c=b[this.pos];if(this.pos>=b.length)return PDF_EOF;
  if(PDF_CH[c]===4)return this.number();
  if(c===47)return this.name();
  if(c===40)return this.string();
  if(c===60){if(b[this.pos+1]===60){this.pos+=2;return this.nest(()=>this.dict())}return this.hex()}
  if(c===91){this.pos++;return this.nest(()=>this.array())}
  if(c===62&&b[this.pos+1]===62){this.pos+=2;return new PdfOp('>>')}
  if(PDF_CH[c]===2){this.pos++;return new PdfOp(String.fromCharCode(c))}
  const s=this.pos;while(this.pos<b.length&&!(PDF_CH[b[this.pos]]&3))this.pos++;const w=pdfLatin(b,s,this.pos);
  return w==='true'?true:w==='false'?false:w==='null'?null:new PdfOp(w)}
 nest(fn){if(++this.depth>PDF_LIMITS.depth)throw Error('Oggetti PDF annidati troppo in profondità');try{return fn()}finally{this.depth--}}
 // Un numero; due interi seguiti da R sono un riferimento. I numeri malformati si leggono fin dove hanno senso.
 number(){const v=this.num();if(!Number.isInteger(v)||v<0)return v;const at=this.pos,b=this.b;let p=at;
  while(PDF_CH[b[p]]===1)p++;if(p===at)return v;const g0=p;let gen=0;while(b[p]>=48&&b[p]<=57&&p-g0<6)gen=gen*10+b[p++]-48;if(p===g0)return v;
  const g1=p;while(PDF_CH[b[p]]===1)p++;if(p===g1||b[p]!==82||p+1<b.length&&!(PDF_CH[b[p+1]]&3))return v;this.pos=p+1;return new PdfRef(v,gen)}
 num(){const b=this.b;let neg=false,v=0,k=0,c=b[this.pos];while(c===43||c===45){if(c===45)neg=true;c=b[++this.pos]}
  while(c>=48&&c<=57){v=v*10+c-48;c=b[++this.pos]}
  if(c===46){c=b[++this.pos];k=1;while(c>=48&&c<=57){if(k<1e15){v=v*10+c-48;k*=10}c=b[++this.pos]}v/=k}
  while(PDF_CH[b[this.pos]]===4)this.pos++;return neg&&v?-v:v}
 name(){const b=this.b;let s='';this.pos++;while(this.pos<b.length&&!(PDF_CH[b[this.pos]]&3)){let c=b[this.pos++];
   if(c===35){const h=pdfHex(b[this.pos]),l=pdfHex(b[this.pos+1]);if(h>=0&&l>=0){c=h*16+l;this.pos+=2}}s+=String.fromCharCode(c)}return new PdfName(s)}
 string(){const b=this.b,out=[];let deep=1;this.pos++;while(this.pos<b.length){let c=b[this.pos++];
   if(c===40)deep++;else if(c===41){if(!--deep)break}
   else if(c===13){if(b[this.pos]===10)this.pos++;c=10}
   else if(c===92){c=b[this.pos++];const i='nrtbf'.indexOf(String.fromCharCode(c));
    if(i>=0)c=[10,13,9,8,12][i];
    else if(c===13){if(b[this.pos]===10)this.pos++;continue}
    else if(c===10||c===undefined)continue;
    else if(c>=48&&c<=55){c-=48;for(let k=0;k<2&&b[this.pos]>=48&&b[this.pos]<=55;k++)c=c*8+b[this.pos++]-48;c&=255}}
   out.push(c)}
  return new PdfStr(Uint8Array.from(out))}
 hex(){const b=this.b,out=[];let h=-1;this.pos++;while(this.pos<b.length){const c=b[this.pos++];if(c===62)break;const v=pdfHex(c);if(v<0)continue;if(h<0)h=v;else{out.push(h*16+v);h=-1}}
  if(h>=0)out.push(h*16);return new PdfStr(Uint8Array.from(out))}
 // Un elenco o un dizionario mai chiuso finisce dove comincia l'oggetto seguente.
 stops(o){return o===PDF_EOF||o instanceof PdfOp&&/^(endobj|obj|stream|endstream|xref|trailer|startxref)$/.test(o.op)}
 array(){const a=[];for(;;){const at=this.pos,o=this.next();if(o instanceof PdfOp){if(o.op===']')return a;if(this.stops(o)){this.pos=at;return a}if(o.op==='>>'){this.pos=at;return a}continue}a.push(o)}}
 dict(){const m=new Map();for(;;){let at=this.pos;const k=this.next();if(k instanceof PdfOp){if(k.op==='>>')break;if(this.stops(k)){this.pos=at;break}continue}if(!(k instanceof PdfName))continue;
   at=this.pos;const v=this.next();if(v instanceof PdfOp){if(v.op==='>>')break;if(this.stops(v)){this.pos=at;break}continue}m.set(k.name,v)}
  return new PdfDict(m)}
}
// Testo delle stringhe fuori dai contenuti (titoli, campi, segnalibri): UTF-16 o UTF-8 con il segno iniziale, altrimenti PDFDocEncoding.
const PDF_DOC_HI='•†‡…—–ƒ⁄‹›−‰„“”‘’‚™ﬁﬂŁŒŠŸŽıłœšž�€',PDF_DOC_LO='˘ˇˆ˙˝˛˚˜';
function pdfText(s){const b=s?.bytes;if(!b)return '';
 if(b[0]===0xFE&&b[1]===0xFF)return new TextDecoder('utf-16be').decode(b);if(b[0]===0xFF&&b[1]===0xFE)return new TextDecoder('utf-16le').decode(b);
 if(b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF)return new TextDecoder().decode(b);
 let t='';for(const c of b)t+=c>=24&&c<32?PDF_DOC_LO[c-24]:c>=128&&c<=160?PDF_DOC_HI[c-128]:String.fromCharCode(c);return t}

// Documento. get segue i riferimenti, stream apre un flusso, pages elenca le pagine con i valori ereditati già risolti.
// La xref si verifica mentre si usa: se a una posizione non c'è l'oggetto promesso, si ricostruisce una volta scorrendo il file.
const pdfError=(code,message)=>Object.assign(Error(message),{code});
function pdfFind(b,word,from=0,to=b.length){const c=word.charCodeAt(0),n=word.length;for(let i=b.indexOf(c,from);i>=0&&i+n<=to;i=b.indexOf(c,i+1)){let k=1;while(k<n&&b[i+k]===word.charCodeAt(k))k++;if(k===n)return i}return -1}
function pdfFindLast(b,word){const c=word.charCodeAt(0),n=word.length;for(let i=b.lastIndexOf(c,b.length-n);i>=0;i=i?b.lastIndexOf(c,i-1):-1){let k=1;while(k<n&&b[i+k]===word.charCodeAt(k))k++;if(k===n)return i}return -1}
class PdfDoc{
 constructor(bytes,limits){this.bytes=bytes;this.limits={...PDF_LIMITS,...limits};this.warnings=[];this.said=new Set();this.page=null;this.xref=new Map();this.cache=new Map();this.packs=new Map();this.trailer=new PdfDict();this.crypt=null;this.encrypted=false;this.canEdit=true;this.repaired=false;this.pages=[];
  // Le posizioni contano dall'intestazione, che può non essere all'inizio del file.
  const h=pdfFind(bytes,'%PDF-',0,Math.min(bytes.length,4096));this.headed=h>=0;this.data=h>0?bytes.subarray(h):bytes}
 warn(code,detail=''){const key=code+'|'+detail+'|'+this.page;if(this.said.has(key)||this.said.size>=500)return;this.said.add(key);this.warnings.push({code,detail,page:this.page})}

 // Legge la catena delle xref dalla più recente; la prima voce trovata per un oggetto vince.
 async readXref(){const b=this.data,at=pdfFindLast(b,'startxref');if(at<0)throw Error('startxref');const todo=[new PdfLexer(b,at+9).next()],seen=new Set();
  while(todo.length){const pos=todo.shift();if(!Number.isInteger(pos)||pos<0||pos>=b.length){if(!seen.size)throw Error('startxref');continue}if(seen.has(pos))continue;seen.add(pos);
   const lx=new PdfLexer(b,pos),o=lx.next();let d;
   if(o instanceof PdfOp&&o.op==='xref'){d=this.xrefTable(lx);const x=d.get('XRefStm');if(Number.isInteger(x)&&!seen.has(x)){seen.add(x);await this.xrefStream(x)}}
   else d=await this.xrefStream(pos);
   for(const [k,v] of d.map)if(!this.trailer.has(k))this.trailer.map.set(k,v);if(d.has('Prev')){const p=d.get('Prev');todo.push(p instanceof PdfRef?p.num:p)}}}
 xrefTable(lx){for(;;){let start=lx.next();if(start instanceof PdfOp){if(start.op!=='trailer')throw Error('xref');const d=lx.next();if(!(d instanceof PdfDict))throw Error('trailer');return d}
   const n=lx.next();if(!Number.isInteger(start)||!Number.isInteger(n))throw Error('xref');
   for(let i=0;i<n;i++){const back=lx.pos,pos=lx.next(),gen=lx.next(),t=lx.next();if(pos instanceof PdfOp){lx.pos=back;break}if(!(t instanceof PdfOp)||t.op!=='n'&&t.op!=='f')throw Error('xref');
    // Alcuni programmi numerano da 1 una tabella che comincia con la voce libera 0.
    if(!i&&start===1&&t.op==='f'&&gen===65535)start=0;
    if(!this.xref.has(start+i))this.xref.set(start+i,t.op==='n'?{pos,gen}:null)}}}
 async xrefStream(pos){const s=this.parseAt(pos)?.value;if(!(s instanceof PdfStream)||!pdfIsName(s.dict.get('Type'),'XRef'))throw Error('xref');
  const {bytes:b}=await pdfDecode(s,()=>{},{limits:this.limits}),w=s.dict.get('W'),idx=s.dict.get('Index')||[0,s.dict.get('Size')||0];if(!Array.isArray(w)||w.length<3||!w.every(x=>x>=0&&x<9))throw Error('xref');
  const row=w[0]+w[1]+w[2];if(!row)throw Error('xref');let p=0;const num=n=>{let v=0;while(n--)v=v*256+b[p++];return v};
  for(let i=0;i+1<idx.length;i+=2)for(let k=0;k<idx[i+1]&&p+row<=b.length;k++){const t=w[0]?num(w[0]):1,a=num(w[1]),c=num(w[2]),n=idx[i]+k;if(!this.xref.has(n))this.xref.set(n,t===1?{pos:a,gen:c}:t===2?{pack:a,index:c}:null)}
  return s.dict}

 // L'oggetto scritto a una posizione: {num, gen, value}, oppure null se lì non comincia un oggetto.
 parseAt(pos){const b=this.data;if(!(pos>=0&&pos<b.length))return null;const lx=new PdfLexer(b,pos),num=lx.next(),gen=lx.next(),op=lx.next();if(!Number.isInteger(num)||!Number.isInteger(gen)||!(op instanceof PdfOp)||!op.op.startsWith('obj'))return null;
  if(op.op!=='obj')lx.pos-=op.op.length-3;
  let value;try{value=lx.next()}catch(e){this.warn('oggetto-illeggibile',num);return {num,gen,value:null}}if(value instanceof PdfOp)value=null;
  if(value instanceof PdfDict){lx.skip();const p=lx.pos;if(pdfLatin(b,p,p+6)==='stream'){let s=p+6;while(b[s]===32)s++;if(b[s]===13)s++;if(b[s]===10)s++;value=new PdfStream(value,b.subarray(s,this.streamEnd(s,value.get('Length'))),num,gen)}}
  return {num,gen,value}}
 // La fine di un flusso: Length vale solo se subito dopo c'è endstream, altrimenti si cerca endstream.
 streamEnd(s,len){const b=this.data;if(len instanceof PdfRef){const e=this.xref.get(len.num);if(e?.pos>=0){const lx=new PdfLexer(b,e.pos),n=lx.next();lx.next();const o=lx.next();len=n===len.num&&o instanceof PdfOp&&o.op==='obj'?lx.next():null}}
  if(Number.isInteger(len)&&len>=0&&s+len<=b.length){let p=s+len;while(PDF_CH[b[p]]===1)p++;if(pdfLatin(b,p,p+9)==='endstream')return s+len}
  let e=pdfFind(b,'endstream',s);if(e<0)e=pdfFind(b,'endobj',s);if(e<0)return b.length;if(e>s&&b[e-1]===10)e--;if(e>s&&b[e-1]===13)e--;return e}

 // Un oggetto dal suo numero. Le promesse restano in memoria: chi chiede due volte lo stesso oggetto ha lo stesso valore.
 object(num){let p=this.cache.get(num);if(!p){p=this.loadObject(num);this.cache.set(num,p)}return p}
 async loadObject(num){const e=this.xref.get(num);if(!e)return null;
  if(e.pack!==undefined)return (await this.pack(e.pack)).get(num)??null;
  const o=this.parseAt(e.pos);if(o&&o.num===num)return this.crypt?this.crypt.object(o.value,num,o.gen):o.value;
  if(this.repaired)return null;await this.repair();return this.loadObject(num)}
 // Gli oggetti di un flusso di oggetti compressi, tutti insieme.
 pack(num){let p=this.packs.get(num);if(!p){p=this.loadPack(num);this.packs.set(num,p)}return p}
 async loadPack(num){const e=this.xref.get(num),out=new Map();if(!(e?.pos>=0))return out;const s=this.parseAt(e.pos);if(!(s?.value instanceof PdfStream)||s.num!==num){if(!this.repaired){await this.repair();return this.loadPack(num)}return out}
  const {bytes:b}=await this.decode(s.value,false),n=s.value.dict.get('N'),first=s.value.dict.get('First'),lx=new PdfLexer(b),list=[];
  for(let i=0;i<n;i++){const id=lx.next(),at=lx.next();if(!Number.isInteger(id)||!Number.isInteger(at))break;list.push([id,at])}
  for(const [id,at] of list){try{const v=new PdfLexer(b,first+at).next();out.set(id,v instanceof PdfOp?null:v)}catch(e){this.warn('oggetto-illeggibile',id)}}return out}

 // Ricostruisce l'indice scorrendo il file in cerca di «numero generazione obj». Vince l'ultima definizione.
 async repair(){if(this.repaired)return;this.repaired=true;this.warn('file-riparato');const b=this.data,found=[],digit=c=>c>=48&&c<=57;this.cache.clear();this.packs.clear();this.xref=new Map();
  for(let i=pdfFind(b,'obj');i>=0;i=pdfFind(b,'obj',i+3)){let p=i-1;while(p>=0&&PDF_CH[b[p]]===1)p--;let e=p;while(p>=0&&digit(b[p]))p--;if(p===e||e-p>5)continue;let q=p;while(q>=0&&PDF_CH[b[q]]===1)q--;if(q===p)continue;e=q;while(q>=0&&digit(b[q]))q--;if(q===e||e-q>10)continue;
   const num=Number(pdfLatin(b,q+1,e+1));this.xref.set(num,{pos:q+1,gen:0});found.push([num,q+1])}
  // Chi ha chiesto la riparazione mette in memoria la sua promessa subito dopo: si toglie, o aspetterebbe sé stessa.
  await null;this.cache.clear();this.packs.clear();
  // I flussi di oggetti compressi e i dizionari finali, nell'ordine del file.
  let root=null,cat=null;const keep=d=>{for(const [k,v] of d.map)if(['Root','Encrypt','ID','Info'].includes(k))this.trailer.map.set(k,v)};
  for(let i=pdfFind(b,'trailer');i>=0;i=pdfFind(b,'trailer',i+7)){try{const d=new PdfLexer(b,i+7).next();if(d instanceof PdfDict&&d.has('Root')){keep(d);root=d}}catch(e){}}
  const packs=[];for(const [num,pos] of found){if(this.xref.get(num)?.pos!==pos)continue;const v=this.parseAt(pos)?.value,d=v instanceof PdfStream?v.dict:v;if(!(d instanceof PdfDict))continue;const t=d.get('Type');
   if(pdfIsName(t,'XRef')&&!root)keep(d);else if(pdfIsName(t,'ObjStm')&&v instanceof PdfStream)packs.push([num,pos]);else if(pdfIsName(t,'Catalog'))cat=new PdfRef(num,0)}
  if(this.setup&&!this.crypt)await this.setup();
  for(const [num,pos] of packs)for(const [id] of await this.pack(num)){const e=this.xref.get(id);if(!e||e.pos!==undefined&&e.pos<pos||e.from<pos)this.xref.set(id,{pack:num,index:0,from:pos})}
  const r=this.trailer.get('Root');if(!((await this.get(r)) instanceof PdfDict&&(await this.get(r)).has('Pages'))){if(!cat)for(const n of this.xref.keys()){const v=await this.object(n);if(v instanceof PdfDict&&pdfIsName(v.get('Type'),'Catalog'))cat=new PdfRef(n,0)}if(cat)this.trailer.map.set('Root',cat)}}

 async get(x){for(let i=0;x instanceof PdfRef;i++){if(i>20)return null;x=await this.object(x.num)}return x??null}
 // Il valore della prima chiave presente tra quelle date (nome intero, poi abbreviazione).
 async key(d,...names){if(d instanceof PdfStream)d=d.dict;if(!(d instanceof PdfDict))return null;for(const n of names)if(d.has(n))return this.get(d.get(n));return null}
 async list(x){x=await this.get(x);return Array.isArray(x)?Promise.all(x.map(v=>this.get(v))):[]}
 // Decifra e applica i filtri; deep risolve i filtri scritti come riferimenti.
 async decode(s,deep=true){let d=s.dict;if(deep){d=new PdfDict(new Map(d.map));for(const k of ['Filter','F','DecodeParms','DP'])if(d.has(k)){let v=await this.get(d.get(k));if(Array.isArray(v))v=await this.list(v);const open=async p=>{if(!(p instanceof PdfDict))return p;const m=new Map();for(const [n,x] of p.map)m.set(n,n==='JBIG2Globals'?x:await this.get(x));return new PdfDict(m)};d.map.set(k,Array.isArray(v)?await Promise.all(v.map(open)):await open(v))}}
  const bytes=this.crypt&&s.num>=0?await this.crypt.stream(s):s.bytes;return pdfDecode(new PdfStream(d,bytes),(c,x)=>this.warn(c,x),{limits:this.limits})}
 async stream(x){const s=await this.get(x);return s instanceof PdfStream?(await this.decode(s)).bytes:new Uint8Array(0)}

 async readPages(){const out=[],seen=new Set(),root=await this.get(this.trailer.get('Root')),KEYS=['Resources','MediaBox','CropBox','Rotate'];
  const walk=async(x,up,deep)=>{const d=await this.get(x);if(!(d instanceof PdfDict)||deep>this.limits.depth||out.length>=2e5)return;const v={...up};for(const k of KEYS)if(d.has(k))v[k]=d.get(k);
   if(d.has('Kids')&&!pdfIsName(d.get('Type'),'Page')){if(seen.has(d))return;seen.add(d);for(const k of pdfList(await this.get(d.get('Kids'))))await walk(k,v,deep+1)}
   else if(!pdfIsName(d.get('Type'),'Pages'))out.push(await this.pageOf(x instanceof PdfRef?x:null,d,v))};
  await walk(await this.key(root,'Pages')&&root.get('Pages'),{},0);return out}
 async pageOf(ref,dict,v){const media=await this.box(v.MediaBox)||[0,0,595,842],crop=await this.box(v.CropBox);let box=media;
  if(crop){const c=[Math.max(media[0],crop[0]),Math.max(media[1],crop[1]),Math.min(media[2],crop[2]),Math.min(media[3],crop[3])];if(c[2]-c[0]>.01&&c[3]-c[1]>.01)box=c}
  const rot=await this.get(v.Rotate),res=await this.get(v.Resources);return {ref,dict,box,rotate:typeof rot==='number'?((Math.round(rot/90)*90)%360+360)%360:0,resources:res instanceof PdfDict?res:new PdfDict()}}
 async box(x){const a=await this.list(x);if(a.length<4||!a.slice(0,4).every(n=>typeof n==='number'))return null;const b=[Math.min(a[0],a[2]),Math.min(a[1],a[3]),Math.max(a[0],a[2]),Math.max(a[1],a[3])];return b[2]-b[0]>.01&&b[3]-b[1]>.01?b:null}
 async loosePages(){const out=[];for(const n of [...this.xref.keys()].sort((a,b)=>a-b)){const d=await this.object(n);if(!(d instanceof PdfDict)||!pdfIsName(d.get('Type'),'Page'))continue;
   const v={},seen=new Set();for(let p=d;p instanceof PdfDict&&!seen.has(p);p=await this.key(p,'Parent')){seen.add(p);for(const k of ['Resources','MediaBox','CropBox','Rotate'])if(!(k in v)&&p.has(k))v[k]=p.get(k)}out.push(await this.pageOf(new PdfRef(n,0),d,v))}return out}
}
// Apre un PDF. Errori con code: non-pdf, password, cifratura-non-disponibile, senza-pagine.
async function pdfOpen(bytes,{password='',limits={}}={}){const doc=new PdfDoc(bytes,limits);
 try{await doc.readXref()}catch(e){await doc.repair()}
 if(!doc.xref.size)throw pdfError('non-pdf','Il file non è un PDF');
 try{doc.pages=await doc.readPages()}catch(e){if(e.code)throw e}
 if(!doc.pages.length&&!doc.repaired){await doc.repair();doc.pages=await doc.readPages()}
 if(!doc.pages.length)doc.pages=await doc.loosePages();
 if(!doc.pages.length)throw pdfError('senza-pagine','Il PDF non contiene pagine');return doc}
