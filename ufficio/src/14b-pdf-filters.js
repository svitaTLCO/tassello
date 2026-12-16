// Motore PDF, filtri: Flate (del browser, con un decompressore nostro per i dati rovinati), LZW, ASCII85, ASCIIHex,
// RunLength e predittori. I filtri delle immagini (JPEG, JPEG 2000, CCITT, JBIG2) fermano la catena: li apre chi disegna.
const PDF_FILTER_SHORT={__proto__:null,Fl:'FlateDecode',LZW:'LZWDecode',A85:'ASCII85Decode',AHx:'ASCIIHexDecode',RL:'RunLengthDecode',CCF:'CCITTFaxDecode',DCT:'DCTDecode'};
const PDF_IMAGE_FILTERS={__proto__:null,DCTDecode:'jpeg',JPXDecode:'jpx',CCITTFaxDecode:'ccitt',JBIG2Decode:'jbig2'};
const pdfList=v=>v==null?[]:Array.isArray(v)?v:[v];
// Byte in crescita con un tetto: oltre il tetto full diventa vero e il resto si scarta.
class PdfSink{constructor(limit,size=4096){this.limit=limit;this.a=new Uint8Array(Math.min(limit,Math.max(64,size)));this.n=0;this.full=false}
 room(k){if(this.n+k>this.limit){this.full=true;return false}if(this.n+k>this.a.length){const b=new Uint8Array(Math.min(this.limit,Math.max(this.n+k,this.a.length*2)));b.set(this.a.subarray(0,this.n));this.a=b}return true}
 put(c){if(this.n<this.a.length||this.room(1))this.a[this.n++]=c}
 add(u){if(!this.room(u.length))u=u.subarray(0,this.limit-this.n);if(u.length){this.room(u.length);this.a.set(u,this.n);this.n+=u.length}}
 bytes(){return this.a.subarray(0,this.n)}}

// Applica i filtri nell'ordine. Restituisce i byte e, se la catena arriva a un'immagine compressa, image {kind, parms}.
async function pdfDecode(stream,warn,{limits=PDF_LIMITS}={}){const d=stream.dict,names=pdfList(d.get('Filter')??d.get('F')),parms=pdfList(d.get('DecodeParms')??d.get('DP'));let bytes=stream.bytes;
 const big=r=>{if(r.full)warn('flusso-troppo-grande');return r.bytes()};
 for(let i=0;i<names.length;i++){const raw=names[i]?.name,f=PDF_FILTER_SHORT[raw]||raw,p=parms[i] instanceof PdfDict?parms[i]:new PdfDict();
  if(PDF_IMAGE_FILTERS[f])return {bytes,image:{kind:PDF_IMAGE_FILTERS[f],parms:p}};
  const num=(k,v)=>typeof p.get(k)==='number'?p.get(k):v;
  if(f==='FlateDecode')bytes=await pdfFlate(bytes,warn,limits.stream);
  else if(f==='LZWDecode')bytes=big(pdfLzwSink(bytes,num('EarlyChange',1),limits.stream));
  else if(f==='ASCII85Decode')bytes=pdfAscii85(bytes);
  else if(f==='ASCIIHexDecode')bytes=pdfAsciiHex(bytes);
  else if(f==='RunLengthDecode')bytes=big(pdfRunSink(bytes,limits.stream));
  else if(f==='Crypt')continue;
  else{warn('filtro-sconosciuto',raw);return {bytes,image:null}}
  if((f==='FlateDecode'||f==='LZWDecode')&&num('Predictor',1)>1)bytes=pdfPredictor(bytes,{Predictor:num('Predictor',1),Colors:num('Colors',1),BitsPerComponent:num('BitsPerComponent',8),Columns:num('Columns',1)})}
 return {bytes,image:null}}
// Prima il browser; se si ferma (dati troncati, checksum errato, byte in coda) riprova il decompressore nostro, che tiene il buono.
async function pdfFlate(bytes,warn,limit){if(!bytes.length)return bytes;
 const sink=new PdfSink(limit,bytes.length*4);let good=true;
 try{const ds=new DecompressionStream('deflate'),w=ds.writable.getWriter(),r=ds.readable.getReader();w.write(bytes).catch(()=>{});w.close().catch(()=>{});
  for(;;){const {done,value}=await r.read();if(done)break;sink.add(value);if(sink.full){r.cancel().catch(()=>{});break}}}catch(e){good=false}
 if(good){if(sink.full)warn('flusso-troppo-grande');return sink.bytes()}
 const o=pdfInflate(bytes,limit);if(o.full)warn('flusso-troppo-grande');else if(!o.ok)warn('flusso-troncato');return o.bytes}

