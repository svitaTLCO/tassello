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
// spent somma i byte usciti da ogni passaggio, non solo dall'ultimo: un flusso può gonfiarsi e svuotarsi.
async function pdfDecode(stream,warn,{limits=PDF_LIMITS,pause=()=>{}}={}){const d=stream.dict,names=pdfList(d.get('Filter')??(d.get('F') instanceof PdfStr||d.get('F') instanceof PdfDict?null:d.get('F'))),parms=pdfList(d.get('DecodeParms')??d.get('DP'));let bytes=stream.bytes,spent=0;const none=new Uint8Array(0),away=d.get('F');if(away instanceof PdfStr||away instanceof PdfDict){warn('flusso-esterno');return {bytes:none,image:null,spent}}
 const big=r=>{if(r.full)warn('flusso-troppo-grande');else if(r.bad)warn('flusso-troncato');return r.bytes()};
 for(let i=0;i<names.length;i++){const raw=names[i]?.name,f=PDF_FILTER_SHORT[raw]||raw,p=parms[i] instanceof PdfDict?parms[i]:new PdfDict(),most=Math.max(0,Math.min(limits.stream,(limits.room??limits.total)-spent));
  if(PDF_IMAGE_FILTERS[f]&&i<names.length-1)warn('filtro-sconosciuto',names[i+1]?.name);if(PDF_IMAGE_FILTERS[f])return {bytes,image:{kind:PDF_IMAGE_FILTERS[f],parms:p},spent};
  const num=(k,v)=>typeof p.get(k)==='number'?p.get(k):v;
  if(f==='FlateDecode')bytes=await pdfFlate(bytes,warn,most,pause);
  else if(f==='LZWDecode')bytes=big(await pdfLzwSink(bytes,num('EarlyChange',1),most,pause));
  else if(f==='ASCII85Decode')bytes=big(await pdfA85Sink(bytes,most,pause));
  else if(f==='ASCIIHexDecode')bytes=big(await pdfHexSink(bytes,most,pause));
  else if(f==='RunLengthDecode')bytes=big(await pdfRunSink(bytes,most,pause));
  else if(f==='BrotliDecode'){const r=await pdfBrotli(bytes,warn,most);if(!r){warn('filtro-sconosciuto',raw);return {bytes:none,image:null,spent}}bytes=r}
  else if(f==='Crypt')continue;
  else{warn('filtro-sconosciuto',raw);return {bytes:none,image:null,spent}}
  if((f==='FlateDecode'||f==='LZWDecode'||f==='BrotliDecode')&&num('Predictor',1)>1)bytes=await pdfPredictor(bytes,{Predictor:num('Predictor',1),Colors:num('Colors',1),BitsPerComponent:num('BitsPerComponent',8),Columns:num('Columns',1)},pause);spent+=bytes.length}
 return {bytes,image:null,spent}}
// Brotli (BrotliDecode, PDF 2.0): lo decomprime il browser dove sa farlo; dove non sa, null.
// Brotli può gonfiare pochi byte fino a centinaia di mega: il tetto segue l'ingresso, come per Flate (al massimo circa 1.100 volte).
async function pdfBrotli(bytes,warn,limit){let ds;try{ds=new DecompressionStream('brotli')}catch(e){return null}const parts=[];let n=0,full=false;limit=Math.min(limit,bytes.length*1100+(1<<20));
 try{const w=ds.writable.getWriter(),r=ds.readable.getReader();w.write(bytes).catch(()=>{});w.close().catch(()=>{});for(;;){const {done,value}=await r.read();if(done)break;full=n+value.length>limit;const v=full?value.subarray(0,limit-n):value;parts.push(v);n+=v.length;if(full){r.cancel().catch(()=>{});break}}}catch(e){warn('flusso-troncato')}
 if(full)warn('flusso-troppo-grande');return parts.length===1?parts[0]:pdfCat(...parts)}
// Prima il browser; se si ferma (dati troncati, checksum errato, byte in coda) riprova il decompressore nostro, che tiene il buono.
async function pdfFlate(bytes,warn,limit,pause){if(!bytes.length)return bytes;
 // I pezzi si uniscono una volta sola, alla fine: niente copie a ogni raddoppio e nessuno spazio tenuto in più.
 const parts=[];let good=true,n=0,full=false;
 try{const ds=new DecompressionStream('deflate'),w=ds.writable.getWriter(),r=ds.readable.getReader();w.write(bytes).catch(()=>{});w.close().catch(()=>{});
  for(;;){const {done,value}=await r.read();if(done)break;full=n+value.length>limit;const v=full?value.subarray(0,limit-n):value;parts.push(v);n+=v.length;if(full){r.cancel().catch(()=>{});break}}}catch(e){good=false}
 if(good){if(full)warn('flusso-troppo-grande');return parts.length===1?parts[0]:pdfCat(...parts)}
 const o=await pdfInflate(bytes,limit,pause);if(o.full)warn('flusso-troppo-grande');else if(!o.ok)warn('flusso-troncato');return o.bytes}

// Flate senza il browser: si ferma al primo errore e restituisce quello che ha letto (ok dice se è arrivato in fondo).
const PDF_INF=(()=>{const mk=(base,ex)=>{const o=[];let v=base;for(const e of ex){o.push([v,e]);v+=1<<e}return o};
 const len=mk(3,[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5]);len.push([258,0]);
 const dist=mk(1,[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13]);
 return {len,dist,order:[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]}})();
// Codici canonici: quanti per lunghezza e i simboli in ordine; fast dà subito simbolo e lunghezza per i codici fino a 10 bit (0 = più lungo o assente).
function pdfHuff(lens){const count=new Uint16Array(16),offs=new Uint16Array(16),sym=new Uint16Array(lens.length),fast=new Uint16Array(1024);for(const l of lens)count[l]++;count[0]=0;for(let i=1;i<16;i++)offs[i]=offs[i-1]+count[i-1];lens.forEach((l,i)=>{if(l)sym[offs[l]++]=i});
 for(let l=1,c=0,at=0;l<=10;l++,c<<=1)for(let i=0;i<count[l];i++,c++,at++){if(c>=1<<l)break;let q=0;for(let k=0;k<l;k++)if(c>>k&1)q|=1<<l-1-k;for(;q<1024;q+=1<<l)if(!fast[q])fast[q]=sym[at]<<4|l}return {count,sym,fast}}
