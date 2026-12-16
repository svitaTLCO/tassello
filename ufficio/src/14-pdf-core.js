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