// Flate senza il browser: si ferma al primo errore e restituisce quello che ha letto (ok dice se è arrivato in fondo).
const PDF_INF=(()=>{const mk=(base,ex)=>{const o=[];let v=base;for(const e of ex){o.push([v,e]);v+=1<<e}return o};
 const len=mk(3,[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5]);len.push([258,0]);
 const dist=mk(1,[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13]);
 return {len,dist,order:[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]}})();
// Codici canonici: quanti per lunghezza e i simboli in ordine.
function pdfHuff(lens){const count=new Uint16Array(16),offs=new Uint16Array(16),sym=new Uint16Array(lens.length);for(const l of lens)count[l]++;count[0]=0;for(let i=1;i<16;i++)offs[i]=offs[i-1]+count[i-1];lens.forEach((l,i)=>{if(l)sym[offs[l]++]=i});return {count,sym}}
function pdfInflate(b,limit=PDF_LIMITS.stream){let p=(b[0]&15)===8&&(b[0]*256+b[1])%31===0?2:0,acc=0,n=0,ok=false;const out=new PdfSink(limit,b.length*4);
 const bits=k=>{while(n<k){if(p>=b.length)throw 0;acc|=b[p++]<<n;n+=8}const v=acc&((1<<k)-1);acc>>>=k;n-=k;return v};
 const code=h=>{let c=0,first=0,at=0;for(let l=1;l<16;l++){c|=bits(1);const k=h.count[l];if(c-k<first)return h.sym[at+c-first];at+=k;first=first+k<<1;c<<=1}throw 0};
 try{for(let last=0;!last&&!out.full;){last=bits(1);const type=bits(2);
  if(type===0){acc=n=0;if(p+4>b.length)throw 0;const l=b[p]|b[p+1]<<8;if((l^(b[p+2]|b[p+3]<<8))!==65535)throw 0;p+=4;out.add(b.subarray(p,p+l));if(p+l>b.length)throw 0;p+=l;continue}
  if(type===3)throw 0;let L,D;
  if(type===1){const a=new Uint8Array(288).fill(8);a.fill(9,144,256);a.fill(7,256,280);L=pdfHuff(a);D=pdfHuff(new Uint8Array(30).fill(5))}
  else{const nl=bits(5)+257,nd=bits(5)+1,nc=bits(4)+4,cl=new Uint8Array(19);for(let i=0;i<nc;i++)cl[PDF_INF.order[i]]=bits(3);const H=pdfHuff(cl),a=new Uint8Array(nl+nd);
   for(let i=0;i<a.length;){const s=code(H);if(s<16)a[i++]=s;else{const v=s===16?(i?a[i-1]:0):0,r=s===16?3+bits(2):s===17?3+bits(3):11+bits(7);a.fill(v,i,i+=r)}}L=pdfHuff(a.subarray(0,nl));D=pdfHuff(a.subarray(nl))}
  while(!out.full){const s=code(L);if(s<256){out.put(s);continue}if(s===256)break;const le=PDF_INF.len[s-257];if(!le)throw 0;const l=le[0]+bits(le[1]),de=PDF_INF.dist[code(D)];if(!de)throw 0;const d=de[0]+bits(de[1]);if(d>out.n)throw 0;
   if(!out.room(l))break;for(let i=0,a=out.a;i<l;i++,out.n++)a[out.n]=a[out.n-d]}}
  ok=!out.full;
  // Dati rovinati possono sembrare finiti per caso: resta molto da leggere e il checksum non torna.
  p-=n>>3;if(ok&&b.length-p>64){let x=1,y=0;const u=out.bytes();for(let i=0;i<u.length;){for(const e=Math.min(u.length,i+3000);i<e;i++){x+=u[i];y+=x}x%=65521;y%=65521}
   ok=(b[p]<<8|b[p+1])===y&&(b[p+2]<<8|b[p+3])===x}}catch(e){if(e!==0)throw e}
 return {bytes:out.bytes(),ok,full:out.full}}