async function pdfInflate(b,limit=PDF_LIMITS.stream,pause=()=>{}){let mark=2e6,blocks=0,p=(b[0]&15)===8&&(b[0]*256+b[1])%31===0?2:0,acc=0,n=0,ok=false;const out=new PdfSink(limit,b.length*4),size=b.length;
 const fill=()=>{while(n<=24&&p<size){acc|=b[p++]<<n;n+=8}},bits=k=>{if(n<k){fill();if(n<k)throw 0}const v=acc&((1<<k)-1);acc>>>=k;n-=k;return v};
 const code=h=>{if(n<15)fill();const e=h.fast[acc&1023];if(e){const l=e&15;if(l>n)throw 0;acc>>>=l;n-=l;return e>>4}let c=0,first=0,at=0;for(let l=1;l<16;l++){c|=bits(1);const k=h.count[l];if(c-k<first)return h.sym[at+c-first];at+=k;first=first+k<<1;c<<=1}throw 0};
 try{for(let last=0;!last&&!out.full;){if(!(++blocks&255))await pause();last=bits(1);const type=bits(2);
  if(type===0){p-=n>>3;acc=n=0;if(p+4>b.length)throw 0;const l=b[p]|b[p+1]<<8;if((l^(b[p+2]|b[p+3]<<8))!==65535)throw 0;p+=4;out.add(b.subarray(p,p+l));if(p+l>b.length)throw 0;p+=l;continue}
  if(type===3)throw 0;let L,D;
  if(type===1){const a=new Uint8Array(288).fill(8);a.fill(9,144,256);a.fill(7,256,280);L=pdfHuff(a);D=pdfHuff(new Uint8Array(30).fill(5))}
  else{const nl=bits(5)+257,nd=bits(5)+1,nc=bits(4)+4,cl=new Uint8Array(19);for(let i=0;i<nc;i++)cl[PDF_INF.order[i]]=bits(3);const H=pdfHuff(cl),a=new Uint8Array(nl+nd);
   for(let i=0;i<a.length;){const s=code(H);if(s<16)a[i++]=s;else{const v=s===16?(i?a[i-1]:0):0,r=s===16?3+bits(2):s===17?3+bits(3):11+bits(7);a.fill(v,i,i+=r)}}L=pdfHuff(a.subarray(0,nl));D=pdfHuff(a.subarray(nl))}
  while(!out.full){if(out.n>mark){mark=out.n+2e6;await pause()}let s=code(L);if(s<256){if(out.n<out.a.length&&out.n<limit)out.a[out.n++]=s;else out.put(s);continue}if(s===256)break;const le=PDF_INF.len[s-257];if(!le)throw 0;const l=le[0]+bits(le[1]),de=PDF_INF.dist[code(D)];if(!de)throw 0;const d=de[0]+bits(de[1]);if(d>out.n)throw 0;
   if(!out.room(l))break;for(let i=0,a=out.a;i<l;i++,out.n++)a[out.n]=a[out.n-d]}}
  ok=!out.full;
  // Dati rovinati possono sembrare finiti per caso: resta molto da leggere e il checksum non torna.
  p-=n>>3;if(ok&&b.length-p>64){let x=1,y=0;const u=out.bytes();for(let i=0;i<u.length;){if(!(i%3e6))await pause();for(const e=Math.min(u.length,i+3000);i<e;i++){x+=u[i];y+=x}x%=65521;y%=65521}
   ok=(b[p]<<8|b[p+1])===y&&(b[p+2]<<8|b[p+3])===x}}catch(e){if(e!==0)throw e}
 return {bytes:out.bytes(),ok,full:out.full}}

// LZW a larghezza variabile, dal bit più alto. Ogni voce è la precedente più un byte.
async function pdfLzwSink(b,early=1,limit=PDF_LIMITS.stream,pause=()=>{}){const out=new PdfSink(limit,b.length*3),prev=new Uint16Array(4097),len=new Uint16Array(4097),ch=new Uint8Array(4097);for(let i=0;i<256;i++){ch[i]=i;len[i]=1}
 let w=9,next=258,old=-1,acc=0,n=0;const first=c=>{while(len[c]>1)c=prev[c];return ch[c]};
 for(let p=0,t=1;;t++){if(!(t&4095))await pause();while(n<w&&p<b.length){acc=(acc<<8|b[p++])&0xFFFFFF;n+=8}if(n<w)break;const c=acc>>n-w&(1<<w)-1;n-=w;
  if(c===256){w=9;next=258;old=-1;continue}if(c===257)break;if(c>=next&&(old<0||c>next)||c>257&&old<0){out.bad=true;break}
  if(old>=0&&next<4096){prev[next]=old;len[next]=len[old]+1;ch[next]=c===next?first(old):first(c);next++}
  if(c>=next)break;const l=len[c];if(!out.room(l))break;for(let i=l-1,k=c;i>=0;i--){out.a[out.n+i]=ch[k];k=prev[k]}out.n+=l;old=c;
  while(w<12&&next+early>=1<<w)w++}
 return out}
async function pdfA85Sink(b,limit=PDF_LIMITS.stream,pause=()=>{}){const out=new PdfSink(limit,b.length);let v=0,k=0;const bad=()=>{out.bad=true};
 for(let i=b[0]===60&&b[1]===126?2:0;i<b.length&&!out.full;i++){if(!(i&524287))await pause();const c=b[i];if(c===126)break;if(c===122&&!k){for(let j=0;j<4;j++)out.put(0);continue}if(c<33||c>117){if(PDF_CH[c]!==1)bad();continue}v=v*85+c-33;if(++k===5){if(v>4294967295)bad();out.put(v/16777216&255);out.put(v>>>16&255);out.put(v>>>8&255);out.put(v&255);v=k=0}}
 if(k===1)bad();if(k>1){for(let j=k;j<5;j++)v=v*85+84;for(let j=0;j<k-1;j++)out.put(v/2**(24-8*j)&255)}return out}
async function pdfHexSink(b,limit=PDF_LIMITS.stream,pause=()=>{}){const out=new PdfSink(limit,b.length+1>>1);let h=-1;for(let i=0;i<b.length&&!out.full;i++){if(!(i&524287))await pause();const c=b[i];if(c===62)break;const v=pdfHex(c);if(v<0){if(PDF_CH[c]!==1)out.bad=true;continue}if(h<0)h=v;else{out.put(h*16+v);h=-1}}if(h>=0)out.put(h*16);return out}
async function pdfRunSink(b,limit=PDF_LIMITS.stream,pause=()=>{}){const out=new PdfSink(limit,b.length*2);for(let p=0,t=1;p<b.length&&!out.full;t++){if(!(t&16383))await pause();const c=b[p++];if(c===128)break;if(c<128){if(p+c>=b.length)out.bad=true;out.add(b.subarray(p,p+c+1));p+=c+1}else{const k=257-c;if(p>=b.length)out.bad=true;else if(out.room(k)){out.a.fill(b[p++],out.n,out.n+k);out.n+=k}}}return out}