// LZW a larghezza variabile, dal bit più alto. Ogni voce è la precedente più un byte.
function pdfLzwSink(b,early=1,limit=PDF_LIMITS.stream){const out=new PdfSink(limit,b.length*3),prev=new Uint16Array(4097),len=new Uint16Array(4097),ch=new Uint8Array(4097);for(let i=0;i<256;i++){ch[i]=i;len[i]=1}
 let w=9,next=258,old=-1,acc=0,n=0;const first=c=>{while(len[c]>1)c=prev[c];return ch[c]};
 for(let p=0;;){while(n<w&&p<b.length){acc=(acc<<8|b[p++])&0xFFFFFF;n+=8}if(n<w)break;const c=acc>>n-w&(1<<w)-1;n-=w;
  if(c===256){w=9;next=258;old=-1;continue}if(c===257)break;if(c>=next&&(old<0||c>next)||c>257&&old<0)break;
  if(old>=0&&next<4096){prev[next]=old;len[next]=len[old]+1;ch[next]=c===next?first(old):first(c);next++}
  if(c>=next)break;const l=len[c];if(!out.room(l))break;for(let i=l-1,k=c;i>=0;i--){out.a[out.n+i]=ch[k];k=prev[k]}out.n+=l;old=c;
  while(w<12&&next+early>=1<<w)w++}
 return out}
const pdfLzw=(b,early=1)=>pdfLzwSink(b,early).bytes();
function pdfAscii85(b){const out=new PdfSink(b.length*4+8,b.length);let v=0,k=0;
 for(let i=b[0]===60&&b[1]===126?2:0;i<b.length;i++){const c=b[i];if(c===126)break;if(c===122&&!k){for(let j=0;j<4;j++)out.put(0);continue}if(c<33||c>117)continue;v=v*85+c-33;if(++k===5){out.put(v/16777216&255);out.put(v>>>16&255);out.put(v>>>8&255);out.put(v&255);v=k=0}}
 if(k>1){for(let j=k;j<5;j++)v=v*85+84;for(let j=0;j<k-1;j++)out.put(v/2**(24-8*j)&255)}return out.bytes()}
function pdfAsciiHex(b){const out=[];let h=-1;for(const c of b){if(c===62)break;const v=pdfHex(c);if(v<0)continue;if(h<0)h=v;else{out.push(h*16+v);h=-1}}if(h>=0)out.push(h*16);return Uint8Array.from(out)}
function pdfRunSink(b,limit=PDF_LIMITS.stream){const out=new PdfSink(limit,b.length*2);for(let p=0;p<b.length&&!out.full;){const c=b[p++];if(c===128)break;if(c<128){out.add(b.subarray(p,p+c+1));p+=c+1}else{const k=257-c;if(p<b.length&&out.room(k)){out.a.fill(b[p++],out.n,out.n+k);out.n+=k}}}return out}
const pdfRunLength=b=>pdfRunSink(b).bytes();

// Predittori TIFF (2) e PNG (da 10): ogni riga ricostruita da quella sopra e dai campioni a sinistra.
function pdfPredictor(b,{Predictor:kind,Colors:col,BitsPerComponent:bpc,Columns:w}){if(!(col>0&&bpc>0&&w>0))return b;const bpp=Math.max(1,col*bpc>>3),row=Math.ceil(col*bpc*w/8);
 if(kind===2){const o=Uint8Array.from(b);for(let r=0;r<o.length;r+=row){const e=Math.min(o.length,r+row);
   if(bpc===8)for(let i=r+col;i<e;i++)o[i]+=o[i-col];
   else if(bpc===16)for(let i=r+2*col;i+1<e;i+=2){const v=(o[i]<<8|o[i+1])+(o[i-2*col]<<8|o[i-2*col+1]);o[i]=v>>8;o[i+1]=v}
   else{const left=new Uint8Array(col),m=(1<<bpc)-1;let bit=0;for(let x=0;x<w;x++)for(let c=0;c<col;c++,bit+=bpc){const at=r+(bit>>3),sh=8-bpc-(bit&7);if(at>=e)break;left[c]=left[c]+(o[at]>>sh&m)&m;o[at]=o[at]&~(m<<sh)|left[c]<<sh}}}return o}
 if(kind<10)return b;const rows=Math.ceil(b.length/(row+1)),o=new Uint8Array(rows*row);let end=0;
 for(let y=0;y<rows;y++){const s=y*(row+1),t=b[s],d=y*row,n=Math.min(row,b.length-s-1);end=d+n;
  for(let i=0;i<n;i++){const v=b[s+1+i],a=i>=bpp?o[d+i-bpp]:0,u=y?o[d+i-row]:0;
   if(t===1)o[d+i]=v+a;else if(t===2)o[d+i]=v+u;else if(t===3)o[d+i]=v+(a+u>>1);
   else if(t===4){const c=y&&i>=bpp?o[d+i-row-bpp]:0,q=a+u-c,x=Math.abs(q-a),yy=Math.abs(q-u),z=Math.abs(q-c);o[d+i]=v+(x<=yy&&x<=z?a:yy<=z?u:c)}else o[d+i]=v}}
 return o.subarray(0,Math.max(0,end))}