// Predittori TIFF (2) e PNG (da 10): ogni riga ricostruita da quella sopra e dai campioni a sinistra.
async function pdfPredictor(b,{Predictor:kind,Colors:col,BitsPerComponent:bpc,Columns:w},pause=()=>{}){if(!(col>0&&col<=256&&bpc>0&&bpc<=16&&w>0))return b;const bpp=col*bpc+7>>3,row=Math.max(1,Math.min(b.length,Math.ceil(col*bpc*w/8))),beat=Math.max(1,262144/row|0);
 if(kind===2){const o=Uint8Array.from(b),left=new Uint8Array(col);for(let r=0,y=1;r<o.length;r+=row,y++){if(!(y%beat))await pause();const e=Math.min(o.length,r+row);
   if(bpc===8)for(let i=r+col;i<e;i++)o[i]+=o[i-col];
   else if(bpc===16)for(let i=r+2*col;i+1<e;i+=2){const v=(o[i]<<8|o[i+1])+(o[i-2*col]<<8|o[i-2*col+1]);o[i]=v>>8;o[i+1]=v}
   else{const m=(1<<bpc)-1;left.fill(0);let bit=0;for(let x=0;x<w&&r+(bit>>3)<e;x++)for(let c=0;c<col;c++,bit+=bpc){const at=r+(bit>>3),sh=8-bpc-(bit&7);if(at>=e)break;left[c]=left[c]+(o[at]>>sh&m)&m;o[at]=o[at]&~(m<<sh)|left[c]<<sh}}}return o}
 if(kind<10)return b;const rows=Math.ceil(b.length/(row+1)),o=new Uint8Array(rows*row);let end=0;
 for(let y=0;y<rows;y++){if(!(y%beat))await pause();const s=y*(row+1),t=b[s],d=y*row,n=Math.min(row,b.length-s-1);end=d+n;
  const z=s+1,m=Math.min(bpp,n),up=d-row;
  if(t===1){for(let i=0;i<m;i++)o[d+i]=b[z+i];for(let i=m;i<n;i++)o[d+i]=b[z+i]+o[d+i-bpp]}
  else if(t===2&&y)for(let i=0;i<n;i++)o[d+i]=b[z+i]+o[up+i];
  else if(t===3){for(let i=0;i<m;i++)o[d+i]=b[z+i]+(y?o[up+i]>>1:0);if(y)for(let i=m;i<n;i++)o[d+i]=b[z+i]+(o[d+i-bpp]+o[up+i]>>1);else for(let i=m;i<n;i++)o[d+i]=b[z+i]+(o[d+i-bpp]>>1)}
  else if(t===4&&y){for(let i=0;i<m;i++)o[d+i]=b[z+i]+o[up+i];for(let i=m;i<n;i++){const a=o[d+i-bpp],u=o[up+i],c=o[up+i-bpp];let x=u-c,q=a-c,w=x+q;if(x<0)x=-x;if(q<0)q=-q;if(w<0)w=-w;o[d+i]=b[z+i]+(x<=q&&x<=w?a:q<=w?u:c)}}
  else if(t===4){for(let i=0;i<m;i++)o[d+i]=b[z+i];for(let i=m;i<n;i++)o[d+i]=b[z+i]+o[d+i-bpp]}
  else if(n>0)o.set(b.subarray(z,z+n),d)}
 return o.subarray(0,Math.max(0,end))}
// CCITT, gruppi 3 e 4. I codici della norma T.4 sono in base 36, con un 1 davanti che ne segna la lunghezza: bianchi, neri, comuni.
const PDF_FAX=(()=>{const [W,B,X]=['8l 1z n o r s u v 1f 1g 13 14 20 1v 38 39 2y 2z 4n 3w 3s 47 3n 3o 4o 4r 43 4k 48 76 77 7u 7v 7m 7n 7o 7p 7q 7r 88 89 8a 8b 8c 8d 78 79 7e 7f 9e 9f 9g 9h 84 85 9k 9l 9m 9n 96 97 8i 8j 8k 1n 1e 2f 53 8m 8n 9w 9x a0 9z jw jx k2 k3 k4 k5 k6 k7 k8 k9 ka kb ig ih ii 2g ij','tz a 7 6 b j i z 1x 1w 3o 3p 3r 78 7b ew t3 t4 so 1nr 1ns 1nw 1mf 1m0 1lj 1lk 3be 3bf 3bg 3bh 38o 38p 38q 38r 3bm 3bn 3bo 3bp 3bq 3br 38s 38t 3bu 3bv 384 385 386 387 38k 38l 382 383 36s 37b 37c 36v 36w 388 389 36z 370 38a 38m 38n sv 3bc 3bd 38b 377 378 379 6ek 6el 6dm 6dn 6do 6dp 6eq 6er 6es 6et 6eu 6ev 6du 6dv 6dw 6dx 6e2 6e3 6ec 6ed','1l4 1l8 1l9 36a 36b 36c 36d 36e 36f 36k 36l 36m 36n'].map(s=>s.split(' ').map(c=>parseInt(c,36)));
 return [W,B].map(l=>{const t=new Int32Array(8192).fill(-1),put=(c,run)=>{const n=31-Math.clz32(c),at=(c-(1<<n))<<(13-n);t.fill(run<<4|n,at,at+(1<<(13-n)))};l.forEach((c,i)=>put(c,i<64?i:(i-63)*64));X.forEach((c,i)=>put(c,1792+64*i));return t})})();
// Una riga è l'elenco dei punti in cui cambia colore, partendo dal bianco.
class PdfFax{
 constructor(b,cols,pos=0,end=b.length){this.b=b;this.cols=cols;this.p=pos*8;this.end=end*8}
 peek(n){const b=this.b,i=this.p>>3;return (b[i]<<16|b[i+1]<<8|b[i+2])>>(24-(this.p&7)-n)&((1<<n)-1)}
 length(c){for(let t=0;;){const v=PDF_FAX[c][this.peek(13)];if(v<0||this.p>=this.end)return -1;this.p+=v&15;t+=v>>4;if(v>>4<64)return t}}
 row1(cur){for(let x=0,c=0;x<this.cols;c^=1){const r=this.length(c);if(r<0)return false;x+=r;cur.push(Math.min(x,this.cols))}return true}
 row2(ref,cur){const n=this.cols;let a=-1,c=0,i=0;while(a<n){if(this.p>=this.end)return false;i=Math.max(0,i-3);if((i&1)!==c)i++;while((ref[i]??n)<=a&&(ref[i]??n)<n)i+=2;const b1=ref[i]??n,v=this.peek(7);let d;
   if(v>>6){d=0;this.p++}else if(v>>4===3){d=1;this.p+=3}else if(v>>4===2){d=-1;this.p+=3}
   else if(v>>4===1){this.p+=3;const r=this.length(c),s=r<0?-1:this.length(c^1);if(s<0)return false;a=Math.max(a,0)+r;cur.push(Math.min(a,n));a+=s;cur.push(Math.min(a,n));continue}
   else if(v>>3===1){this.p+=4;a=ref[i+1]??n;continue}
   else if(v>>1===3){d=2;this.p+=6}else if(v>>1===2){d=-2;this.p+=6}else if(v===3){d=3;this.p+=7}else if(v===2){d=-3;this.p+=7}else return false;
   a=pdfFaxAt(b1+d,Math.max(a,0),n);cur.push(a);c^=1}return true}
 // La fine di riga (undici zeri e un uno), con gli eventuali zeri di riempimento prima.
 eol(){const p=this.p,b=this.b;while(this.p<this.end&&this.peek(12)===0){const i=this.p>>3;this.p+=this.p&7||b[i+1]||b[i+2]?1:8}if(this.peek(12)===1&&this.p<this.end){this.p+=12;return true}this.p=p;return false}
}
const pdfFaxAt=(v,a,b)=>v<a?a:v>b?b:v;
// Restituisce righe a un bit per punto. Le righe mancanti fino a height restano bianche, con avviso.
async function pdfCcitt(bytes,{K=0,Columns=1728,Rows=0,BlackIs1=false,EncodedByteAlign=false}={},height=0,warn=()=>{},limit=PDF_LIMITS.stream,pause=()=>{}){
 const cols=pdfFaxAt(Math.floor(Columns)||1728,1,1<<20),n=(cols+7)>>3,rows=height||Rows||0,f=new PdfFax(bytes,cols),sink=new PdfSink(rows?Math.min(limit,rows*n):limit),white=BlackIs1?0:255;let ref=[],y=0,bad=false,lines=false;
 const line=new Uint8Array(n),beat=pdfFaxAt(4e5/cols|0,1,1024);
 for(;!rows||y<rows;y++){if(!(y%beat))await pause();let two=K<0;
  if(K<0){if(EncodedByteAlign)f.p=f.p+7&~7;if(f.p>=f.end||f.peek(12)===1)break}
  else{let e=f.eol();if(!e&&EncodedByteAlign){f.p=f.p+7&~7;e=f.eol()}if(e){lines=true;if(K>0)two=!f.peek(1),f.p++;if(f.peek(12)===1)break}else if(K>0)two=!f.peek(1),f.p++;if(f.p>=f.end)break}
  let cur=[];if(!(two?f.row2(ref,cur):f.row1(cur))){bad=true;if(K<0||!lines)break;while(f.p<f.end&&f.peek(12)!==1)if(!(++f.p&0xFFFFF))await pause();if(f.p>=f.end)break;cur=ref}
  line.fill(white);pdfFaxPaint(cur,cols,(a,b)=>{for(let x=a;x<b;){if(!(x&7)&&b-x>=8){line[x>>3]=255-white;x+=8}else{line[x>>3]^=128>>(x&7);x++}}});
  sink.add(line);if(sink.full)break;ref=cur}
 if(rows&&y<rows){bad=true;const k=Math.min((rows-y)*n,sink.limit-sink.n);if(sink.room(k)){sink.a.fill(white,sink.n,sink.n+k);sink.n+=k}}
 if(bad)warn('immagine-incompleta');return sink.bytes()}
function pdfFaxPaint(cur,cols,fn){for(let i=0;i<cur.length;i+=2)if(cur[i]<cols)fn(cur[i],cur[i+1]??cols)}

// JBIG2 (T.88). Le immagini parziali hanno un byte per punto, 1 = nero.
// Decodificatore aritmetico: lo stato di un contesto è un byte, indice nella tabella per due più il simbolo probabile.
const PDF_QE=[0x5601,0x3401,0x1801,0x0AC1,0x0521,0x0221,0x5601,0x5401,0x4801,0x3801,0x3001,0x2401,0x1C01,0x1601,0x5601,0x5401,0x5101,0x4801,0x3801,0x3401,0x3001,0x2801,0x2401,0x2201,0x1C01,0x1801,0x1601,0x1401,0x1201,0x1101,0x0AC1,0x09C1,0x08A1,0x0521,0x0441,0x02A1,0x0221,0x0141,0x0111,0x0085,0x0049,0x0025,0x0015,0x0009,0x0005,0x0001,0x5601];
const PDF_QL=[1,6,9,12,29,33,6,14,14,14,17,18,20,21,14,14,15,16,17,18,19,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,46];
const PDF_QNEXT=(()=>{const up=new Uint8Array(94),down=new Uint8Array(94);for(let i=0;i<47;i++)for(let m=0;m<2;m++){up[i*2+m]=(i===5?38:i===13?29:i>=45?i:i+1)*2+m;down[i*2+m]=PDF_QL[i]*2+(i===0||i===6||i===14?1-m:m)}return {up,down}})();
class PdfArith{
 constructor(b,p,end){this.b=b;this.p=p;this.end=end;this.dry=0;this.c=(p<end?b[p]:255)<<16;this.ct=0;this.load();this.c<<=7;this.ct-=7;this.a=0x8000}
 at(i){return i<this.end?this.b[i]:255}
 load(){if(this.at(this.p)===255){if(this.at(this.p+1)>143){this.c+=0xFF00;this.ct=8;if(++this.dry>4000&&!this.quiet)throw Error('JBIG2 finito')}else{this.p++;this.c+=this.at(this.p)<<9;this.ct=7}}else{this.p++;this.c+=this.at(this.p)<<8;this.ct=8}}
 bit(cx,i){const s=cx[i],q=PDF_QE[s>>1];let d=s&1;this.a-=q;
  if((this.c>>>16)<q){if(this.a<q)cx[i]=PDF_QNEXT.up[s];else{d^=1;cx[i]=PDF_QNEXT.down[s]}this.a=q}
  else{this.c-=q<<16;if(this.a&0x8000)return d;if(this.a<q){d^=1;cx[i]=PDF_QNEXT.down[s]}else cx[i]=PDF_QNEXT.up[s]}
  do{if(!this.ct)this.load();this.a<<=1;this.c<<=1;this.ct--}while(!(this.a&0x8000));return d}
}
// Tabelle di Huffman B.1-B.15: valore iniziale, lunghezza del codice, bit che seguono; in fondo i valori oltre i due estremi e «fine» (senza valore).
const PDF_JB_TABLES=['0,1,4 16,2,8 272,3,16 65808,3,32,1','0,1,0 1,2,0 2,3,0 3,4,3 11,5,6 75,6,32,1 ,6','-256,8,8 0,1,0 1,2,0 2,3,0 3,4,3 11,5,6 -257,8,32,-1 75,7,32,1 ,6','1,1,0 2,2,0 3,3,0 4,4,3 12,5,6 76,5,32,1','-255,7,8 1,1,0 2,2,0 3,3,0 4,4,3 12,5,6 -256,7,32,-1 76,6,32,1',
 '-2048,5,10 -1024,4,9 -512,4,8 -256,4,7 -128,5,6 -64,5,5 -32,4,5 0,2,7 128,3,7 256,3,8 512,4,9 1024,4,10 -2049,6,32,-1 2048,6,32,1','-1024,4,9 -512,3,8 -256,4,7 -128,5,6 -64,5,5 -32,4,5 0,4,5 32,5,5 64,5,6 128,4,7 256,3,8 512,3,9 1024,3,10 -1025,5,32,-1 2048,5,32,1',
 '-15,8,3 -7,9,1 -5,8,1 -3,9,0 -2,7,0 -1,4,0 0,2,1 2,5,0 3,6,0 4,3,4 20,6,1 22,4,4 38,4,5 70,5,6 134,5,7 262,6,7 390,7,8 646,6,10 -16,9,32,-1 1670,9,32,1 ,2','-31,8,4 -15,9,2 -11,8,2 -7,9,1 -5,7,1 -3,4,1 -1,3,1 1,3,1 3,5,1 5,6,1 7,3,5 39,6,2 43,4,5 75,4,6 139,5,7 267,5,8 523,6,8 779,7,9 1291,6,11 -32,9,32,-1 3339,9,32,1 ,2',
 '-21,7,4 -5,8,0 -4,7,0 -3,5,0 -2,2,2 2,5,0 3,6,0 4,7,0 5,8,0 6,2,6 70,5,5 102,6,5 134,6,6 198,6,7 326,6,8 582,6,9 1094,6,10 2118,7,11 -22,8,32,-1 4166,8,32,1 ,2','1,1,0 2,2,1 4,4,0 5,4,1 7,5,1 9,5,2 13,6,2 17,7,2 21,7,3 29,7,4 45,7,5 77,7,6 141,7,32,1','1,1,0 2,2,0 3,3,1 5,5,0 6,5,1 8,6,1 10,7,0 11,7,1 13,7,2 17,7,3 25,7,4 41,8,5 73,8,32,1',
 '1,1,0 2,3,0 3,4,0 4,5,0 5,4,1 7,3,3 15,6,1 17,6,2 21,6,3 29,6,4 45,6,5 77,7,6 141,7,32,1','-2,3,0 -1,3,0 0,1,0 1,3,0 2,3,0','-24,7,4 -8,6,2 -4,5,1 -2,4,0 -1,3,0 0,1,0 1,3,0 2,4,0 3,5,1 5,6,2 9,7,4 -25,7,32,-1 25,7,32,1'].map(t=>t.split(' ').map(l=>l.split(',').map(v=>v===''?null:+v)));
// Assegna i codici dalle lunghezze: mappa da (1 seguito dal codice) alla riga della tabella.
function pdfPrefix(lines){const m=new Map(),max=Math.max(0,...lines.map(l=>l[1]));let code=0;for(let n=1;n<=max;n++){code*=2;for(const l of lines)if(l[1]===n)m.set(2**n+code++,l)}return m}
const pdfJbTable=n=>{const t=PDF_JB_TABLES[n-1];return t.codes||(t.codes=pdfPrefix(t))};
class PdfBits{constructor(b,p,end){this.b=b;this.p=p*8;this.end=end*8}
 bit(){if(this.p>=this.end)throw Error('JBIG2 finito');return this.b[this.p>>3]>>(7-(this.p++&7))&1}
 bits(n){let v=0;while(n--)v=v*2+this.bit();return v}
 align(){this.p=this.p+7&~7;return this.p>>3}
 code(m){let k=1;for(let i=0;i<40;i++){k=k*2+this.bit();const l=m.get(k);if(l)return l}throw Error('JBIG2 codice')}
 value(m){const l=this.code(m);if(l[0]===null)return null;const v=this.bits(l[2]);return l[3]===-1?l[0]-v:l[0]+v}}
const pdfMap=(w,h,limit=PDF_LIMITS.image)=>{if(!(w>=0&&h>=0&&w*h<=limit))throw Object.assign(Error('JBIG2 troppo grande'),{big:true});return {w,h,d:new Uint8Array(w*h)}};
const pdfLog2=n=>{let k=0;while(2**k<n)k++;return k};
// I vicini di ogni modello, per righe: primo bit, riga, colonna che entra. I punti adattivi sono bit scelti dal file.
const PDF_JB_GEN=[{rows:[[4,1,3],[11,2,2]],size:16,at:[4,10,11,15],def:'3,-1,-3,-1,2,-2,-2,-2',typ:0x9B25},{rows:[[3,1,3],[9,2,2]],size:13,at:[3],def:'3,-1',typ:0x795},{rows:[[2,1,2],[7,2,1]],size:10,at:[2],def:'2,-1',typ:0xE5},{rows:[[4,1,2]],size:10,at:[4],def:'2,-1',typ:0x195},{rows:[[4,1,1]],size:16,at:[1,2,3,6,7,8,9,10,11,12,13,14],def:'',typ:0x9B25}];

class PdfJbig2{
 constructor(hint,warn,pause){this.pause=pause||(()=>{});this.hint=hint;this.warn=warn;this.left=this.mark=25e7;this.segs=new Map();this.page=null}
 async read(b){let p=0;const u32=i=>((b[i]<<24|b[i+1]<<16|b[i+2]<<8|b[i+3])>>>0);if(b[0]===0x97&&b[1]===0x4A&&b[2]===0x42)p=b[8]&2?9:13;
  while(p+11<=b.length){const num=u32(p),flags=b[p+4];p+=5;let n=b[p]>>5;if(n===7){n=u32(p)&0x1FFFFFFF;p+=4+((n+8)>>3)}else p++;if(n>b.length)throw Error('JBIG2');const size=num<=256?1:num<=65536?2:4,refs=[];
   for(;n--;p+=size)refs.push(size===1?b[p]:size===2?b[p]<<8|b[p+1]:u32(p));p+=flags&64?4:1;let len=u32(p);p+=4;const s={num,type:flags&63,b,p,refs:refs.map(r=>this.segs.get(r)).filter(Boolean)};
   if(len===0xFFFFFFFF){const mmr=b[p+17]&1,a=mmr?0:255,z=mmr?0:0xAC;let e=p+18;while(e+1<b.length&&!(b[e]===a&&b[e+1]===z))e++;len=e+6-p;s.rows=u32(e+2);s.end=e+2}else s.end=Math.min(b.length,p+len);
   if(s.type===51)return;try{await this.pause();await this.segment(s)}catch(e){if(e.big){this.warn('immagine-troppo-grande');return}this.warn('immagine-incompleta')}p+=len}}
 // Il lavoro di un'immagine ha un tetto: pochi byte possono chiedere miliardi di punti.
 cost(n){if((this.left-=n)<0)throw Error('JBIG2 troppo lavoro')}
 // Una pausa ogni tanto lavoro: si aspetta solo se c'è da aspettare. Anche le righe vuote costano.
 rest(){if(this.mark-this.left>1e6){this.mark=this.left;return this.pause()}}
 map(w,h){const m=pdfMap(w,h,this.limit);this.cost(m.d.length+8*h+16);return m}
 put(p,m,x,y,op){this.cost(m.d.length+16);pdfStamp(p,m,x,y,op)}
 u32(s){const b=s.b,p=s.p;s.p+=4;return (b[p]<<24|b[p+1]<<16|b[p+2]<<8|b[p+3])>>>0}
 u16(s){s.p+=2;return s.b[s.p-2]<<8|s.b[s.p-1]}
 joined(s){for(const r of s.refs)this.cost(r.symbols?.length||0);return s.refs.flatMap(r=>r.symbols||[])}
 near(s,n){const o=[];while(n--)o.push(s.b[s.p++]<<24>>24);return o}
 region(s){const r={w:this.u32(s),h:this.u32(s),x:this.u32(s)|0,y:this.u32(s)|0,op:s.b[s.p++]&7};if(s.rows!==undefined)r.h=Math.min(r.h,s.rows);if(!r.w||!r.h)throw Error('JBIG2 vuoto');return r}
 async segment(s){const t=s.type;if(t===48){const w=this.u32(s),h=this.u32(s);s.p+=8;const f=s.b[s.p],open=h===0xFFFFFFFF;this.page={...this.map(w,open?this.hint:h),open,fill:f>>2&1};if(this.page.fill)this.page.d.fill(1);return}
  if(t===0)return this.symbols(s);if(t===53)return this.table(s);if(t===16)return this.patterns(s);
  const kind=t>=4&&t<=7?'text':t>=20&&t<=23?'halftone':t>=36&&t<=39?'generic':t>=40&&t<=43?'refined':'';if(!kind)return;
  // Una regione interrotta a metà si tiene: quello che è già uscito si vede.
  const r=this.region(s),m=this.map(r.w,r.h);try{await this[kind](s,r,m)}finally{if(t===4||t===20||t===36||t===40)this.segs.set(s.num,{bitmap:m});else this.stamp(m,r)}}
 stamp(m,r){const p=this.page;if(!p)throw Error('JBIG2 senza pagina');if(p.open&&r.y+m.h>p.h){const n=this.map(p.w,r.y+m.h);if(p.fill)n.d.fill(1);n.d.set(p.d);p.d=n.d;p.h=n.h}this.put(p,m,r.x,r.y,r.op)}
 // Le regioni grandi si leggono a fasce, con una pausa in mezzo. Il modello esteso (12 punti adattivi) è raro: si disegna, con avviso.
 async generic(s,r,m){const f=s.b[s.p++],t=f>>1&3;if(f&1){await this.mmr(s.b,s.p,s.end,m);return}const wide=!t&&f&16,at=this.near(s,wide?24:t?2:8);if(wide)this.warn('immagine-incerta');const ar=this.arith(s),cx=new Uint8Array(65536);await this.bands(m,(a,b,l)=>this.raster(ar,cx,m,wide?4:t,at,f&8,null,a,b,l))}
 // Se i dati finiscono con il loro segno di fine (FF AC), quello che manca in coda è stato tolto apposta: non è un file troncato.
 arith(s){const a=new PdfArith(s.b,s.p,s.end);a.quiet=s.b[s.end-2]===255&&s.b[s.end-1]===0xAC;return a}
 bands(m,fn){if(m.d.length>2e5)return this.strips(m,fn);fn(0,m.h,0);return this.rest()}
 async strips(m,fn){const step=Math.max(1,Math.ceil(2e5/(m.w||1)));let ltp=0;for(let y=0;y<m.h;y+=step){ltp=fn(y,Math.min(m.h,y+step),ltp);await this.pause()}}
 draw(ar,cx,m,t,at,skip){return this.bands(m,(a,b,l)=>this.raster(ar,cx,m,t,at,0,skip,a,b,l))}
 alter(ar,cx,m,r,dx,dy,t,at){return this.bands(m,(a,b,l)=>this.refine(ar,cx,m,r,dx,dy,t,at,0,a,b,l))}
 async mmr(b,p,end,m){const f=new PdfFax(b,m.w,p,end),beat=Math.max(1,Math.min(1024,4e5/(m.w||1)|0));let ref=[];for(let y=0;y<m.h;y++){if(!(y%beat))await this.pause();const cur=[];if(!f.row2(ref,cur))throw Error('JBIG2 MMR');pdfFaxPaint(cur,m.w,(a,z)=>m.d.fill(1,y*m.w+a,y*m.w+z));ref=cur}if(f.peek(12)===1)f.p+=24;return f.p+7>>3}
 // Regione generica: il contesto scorre lungo la riga, entra un punto nuovo per ciascuna delle righe sopra.
 raster(ar,cx,m,t,at,typical,skip,from=0,to=m.h,ltp=0){const g=PDF_JB_GEN[t],{w,h,d}=m,own=String(at)!==g.def,keep=(1<<g.size)-1&~g.rows.reduce((v,r)=>v|1<<r[0],0),wipe=~g.at.reduce((v,k)=>v|1<<k,0),[r1,r2]=g.rows,s1=r1[0],e1=r1[2],s2=r2?r2[0]:0,e2=r2?r2[2]:0,px=(x,y)=>x>=0&&x<w&&y>=0?d[y*w+x]:0;
  for(let y=from;y<to;y++){const o=y*w,u=o-w,v=u-w;if(typical){ltp^=ar.bit(cx,g.typ);if(ltp){if(y)d.copyWithin(o,u,o);continue}}
   let c=0;for(let i=0;i<e1;i++)c|=px(i,y-1)<<(s1+e1-i);if(r2)for(let i=0;i<e2;i++)c|=px(i,y-2)<<(s2+e2-i);
   for(let x=0;x<w;x++){if(y>0&&x+e1<w)c|=d[u+x+e1]<<s1;if(r2&&y>1&&x+e2<w)c|=d[v+x+e2]<<s2;let k=c;if(own){k&=wipe;for(let i=0;i<g.at.length;i++)k|=px(x+at[2*i],y+at[2*i+1])<<g.at[i]}
    const p=skip&&skip[o+x]?0:ar.bit(cx,k);d[o+x]=p;c=c<<1&keep|p}}return ltp}
 // Raffinamento: m si ricava dall'immagine r spostata di (dx,dy).
 refine(ar,cx,m,r,dx,dy,t,at,typical,from=0,to=m.h,ltp=0){const {w,h,d}=m,G=(x,y)=>x>=0&&x<w&&y>=0&&y<h?d[y*w+x]:0,R=(x,y)=>{x-=dx;y-=dy;return x>=0&&x<r.w&&y>=0&&y<r.h?r.d[y*r.w+x]:0};
  for(let y=from;y<to;y++){if(typical)ltp^=ar.bit(cx,t?0x80:0x100);
   for(let x=0;x<w;x++){const v=R(x,y),a=R(x+1,y+1),b=R(x,y+1),c=R(x+1,y),e=R(x-1,y),f=R(x,y-1);if(ltp&&a===v&&b===v&&c===v&&e===v&&f===v&&R(x-1,y+1)===v&&R(x+1,y-1)===v&&R(x-1,y-1)===v){d[y*w+x]=v;continue}
    const near=G(x-1,y)|G(x+1,y-1)<<1|G(x,y-1)<<2;d[y*w+x]=ar.bit(cx,t?near|G(x-1,y-1)<<3|a<<4|b<<5|c<<6|v<<7|e<<8|f<<9:near|G(x+at[0],y+at[1])<<3|a<<4|b<<5|R(x-1,y+1)<<6|c<<7|v<<8|e<<9|R(x+1,y-1)<<10|f<<11|R(x+at[2],y+at[3])<<12)}}return ltp}
 async refined(s,r,m){const f=s.b[s.p++],at=f&1?null:this.near(s,4),from=s.refs.find(x=>x.bitmap)?.bitmap;let ref=from;if(!ref){if(!this.page)throw Error('JBIG2');ref=this.map(r.w,r.h);for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++)if(x+r.x<this.page.w&&y+r.y<this.page.h)ref.d[y*r.w+x]=this.page.d[(y+r.y)*this.page.w+x+r.x];r.op=4}
  const ar=this.arith(s),cx=new Uint8Array(8192);await this.bands(m,(a,b,l)=>this.refine(ar,cx,m,ref,0,0,f&1,at,f&2,a,b,l))}
 // Da dove escono i numeri: interi aritmetici (un contesto per nome) oppure codici di Huffman (una tabella per nome).
 numbers(ar,cx){const get=name=>{const c=cx[name]=cx[name]||new Uint8Array(512);let prev=1;const bit=()=>{const d=ar.bit(c,prev);prev=prev<256?prev<<1|d:(prev<<1|d)&511|256;return d},bits=n=>{let v=0;while(n--)v=v*2+bit();return v};
   const s=bit();let v;for(const [n,add] of [[2,0],[4,4],[6,20],[8,84],[12,340],[32,4436]])if(n===32||!bit()){v=bits(n)+add;break}return s?v?-v:null:v};
  return {ar,cx,int:get,id:len=>{const c=cx.ID=cx.ID||new Uint8Array(2**(len+1));let prev=1;for(let i=0;i<len;i++)prev=prev<<1|ar.bit(c,prev);return prev-2**len},flag:()=>get('RI')}}
 coded(bits,tables,ids){return {bits,int:name=>bits.value(tables[name]),id:len=>ids?bits.code(ids)[0]:bits.bits(len),flag:()=>bits.bit()}}
 pick(s){const own=s.refs.filter(x=>x.table).map(x=>x.table);return (v,list)=>{if(v<list.length)return pdfJbTable(list[v]);const t=own.shift();if(!t)throw Error('JBIG2 tabella');return t}}
 table(s){const f=s.b[s.p++],lo=this.u32(s)|0,hi=this.u32(s)|0,r=new PdfBits(s.b,s.p,s.end),ps=(f>>1&7)+1,rs=(f>>4&7)+1,l=[];let v=lo;while(v<hi){if(l.length>65535)throw Error('JBIG2 tabella');const p=r.bits(ps),n=r.bits(rs);l.push([v,p,n]);v+=2**n}l.push([lo-1,r.bits(ps),32,-1]);l.push([v,r.bits(ps),32,1]);if(f&1)l.push([null,r.bits(ps)]);this.segs.set(s.num,{table:pdfPrefix(l)})}
 // Dizionario di simboli: piccole immagini raggruppate per altezza, nuove o ricavate da altre.
 async symbols(s){const f=this.u16(s),huff=f&1,agg=f&2,t=f>>10&3,rt=f>>12&1,at=huff?null:this.near(s,t?2:8),rat=agg&&!rt?this.near(s,4):null,nOut=this.u32(s),nNew=this.u32(s),all=this.joined(s),nIn=all.length,last=s.refs.filter(r=>r.cx).at(-1);if(nNew>1e6||nOut>1e6)throw Error('JBIG2');
  const cx={};if(f&256&&last){cx.GB=last.cx.GB?.slice();cx.GR=last.cx.GR?.slice()}cx.GB=cx.GB||new Uint8Array(65536);cx.GR=cx.GR||new Uint8Array(8192);let src,bits;
  if(huff){const pick=this.pick(s),T={DH:pick(f>>2&3,[4,5]),DW:pick(f>>4&3,[2,3]),BM:pick(f>>6&1,[1]),AI:pick(f>>7&1,[1]),EX:pdfJbTable(1),RDX:pdfJbTable(15),RDY:pdfJbTable(15),RS:pdfJbTable(1)};bits=new PdfBits(s.b,s.p,s.end);src=this.coded(bits,T)}else src=this.numbers(new PdfArith(s.b,s.p,s.end),cx);
  const len=Math.max(huff?1:0,pdfLog2(nIn+nNew));let h=0;
  while(all.length<nIn+nNew){this.cost(16);await this.pause();h+=src.int('DH');let w=0,sum=0;const wide=[];for(;;){const dw=src.int('DW');if(dw===null)break;if(all.length+wide.length>=nIn+nNew)throw Error('JBIG2');w+=dw;sum+=w;if(huff&&!agg){wide.push(w);continue}
    const m=this.map(w,h);if(!agg)await this.draw(src.ar,cx.GB,m,t,at);
    else{const n=src.int('AI');if(n===1){const id=src.id(len),dx=src.int('RDX'),dy=src.int('RDY');await this.fix(src,cx.GR,m,all[id],dx,dy,rt,rat)}
     else await this.write(src,m,all,{count:n,len,refine:true,strips:1,corner:1,op:0,ds:0,rt,rat,cx,tables:huff?{FS:6,DS:8,DT:11,RDW:15,RDH:15,RDX:15,RDY:15,RS:1}:null})}
    all.push(m)}
   if(huff&&!agg){const size=src.int('BM'),m=this.map(sum,h),p=bits.align();if(size){await this.mmr(s.b,p,Math.min(s.end,p+size),m);bits.p=(p+size)*8}else{const r=new PdfBits(s.b,p,s.end);for(let y=0;y<h;y++){for(let x=0;x<sum;x++)m.d[y*sum+x]=r.bit();r.align()}bits.p=r.p}
    let x0=0;for(const w of wide){const o=this.map(w,h),k=this.rest();if(k)await k;for(let y=0;y<h;y++)o.d.set(m.d.subarray(y*sum+x0,y*sum+x0+w),y*w);x0+=w;all.push(o)}}}
  const out=[];for(let i=0,on=false;i<all.length;on=!on){this.cost(16);const n=src.int('EX');if(!(n>=0)||i+n>all.length)throw Error('JBIG2');if(on)for(let k=i;k<i+n;k++)out.push(all[k]);i+=n;if(!n&&on&&!out.length&&i)break}
  this.segs.set(s.num,{symbols:out,cx:f&512?cx:null})}
 // Un simbolo raffinato; con Huffman i suoi dati aritmetici stanno in un blocco a parte, lungo quanto dice il file.
 async fix(src,gr,m,from,dx,dy,rt,rat){if(!from)throw Error('JBIG2');if(src.ar)return this.alter(src.ar,gr,m,from,dx,dy,rt,rat);const n=src.int('RS'),p=src.bits.align();await this.alter(new PdfArith(src.bits.b,p,n?p+n:src.bits.end>>3),gr,m,from,dx,dy,rt,rat);src.bits.p=(p+n)*8}
 text(s,r,m){const f=this.u16(s),huff=f&1,rf=f&2,hf=huff?this.u16(s):0,rt=f>>15&1,rat=rf&&!rt?this.near(s,4):null,count=this.u32(s),syms=this.joined(s),cx={GR:new Uint8Array(8192)};let src;if(f>>9&1)m.d.fill(1);
  if(huff){const pick=this.pick(s),T={FS:pick(hf&3,[6,7]),DS:pick(hf>>2&3,[8,9,10]),DT:pick(hf>>4&3,[11,12,13]),RDW:pick(hf>>6&3,[14,15]),RDH:pick(hf>>8&3,[14,15]),RDX:pick(hf>>10&3,[14,15]),RDY:pick(hf>>12&3,[14,15]),RS:pick(hf>>14&1,[1])},bits=new PdfBits(s.b,s.p,s.end);
   const runs=pdfPrefix(Array.from({length:35},(_,i)=>[i,bits.bits(4)])),lens=[];while(lens.length<syms.length){const c=bits.code(runs)[0];if(c<32)lens.push(c);else{const v=c===32?lens.at(-1)||0:0;for(let n=c===32?3+bits.bits(2):c===33?3+bits.bits(3):11+bits.bits(7);n--;)lens.push(v)}}
   bits.align();src=this.coded(bits,T,pdfPrefix(lens.slice(0,syms.length).map((n,i)=>[i,n])))}else src=this.numbers(new PdfArith(s.b,s.p,s.end),cx);
  return this.write(src,m,syms,{count,len:pdfLog2(syms.length),refine:rf,log:f>>2&3,strips:1<<(f>>2&3),corner:f>>4&3,trans:f>>6&1,op:f>>7&3,ds:(f>>10&31)<<27>>27,rt,rat,cx})}
 // Scrive count simboli su m. Angoli: 0 in basso a sinistra, 1 in alto a sinistra, 2 in basso a destra, 3 in alto a destra.
 async write(src,m,syms,o){if(o.tables){const T={};for(const k in o.tables)T[k]=pdfJbTable(o.tables[k]);src=this.coded(src.bits,T)}let t=-src.int('DT')*o.strips,first=0,n=0;const right=o.corner>1,low=!(o.corner&1);
  while(n<o.count){t+=src.int('DT')*o.strips;first+=src.int('FS');let s=first;for(;;){const k=this.rest();if(k)await k;const dt=o.strips===1?0:src.bits?src.bits.bits(o.log):src.int('IT'),id=src.id(o.len);let g=syms[id];
    if(o.refine&&src.flag()){const dw=src.int('RDW'),dh=src.int('RDH'),dx=src.int('RDX'),dy=src.int('RDY');if(!g)throw Error('JBIG2');const q=this.map(g.w+dw,g.h+dh);await this.fix(src,o.cx.GR,q,g,(dw>>1)+dx,(dh>>1)+dy,o.rt,o.rat);g=q}if(!g)throw Error('JBIG2');
    const span=(o.trans?g.h:g.w)-1,before=o.trans?low:right,y=t+dt;if(before)s+=span;this.put(m,g,(o.trans?y:s)-(right?g.w-1:0),(o.trans?s:y)-(low?g.h-1:0),o.op);if(!before)s+=span;
    if(++n>o.count)throw Error('JBIG2');const d=src.int('DS');if(d===null)break;s+=d+o.ds}}}
 async patterns(s){const f=s.b[s.p++],w=s.b[s.p++],h=s.b[s.p++],n=this.u32(s)+1,t=f>>1&3;if(!w||!h||n>65536)throw Error('JBIG2');const m=this.map(n*w,h);if(f&1)await this.mmr(s.b,s.p,s.end,m);else await this.draw(new PdfArith(s.b,s.p,s.end),new Uint8Array(65536),m,t,[-w,0,-3,-1,2,-2,-2,-2].slice(0,t?2:8));
  const l=[];for(let i=0;i<n;i++){const o=this.map(w,h),k=this.rest();if(k)await k;for(let y=0;y<h;y++)o.d.set(m.d.subarray(y*n*w+i*w,y*n*w+i*w+w),y*w);l.push(o)}this.segs.set(s.num,{patterns:l})}
 // Mezzitoni: un'immagine in grigi, un piano di bit per volta, sceglie il motivo da mettere in ogni casella.
 async halftone(s,r,m){const f=s.b[s.p++],t=f>>1&3,gw=this.u32(s),gh=this.u32(s),gx=this.u32(s)|0,gy=this.u32(s)|0,rx=this.u16(s),ry=this.u16(s),pats=s.refs.find(x=>x.patterns)?.patterns;if(!pats)throw Error('JBIG2');if(f>>7)m.d.fill(1);const pw=pats[0].w,ph=pats[0].h;
  const X=(a,b)=>(gx+b*ry+a*rx)>>8,Y=(a,b)=>(gy+b*rx-a*ry)>>8,val=new Uint32Array(this.map(gw,gh).d.length);let skip=null,last=null,p=s.p;if(f&8){skip=new Uint8Array(gw*gh);for(let b=0;b<gh;b++){if(!(b&255))await this.pause();for(let a=0;a<gw;a++){const x=X(a,b),y=Y(a,b);if(x+pw<=0||x>=m.w||y+ph<=0||y>=m.h)skip[b*gw+a]=1}}}
  const ar=f&1?null:new PdfArith(s.b,p,s.end),cx=new Uint8Array(65536);for(let k=pdfLog2(pats.length);k--;){await this.pause();const g=this.map(gw,gh);if(f&1)p=await this.mmr(s.b,p,s.end,g);else await this.draw(ar,cx,g,t,[t<2?3:2,-1,-3,-1,2,-2,-2,-2].slice(0,t?2:8),skip);for(let i=0;i<g.d.length;i++){if(last)g.d[i]^=last.d[i];val[i]=val[i]*2+g.d[i]}last=g}
  for(let b=0;b<gh;b++)for(let a=0;a<gw;a++){this.put(m,pats[Math.min(val[b*gw+a],pats.length-1)],X(a,b),Y(a,b),f>>4&7);const k=this.rest();if(k)await k}}
}
// Posa m su p: 0 unisce, 1 interseca, 2 differenza, 3 uguaglianza, 4 sostituisce.
function pdfStamp(p,m,x,y,op){const x0=Math.max(0,-x),x1=Math.min(m.w,p.w-x),y1=Math.min(m.h,p.h-y);for(let j=Math.max(0,-y);j<y1;j++){let a=j*m.w+x0,b=(y+j)*p.w+x+x0;for(let i=x0;i<x1;i++,a++,b++){const v=m.d[a];if(op===0)p.d[b]|=v;else if(op===1)p.d[b]&=v;else if(op===2)p.d[b]^=v;else if(op===3)p.d[b]=p.d[b]^v^1;else p.d[b]=v}}}
// Restituisce {w,h,bytes} a un bit per punto, con 0 = nero come vuole il PDF; null se non c'è una pagina.
async function pdfJbig2(bytes,globals,height,warn=()=>{},limit=PDF_LIMITS.image,pause=null){const j=new PdfJbig2(height||0,warn,pause);j.limit=limit;for(const b of [globals,bytes])if(b?.length)try{await j.read(b)}catch(e){warn('immagine-incompleta')}
 const p=j.page;if(!p||!p.w||!p.h)return null;const n=(p.w+7)>>3,out=new Uint8Array(n*p.h).fill(255);for(let y=0,i=0;y<p.h;y++){if(!(y&255)&&pause)await pause();for(let x=0;x<p.w;x++,i++)if(p.d[i])out[y*n+(x>>3)]&=~(128>>(x&7))}return {w:p.w,h:p.h,bytes:out}}
