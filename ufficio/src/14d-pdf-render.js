// Motore PDF, disegno: interpreta i contenuti di una pagina e li traduce in comandi del canvas.
// Le matrici sono elenchi di sei numeri come nel PDF; pdfMul(a,b) applica prima a e poi b.
const pdfMul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];
const pdfPoint=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const pdfInverse=m=>{const d=m[0]*m[3]-m[1]*m[2];return Math.abs(d)>1e-30?[m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d]:null};
const pdfScaleOf=m=>Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))||Math.hypot(m[0],m[1])||Math.hypot(m[2],m[3])||1;
const pdfMatrix=l=>Array.isArray(l)&&l.length>=6&&l.slice(0,6).every(Number.isFinite)?l.slice(0,6):null;
const pdfClamp=(v,a,b)=>v>a?v<b?v:b:a;
// Il rettangolo che contiene un riquadro trasformato.
function pdfBounds(m,b){let o=[Infinity,Infinity,-Infinity,-Infinity];for(const [x,y] of [[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]]){const p=pdfPoint(m,x,y);o=[Math.min(o[0],p[0]),Math.min(o[1],p[1]),Math.max(o[2],p[0]),Math.max(o[3],p[1])]}return o}
const pdfMeet=(a,b)=>[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
// Misure e matrice di una pagina alla scala chiesta, già girata. Una pagina enorme si riduce: scale dice la scala vera.
function pdfViewport(page,scale=1){const [x0,y0,x1,y1]=page.box,w=x1-x0,h=y1-y0,max=page.limit||PDF_LIMITS.canvas;if(page.unit>0&&page.unit<1e4)scale*=page.unit;let s=Math.min(scale,Math.sqrt(max/(w*h)),16384/w,16384/h);
 const r=page.rotate,m=r===90?[0,s,s,0,-y0*s,-x0*s]:r===180?[-s,0,0,s,x1*s,-y0*s]:r===270?[0,-s,-s,0,y1*s,x1*s]:[s,0,0,-s,-x0*s,y1*s];return {w:(r%180?h:w)*s,h:(r%180?w:h)*s,matrix:m,scale:s}}

// Funzioni: fn(ingressi) -> uscite. Una funzione rovinata dà zeri, con avviso.
// Le funzioni si tengono in memoria. Quelle che si richiamano in cerchio, troppo annidate o con troppi ingressi non si calcolano.
async function pdfFunction(doc,o,deep=0){o=await doc.get(o);const no=()=>{doc.warn('funzione-sconosciuta');return ()=>[0]};if(deep>8||doc.busy.has(o))return no();
 if(Array.isArray(o)){if(deep||o.length>64)return no();const l=[];for(const f of o)l.push(await pdfFunction(doc,f,1));return x=>l.flatMap(f=>f(x))}
 if(!(o instanceof PdfDict||o instanceof PdfStream))return pdfFunctionOf(doc,o,deep);
 doc.functions=doc.functions||new WeakMap();return doc.remember(doc.functions,o,async()=>{doc.busy.add(o);try{return await pdfFunctionOf(doc,o,deep)}finally{doc.busy.delete(o)}})}
async function pdfFunctionOf(doc,o,deep){if(pdfIsName(o))return x=>x;const nums=async k=>(await doc.list(await doc.key(o,k))).map(v=>typeof v==='number'?v:0),type=await doc.key(o,'FunctionType'),dom=await nums('Domain'),ran=await nums('Range');
 if(dom.length<2)dom.push(0,1);const cut=x=>x.slice(0,dom.length>>1).map((v,i)=>pdfClamp(v,dom[2*i],dom[2*i+1])),end=y=>ran.length?Array.from({length:ran.length>>1},(_,i)=>pdfClamp(y[i]||0,ran[2*i],ran[2*i+1])):y;
 if(type===2){const a=await nums('C0'),b=await nums('C1'),n=await doc.key(o,'N')??1;if(!a.length)a.push(0);if(!b.length)b.push(1);return x=>{const v=cut(x)[0],t=n===1?v:v**n;return end(a.map((c,i)=>c+(Number.isFinite(t)?t:0)*((b[i]??0)-c)))}}
 if(type===3){const fs=[];for(const f of pdfList(await doc.key(o,'Functions')).slice(0,1000))fs.push(await pdfFunction(doc,f,deep+1));const bo=await nums('Bounds'),en=await nums('Encode');if(!fs.length){doc.warn('funzione-sconosciuta');return ()=>end([0])}
  const f=x=>{const v=cut(x)[0];let k=0;while(k<fs.length-1&&v>=bo[k])k++;const a=k?bo[k-1]:dom[0],b=k<bo.length?bo[k]:dom[1],p=en[2*k]??0,q=en[2*k+1]??1;return end(fs[k]([b>a?p+(v-a)*(q-p)/(b-a):p]))};f.breaks=bo;return f}
 if(type===0&&o instanceof PdfStream&&ran.length&&dom.length<=16)return pdfSampled(await doc.stream(o),await nums('Size'),await doc.key(o,'BitsPerSample')||8,dom,ran,await nums('Encode'),await nums('Decode'),cut);
 if(type===4&&o instanceof PdfStream){const code=pdfPostParse(new PdfLexer(await doc.stream(o)));const fast=code&&pdfPostCompile(code,dom,ran);if(fast)return fast;if(code)return x=>{const st=cut(x);let bad=false;try{pdfPostRun(code,st)}catch(e){bad=true}if(bad||st.length<ran.length>>1)doc.warn('funzione-sconosciuta','4');if(bad)return end([]);return end(st.slice(-(ran.length>>1)).map(Number))}}
 doc.warn('funzione-sconosciuta',String(type));const n=Math.max(1,ran.length>>1);return ()=>Array(n).fill(0)}
// Tipo 0: una tabella di campioni a più dimensioni, con interpolazione lineare fra i vicini.
function pdfSampled(b,size,bits,dom,ran,en,de,cut){const m=dom.length>>1,n=ran.length>>1,max=2**bits-1,step=[];let total=n;for(let i=0;i<m;i++){size[i]=Math.max(1,size[i]||1);step.push(total);total*=size[i]}
 const read=k=>{let at=k*bits,v=0;if(bits>8&&bits&7){for(let i=0;i<bits;i++,at++)v=v*2+((b[at>>3]||0)>>7-(at&7)&1);return v}if(bits>=8){for(let i=0,p=at>>3;i<bits>>3;i++)v=v*256+(b[p+i]||0);return v}return (b[at>>3]||0)>>(8-bits-(at&7))&max};
 return x=>{const v=cut(x),lo=[],fr=[];for(let i=0;i<m;i++){const a=dom[2*i],z=dom[2*i+1],p=en[2*i]??0,q=en[2*i+1]??size[i]-1,e=pdfClamp(z>a?p+((v[i]??a)-a)*(q-p)/(z-a):p,0,size[i]-1);lo.push(Math.min(Math.floor(e),Math.max(0,size[i]-2)));fr.push(e-lo[i])}
  return Array.from({length:n},(_,j)=>{let s=0;for(let c=0;c<1<<m;c++){let w=1,k=j;for(let i=0;i<m&&w;i++){const up=c>>i&1;w*=up?fr[i]:1-fr[i];k+=(lo[i]+up)*step[i]}if(w)s+=w*read(k)}
   const r0=ran[2*j],r1=ran[2*j+1],d0=de[2*j]??r0,d1=de[2*j+1]??r1;return pdfClamp(d0+s/max*(d1-d0),r0,r1)})}}
// Tipo 4: il piccolo linguaggio a pila dei PDF. Non ha cicli, quindi finisce sempre.
function pdfPostParse(lx){let n=0;const body=()=>{const a=[];for(;;){const o=lx.next();if(++n>2e4)throw Error('funzione');if(o===PDF_EOF||o instanceof PdfOp&&o.op==='}')return a;if(o instanceof PdfOp&&!/^({|if|ifelse)$/.test(o.op)&&!PDF_POST[o.op])throw Error('operatore '+o.op);a.push(o instanceof PdfOp?o.op==='{'?body():o.op:o)}};return pdfTry(()=>{const o=lx.next();return o instanceof PdfOp&&o.op==='{'?body():null})}
const PDF_POST=(()=>{const R=180/Math.PI,two=f=>Object.assign(s=>{const b=s.pop(),a=s.pop();s.push(f(a,b))},{f}),one=f=>Object.assign(s=>s.push(f(s.pop())),{f}),bool=(f,g)=>two((a,b)=>typeof a==='boolean'?f(a,b):g(a,b));
 return {__proto__:null,add:two((a,b)=>a+b),sub:two((a,b)=>a-b),mul:two((a,b)=>a*b),div:two((a,b)=>b?a/b:0),idiv:two((a,b)=>b?Math.trunc(a/b):0),mod:two((a,b)=>b?a%b:0),exp:two((a,b)=>a**b),atan:two((a,b)=>(Math.atan2(a,b)*R+360)%360),
  neg:one(a=>-a),abs:one(Math.abs),ceiling:one(Math.ceil),floor:one(Math.floor),round:one(a=>Math.floor(a+.5)),truncate:one(Math.trunc),cvi:one(Math.trunc),cvr:one(a=>a),sqrt:one(a=>Math.sqrt(Math.max(0,a))),sin:one(a=>Math.sin(a/R)),cos:one(a=>Math.cos(a/R)),ln:one(a=>Math.log(a)),log:one(a=>Math.log10(a)),
  eq:two((a,b)=>a===b),ne:two((a,b)=>a!==b),gt:two((a,b)=>a>b),ge:two((a,b)=>a>=b),lt:two((a,b)=>a<b),le:two((a,b)=>a<=b),and:bool((a,b)=>a&&b,(a,b)=>a&b),or:bool((a,b)=>a||b,(a,b)=>a|b),xor:bool((a,b)=>a!==b,(a,b)=>a^b),not:one(a=>typeof a==='boolean'?!a:~a),bitshift:two((a,b)=>b>0?a<<b:a>>-b),
  pop:s=>{s.pop()},exch:s=>{const b=s.pop(),a=s.pop();s.push(b,a)},dup:s=>s.push(s.at(-1)),copy:s=>{const n=s.pop();if(n>0)s.push(...s.slice(-n))},index:s=>{const n=s.pop();s.push(s.at(-1-n))},
  roll:s=>{let j=s.pop();const n=s.pop();if(!(n>0)||n>s.length)return;const t=s.splice(-n);j=((j%n)+n)%n;s.push(...t.slice(n-j),...t.slice(0,n-j))}}})();
function pdfPostRun(code,s){for(let i=0;i<code.length;i++){const o=code[i];if(typeof o!=='string'&&!Array.isArray(o)){s.push(o);continue}if(Array.isArray(o)){const n=code[i+1];if(n==='if'){i++;if(s.pop())pdfPostRun(o,s)}else if(Array.isArray(n)&&code[i+2]==='ifelse'){i+=2;pdfPostRun(s.pop()?o:n,s)}continue}
  const f=PDF_POST[o];if(!f)throw Error('operatore '+o);f(s);if(s.length>1000)throw Error('pila')}}

// La stessa funzione senza pila: ogni valore ha il suo posto fisso, e scambi, copie e rotazioni si risolvono una volta sola, qui.
// Due rami che lasciano un numero diverso di valori vanno ciascuno per conto suo fino alla fine. null se la pila dipende dai dati: allora si interpreta.
function pdfPostCompile(code,dom,ran){const R=[],fixed=new Map(),m=dom.length>>1,n=ran.length>>1,BOOL=/^(eq|ne|gt|ge|lt|le)$/,ONE=/^(neg|abs|ceiling|floor|round|truncate|cvi|cvr|sqrt|sin|cos|ln|log)$/,TWO=/^(add|sub|mul|div|idiv|mod|exp|atan|eq|ne|gt|ge|lt|le|bitshift)$/;let total=0;
 const slot=bool=>{if(R.length>5000)throw 0;R.push(0);return {i:R.length-1,bool}},konst=v=>{const bool=typeof v==='boolean',key=(bool?'b':'n')+v;let e=fixed.get(key);if(!e){e={...slot(bool),k:Number(v)};R[e.i]=e.k;fixed.set(key,e)}return e};
 const go=l=>{for(let i=0;i<l.length;i++)l[i]()},inp=Array.from({length:m},()=>slot(false)),put=Array.from({length:n},()=>slot(false).i),finish=s=>{const l=s.slice(-n);return put.map((h,i)=>{const g=l[i]?.i;return g===undefined?()=>{R[h]=0}:()=>{R[h]=R[g]}})};
 // rest compila ciò che viene dopo il blocco; il blocco restituisce i passi e la pila, o null se è già arrivato in fondo.
 const build=(code,s,rest)=>{const out=[],pop=()=>{if(!s.length)throw 0;return s.pop()},whole=()=>{const e=pop();if(e.k===undefined||e.bool||!Number.isInteger(e.k))throw 0;return e.k};
  const join=(then,other,c,after)=>{let [a,A]=then,[b,B]=other;const test=()=>go(R[c]?a:b);if(!A||!B||A.length!==B.length||A.some((x,i)=>x.bool!==B[i].bool)){if(A)a=[...a,...after(A)];if(B)b=[...b,...after(B)];out.push(test);return null}
   out.push(test);return A.map((x,i)=>{const y=B[i];if(x.i===y.i)return x;const z=slot(x.bool),f=x.i,g=y.i,h=z.i;a.push(()=>{R[h]=R[f]});b.push(()=>{R[h]=R[g]});return z})};
  for(let i=0;i<code.length;i++){if(++total>2e4||s.length>1000)throw 0;const o=code[i];
   if(Array.isArray(o)){const c=pop().i,x=code[i+1],two=Array.isArray(x)&&code[i+2]==='ifelse';if(x!=='if'&&!two)throw 0;i+=two?2:1;const next=code.slice(i+1),after=s=>{const [l,e]=build(next,s,rest);return e?[...l,...rest(e)]:l};s=join(build(o,s.slice(),after),two?build(x,s.slice(),after):[[],s],c,after);if(!s)return [out,null];continue}
   if(typeof o==='number'||typeof o==='boolean'){s.push(konst(o));continue}if(typeof o!=='string')throw 0;
   if(o==='pop')pop();else if(o==='exch'){const b=pop(),a=pop();s.push(b,a)}else if(o==='dup'){const a=pop();s.push(a,a)}
   else if(o==='copy'){const k=whole();if(k<0||k>s.length)throw 0;if(k)s.push(...s.slice(-k))}else if(o==='index'){const k=whole();if(k<0||k>=s.length)throw 0;s.push(s.at(-1-k))}
   else if(o==='roll'){let j=whole();const k=whole();if(k<0||k>s.length)throw 0;if(k){const q=s.splice(-k);j=((j%k)+k)%k;s.push(...q.slice(k-j),...q.slice(0,k-j))}}
   else if(ONE.test(o)){const a=pop().i,d=slot(false),e=d.i,f=PDF_POST[o].f;out.push(()=>{R[e]=f(R[a])});s.push(d)}
   else if(o==='not'){const x=pop(),a=x.i,d=slot(x.bool),e=d.i;out.push(x.bool?()=>{R[e]=R[a]?0:1}:()=>{R[e]=~R[a]});s.push(d)}
   else if(o==='and'||o==='or'||o==='xor'){const y=pop(),x=pop(),a=x.i,b=y.i;if(x.bool!==y.bool)throw 0;const d=slot(x.bool),e=d.i;out.push(o==='and'?()=>{R[e]=R[a]&R[b]}:o==='or'?()=>{R[e]=R[a]|R[b]}:()=>{R[e]=R[a]^R[b]});s.push(d)}
   else if(TWO.test(o)){const y=pop(),x=pop(),a=x.i,b=y.i,d=slot(BOOL.test(o)),e=d.i,f=PDF_POST[o].f;out.push(o==='add'?()=>{R[e]=R[a]+R[b]}:o==='sub'?()=>{R[e]=R[a]-R[b]}:o==='mul'?()=>{R[e]=R[a]*R[b]}:()=>{R[e]=+f(R[a],R[b])});s.push(d)}
   else throw 0}return [out,s]};
 try{const [ops,s]=build(code,inp,finish);if(s)ops.push(...finish(s));return x=>{for(let i=0;i<m;i++){const v=x[i];R[i]=v<dom[2*i]?dom[2*i]:v>dom[2*i+1]?dom[2*i+1]:v}go(ops);const y=new Array(n);for(let i=0;i<n;i++)y[i]=pdfClamp(R[put[i]]||0,ran[2*i],ran[2*i+1]);return y}}catch(e){if(e===0)return null;throw e}}

const pdfCss=c=>`rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

// Immagini. Restituisce {w,h,rgba} oppure {w,h,bitmap}; null, con avviso, se non si può mostrare.
// ink è il colore delle maschere (ImageMask); pause cede il controllo durante le immagini lunghe; want la misura sullo schermo: serve a leggere solo il dettaglio utile.
async function pdfImage(doc,st,res,{makeCanvas=pdfCanvas,ink=[0,0,0],pause=null,plain=false,size=[0,0],want=null}={}){const d=st.dict,key=(...k)=>doc.key(st,...k),warn=c=>doc.warn(c),lim=doc.limits;let w=Math.floor(await key('Width','W'))||size[0],h=Math.floor(await key('Height','H'))||size[1];let {bytes:b,image}=await doc.decode(st);
 if(image?.kind!=='jpx'&&!(w>0&&h>0)){warn('immagine-illeggibile');return null}if(w*h>lim.image*(image?1:4)){warn('immagine-troppo-grande');return null}
 const mask=await key('ImageMask','IM')===true;let bpc=mask?1:await key('BitsPerComponent','BPC'),cs=mask?PDF_GRAY:d.has('ColorSpace')||d.has('CS')?await pdfColorSpace(doc,d.get('ColorSpace')??d.get('CS'),res):null,row=0,bitmap=null,flat=false,own=null,full=true;
 let dec=await doc.list(d.get('Decode')??d.get('D')),cut=await key('Mask');const soft=plain?null:await key('SMask');if(!dec.every(Number.isFinite))dec=[];if(soft instanceof PdfStream&&Array.isArray(cut))cut=null;cut=Array.isArray(cut)?(await doc.list(cut)).filter(Number.isFinite):cut;const parm=k=>image.parms.get(k);
 if(image?.kind==='jpx'){const r=await pdfJpx(b,{warn,pause,limit:lim.image,raw:cs?.name==='Indexed',fit:(W,H)=>{let k=0;const big=Math.sqrt(W*H/lim.raster);if(want)while(W>>k+1>=want[0]&&H>>k+1>=want[1]&&want[0]>0)k++;while(2**k<big)k++;return k}});if(!r){warn('immagine-illeggibile');return null}
  const inside=plain?0:await key('SMaskInData');full=r.w===r.W;w=r.w;h=r.h;b=r.data;bpc=r.prec;flat=true;if(Array.isArray(cut)&&r.deep>bpc)cut=cut.map(v=>v>>r.deep-bpc);if(!cs)cs=r.icc&&pdfIcc(r.icc,r.n)||(r.color===12?pdfByCount(4,doc):r.color===14&&r.n===3?pdfLab([-128,127,-128,127]):null);if(r.color&&![100,1,3,4,11,12,13,14,15,16,17,18].includes(r.color)&&!cs)warn('colore-sconosciuto');cs=cs||pdfByCount(r.n>3&&r.color!==12?3:r.n>2?3:1);if(cs.n>r.n)cs=pdfByCount(r.n>2?3:1);
  if(cs.n<r.n){const n=cs.n,o=new Uint8ClampedArray(w*h*n);for(let i=0,p=0;p<o.length;i+=r.n)for(let k=0;k<n;k++)o[p++]=b[i+k];b=o}
  if((inside===1||inside===2)&&r.alpha){own=r.alpha;const mt=pdfList(await key('Matte')),tint=Array.from({length:cs.n},(_,k)=>Number.isFinite(mt[k])?mt[k]*255:0);if(inside===2)for(let i=0,p=0;i<own.length;i++)for(let k=0;k<cs.n;k++,p++){const z=tint[k];b[p]=own[i]?z+(b[p]-z)*255/own[i]:z}}}
 if(image?.kind==='ccitt'){const o={};for(const k of ['K','Columns','Rows','BlackIs1','EncodedByteAlign'])if(parm(k)!=null)o[k]=parm(k);row=(Math.max(1,o.Columns||1728)+7)>>3;b=pdfCcitt(b,o,h,warn,lim.stream);bpc=1}
 if(image?.kind==='jbig2'){const g=await doc.get(parm('JBIG2Globals')),r=await pdfJbig2(b,g instanceof PdfStream?await doc.stream(g):null,h,warn,lim.image,pause);if(!r){warn('immagine-illeggibile');return null}b=r.bytes;row=(r.w+7)>>3;bpc=1}
 if(image?.kind==='jpeg'){const tr=parm('ColorTransform')??undefined,j=pdfJpegFix(b,tr),turned=j&&pdfDecOdd(dec,j.n);if(j&&j.w*j.h>lim.image){warn('immagine-troppo-grande');return null}
  // Grigi e RGB li apre il browser, che è più veloce; la quadricromia, i 12 bit e ciò che il browser rifiuta li apre il decodificatore nostro.
  if(j&&(j.n===1||j.n===3)&&j.h&&typeof createImageBitmap==='function'){const [fx,fy,cut]=pdfShrink(j.w,j.h,lim.raster,want,false),less=fx>1||fy>1?{resizeWidth:Math.max(1,Math.floor(j.w/fx)),resizeHeight:Math.max(1,Math.floor(j.h/fy)),resizeQuality:'high'}:{};full=!cut;
   try{bitmap=await createImageBitmap(new Blob([j.bytes],{type:'image/jpeg'}),{colorSpaceConversion:'none',premultiplyAlpha:'none',...less})}catch(e){}}
  if(bitmap){if(j.cut)warn('immagine-incompleta');w=bitmap.width;h=bitmap.height;
   // Colori speciali: i valori del JPEG passano dallo spazio colore del PDF.
   const odd=j.n===1?cs&&cs!==PDF_GRAY||turned:cs&&cs.n===3&&cs!==PDF_RGB||turned;if(odd||Array.isArray(cut)&&cut.length){await pause?.();const px=pdfPixels(bitmap,makeCanvas),n=j.n;await pause?.();b=new Uint8Array(w*h*n);if(n===1)for(let i=0,o=0;i<px.length;i+=4)b[o++]=px[i];else for(let i=0,o=0;i<px.length;i+=4){b[o++]=px[i];b[o++]=px[i+1];b[o++]=px[i+2]}bpc=8;flat=true;bitmap.close?.();bitmap=null;if(cs?.n!==n)cs=pdfByCount(n)}}
  else{const r=await pdfJpeg(b,{transform:tr,height:h,warn,pause,limit:lim.image});if(!r){warn('immagine-illeggibile');return null}w=r.w;h=r.h;b=r.data;bpc=8;flat=true;if(cs?.n!==r.n)cs=pdfByCount(r.n,doc)||PDF_GRAY;
   if(cs.n<r.n){const o=new Uint8Array(w*h*cs.n);for(let i=0,k=0;i<b.length;i+=r.n)for(let q=0;q<cs.n;q++)o[k++]=b[i+q];b=o}}}
 await pause?.();let out=bitmap?{w,h,bitmap}:await pdfRaster(doc,b,{w,h,bpc,cs,dec,row,mask,ink,pause,flat,want,cut:Array.isArray(cut)?cut:null});if(!out)return out;out.full=full&&out.full!==false;if(plain||mask)return out;
 const m=own?null:soft instanceof PdfStream?soft:cut instanceof PdfStream&&await doc.key(cut,'ImageMask')===true?cut:null;if(!m&&!own)return out;let a,A;
 if(own){a={w,h};A=new Uint8ClampedArray(w*h*4);for(let i=0;i<own.length;i++)A[i*4+3]=own[i]}else{a=await pdfImage(doc,m,res,{makeCanvas,pause,plain:true,size:[w,h],want});if(!a)return out;await pause?.();A=a.rgba||pdfPixels(a.bitmap,makeCanvas);await pause?.();if(m===soft)for(let i=0;i<A.length;i+=4)A[i+3]=A[i]}
 // Matte: i colori sono già mescolati con una tinta, che va tolta.
 const mt=m===soft&&m?pdfList(await doc.key(m,'Matte')).filter(Number.isFinite):[];
 if(mt.length&&(a.w!==out.w||a.h!==out.h)){const w=Math.max(out.w,a.w),h=Math.max(out.h,a.h),big=o=>{if(o.w===w&&o.h===h)return o.rgba||pdfPixels(o.bitmap,makeCanvas);const cv=makeCanvas(w,h),c=cv.getContext('2d',{willReadFrequently:true});c.imageSmoothingEnabled=false;c.drawImage(pdfSurface(o,makeCanvas),0,0,w,h);return c.getImageData(0,0,w,h).data};A=big({...a,rgba:A});out={w,h,rgba:big(out),full};a={w,h,full:a.full}}
 if(mt.length){const c=((cs&&cs.n===mt.length?cs:pdfByCount(mt.length,doc))||PDF_GRAY).rgb(mt),q=out.rgba||pdfPixels(out.bitmap,makeCanvas);for(let i=0;i<q.length;i+=4){const f=A[i+3];if(f)for(let k=0;k<3;k++)q[i+k]=c[k]+(q[i+k]-c[k])*255/f}out={w:out.w,h:out.h,rgba:q,full}}
 await pause?.();if(out.rgba&&a.w===out.w&&a.h===out.h){const q=out.rgba;for(let i=3;i<A.length;i+=4)q[i]=A[i];return out}
 // Misure diverse: la più piccola si ingrandisce.
 const W=Math.max(out.w,a.w),H=Math.max(out.h,a.h),cv=makeCanvas(W,H),c=cv.getContext('2d');c.imageSmoothingEnabled=Math.min(W/out.w,H/out.h)<2||await key('Interpolate','I')===true;c.drawImage(pdfSurface(out,makeCanvas),0,0,W,H);c.imageSmoothingEnabled=true;c.globalCompositeOperation='destination-in';c.drawImage(pdfSurface({w:a.w,h:a.h,rgba:A},makeCanvas),0,0,W,H);return {w:W,h:H,bitmap:cv,full:full&&a.full!==false}}
// Decode diverso da quello normale, cioè da 0 a 1 per ogni componente.
const pdfDecOdd=(dec,n)=>dec.length>=2*n&&dec.some((v,i)=>i<2*n&&v!==(i&1));
function pdfSurface(o,makeCanvas){if(o.bitmap)return o.bitmap;const cv=makeCanvas(o.w,o.h),c=cv.getContext('2d'),d=c.createImageData(o.w,o.h);d.data.set(o.rgba);c.putImageData(d,0,0);return cv}
function pdfPixels(bitmap,makeCanvas){const w=bitmap.width,h=bitmap.height,c=makeCanvas(w,h).getContext('2d',{willReadFrequently:true});c.drawImage(bitmap,0,0);return c.getImageData(0,0,w,h).data}
// Campioni -> rgba, una riga alla volta. Le immagini oltre limits.raster si riducono mentre si leggono, con la media dei punti vicini.
// Di quanto ridurre larghezza e altezza: per la memoria, e quando sullo schermo un lato si stringe molto più dell'altro (il canvas sfocherebbe).
function pdfShrink(w,h,raster,want,whole=true){let f=Math.max(1,Math.sqrt(w*h/raster)),cut=false;if(whole)f=Math.ceil(f);let fx=f,fy=f;if(want&&want[0]>0&&want[1]>0){const x=w/want[0],y=h/want[1],lo=Math.max(1,Math.min(x,y)),k=Math.max(x,y)/lo;if(k>=2){const g=Math.floor(k);if(x>y)fx=Math.max(f,g);else fy=Math.max(f,g);cut=true}}return [fx,fy,cut]}
async function pdfRaster(doc,b,{w,h,bpc,cs,dec,row,mask,ink,pause,cut,flat,want}){let n=cs?.n;if(!n){const k=b.length*8/(w*h*(bpc||8));n=k>=4?4:k>=3?3:1;cs=pdfByCount(n)}
 if(flat){row=w*n;b=b instanceof Uint8Array?b:new Uint8Array(b.buffer,b.byteOffset,b.length)}else if(![1,2,4,8,16].includes(bpc)){const k=b.length*8/(w*h*n);bpc=[16,8,4,2,1].find(x=>x<=k)||8}
 row=row||Math.ceil(w*n*bpc/8);const wide=bpc===16?2:1,bits=Math.min(8,bpc),max=2**bits-1,idx=cs.name==='Indexed',range=k=>dec.length>=2*n?[dec[2*k],dec[2*k+1]]:idx?[0,2**bpc-1]:cs.range?[cs.range[2*k],cs.range[2*k+1]]:[0,1],luts=Array.from({length:n},(_,k)=>{const [a,z]=range(k);return Float32Array.from({length:max+1},(_,v)=>a+v*(z-a)/max)});
 const lines=Math.min(h,Math.floor(b.length/row));if(lines<h)doc.warn('immagine-incompleta');
 let pal=null;if(n===1){pal=new Uint8ClampedArray(1024);for(let v=0;v<=max;v++){const c=mask?ink:cs.rgb([luts[0][v]]);pal.set([c[0],c[1],c[2],mask&&luts[0][v]>=.5?0:255],v*4)}}
 const direct=cs===PDF_RGB?luts.map(l=>Uint8ClampedArray.from(l,v=>v*255)):null,[fx,fy,part]=pdfShrink(w,h,doc.limits.raster,want),f=fx*fy,W=Math.ceil(w/fx),H=Math.ceil(h/fy),rgba=new Uint8ClampedArray(W*H*4),line=f>1?new Uint8ClampedArray(w*4):null,pal32=pal&&new Uint32Array(pal.buffer),px32=new Uint32Array((line||rgba).buffer),sum=f>1?new Float64Array(W*5):null,line0=new Uint8Array(w*n),v=Array(n).fill(0);let last=-1,lc=[0,0,0];
 const cutting=cut&&cut.length>=2*n,grid=!pal&&!direct&&(n===3||n===4)&&w*h>2e4?pdfGrid(cs,luts):null;
 // Quando si riduce, i casi comuni (1 bit, grigi, RGB) sommano i campioni senza passare dai colori: ch canali per casella, pop conta i bit accesi.
 const gray=pal&&pal.every((v,i)=>i&3?(i&3)===3?v===255||i>max*4+3:v===pal[i&~3]:true),ch=f>1&&!cutting?pal&&bits===1||gray?1:direct?3:0:0,tot=ch?new Float64Array(W*ch):null,tone=gray&&bits>1?Uint8Array.from({length:max+1},(_,v)=>pal[v*4]):null,pop=ch&&bits===1&&(fx===2||fx===4||fx%8===0)?Uint8Array.from({length:256},(_,v)=>{let k=0;for(;v;v&=v-1)k++;return k}):null;let seen=0;
 const beat=Math.max(1,Math.min(64,262144/w|0));for(let y=0;y<lines;y++){if(pause&&!(y%beat))await pause();const at=y*row,o=line||rgba;let p=line?0:y*w*4;
  if(pop){if(fx===2)for(let s=0,q=at,e=at+(w+7>>3);q<e;s+=4,q++){const v=b[q];tot[s]+=pop[v&192];tot[s+1]+=pop[v&48];tot[s+2]+=pop[v&12];tot[s+3]+=pop[v&3]}
   else if(fx===4)for(let s=0,q=at,e=at+(w+7>>3);q<e;s+=2,q++){const v=b[q];tot[s]+=pop[v&240];tot[s+1]+=pop[v&15]}
   else for(let s=0,q=at,e=at+(w+7>>3),k=fx>>3;q<e;s++){let m=0;for(const z=Math.min(e,q+k);q<z;q++)m+=pop[b[q]];tot[s]+=m}
   if(w&7){const v=b[at+(w>>3)],x=w&~7;for(let i=w&7;i<8;i++)if(v>>7-i&1){const s=(x+i)/fx|0;if(s<tot.length)tot[s]--}}}
  let raw=line0;if(pop);else if(flat||bits===8&&wide===1)raw=b.subarray(at,at+w*n);else if(bits===8)for(let i=0,q=at;i<raw.length;i++,q+=wide)raw[i]=b[q];else for(let i=0,bit=0;i<raw.length;i++,bit+=bits)raw[i]=b[at+(bit>>3)]>>(8-bits-(bit&7))&max;
  if(ch){if(!pop){if(ch===1)for(let s=0,i=0;i<w;s++){let m=0;const e=Math.min(w,i+fx);if(tone)for(;i<e;i++)m+=tone[raw[i]];else for(;i<e;i++)m+=raw[i];tot[s]+=m}
    else{const [A,B,C]=direct;for(let s=0,i=0,z=w*3;i<z;s+=3){let r=0,g=0,u=0;for(const e=Math.min(z,i+fx*3);i<e;i+=3){r+=A[raw[i]];g+=B[raw[i+1]];u+=C[raw[i+2]]}tot[s]+=r;tot[s+1]+=g;tot[s+2]+=u}}}
   seen++;if((y+1)%fy===0||y===lines-1){for(let s=0,q=Math.floor(y/fy)*W*4;s<W;s++,q+=4){const k=seen*(s===W-1?w-s*fx:fx);if(ch===3){rgba[q]=tot[s*3]/k;rgba[q+1]=tot[s*3+1]/k;rgba[q+2]=tot[s*3+2]/k;rgba[q+3]=255}
      else if(tone){rgba[q]=rgba[q+1]=rgba[q+2]=tot[s]/k;rgba[q+3]=255}else{const z=tot[s],o=k-z,a0=pal[3]*o,a1=pal[7]*z,a=a0+a1;if(a){for(let j=0;j<3;j++)rgba[q+j]=(pal[j]*a0+pal[4+j]*a1)/a;rgba[q+3]=a/k}}}tot.fill(0);seen=0}continue}
  if(pal32)for(let i=0,q=p>>2;i<w;i++)px32[q++]=pal32[raw[i]];
  else if(grid)grid(raw,w,o,p);
  else if(direct)for(let i=0;i<raw.length;i+=3,p+=4){o[p]=direct[0][raw[i]];o[p+1]=direct[1][raw[i+1]];o[p+2]=direct[2][raw[i+2]];o[p+3]=255}
  else for(let i=0;i<raw.length;i+=n,p+=4){let k=0;for(let j=0;j<n;j++)k=k*256+raw[i+j];if(k!==last||n>6){for(let j=0;j<n;j++)v[j]=luts[j][raw[i+j]];lc=cs.rgb(v);last=k}o[p]=lc[0];o[p+1]=lc[1];o[p+2]=lc[2];o[p+3]=255}
  if(cutting){p=line?3:y*w*4+3;if(wide===2&&!flat)for(let i=0,q=at;i<raw.length;i+=n,p+=4){let hit=true;for(let j=0;j<n;j++,q+=2){const v=b[q]<<8|b[q+1];if(v<cut[2*j]||v>cut[2*j+1])hit=false}if(hit)o[p]=0}else for(let i=0;i<raw.length;i+=n,p+=4){let hit=true;for(let j=0;j<n&&hit;j++)hit=raw[i+j]>=cut[2*j]&&raw[i+j]<=cut[2*j+1];if(hit)o[p]=0}}
  if(line){for(let i=0,x=0,s=0;i<w;i++,x+=4){const a=line[x+3];sum[s]+=line[x]*a;sum[s+1]+=line[x+1]*a;sum[s+2]+=line[x+2]*a;sum[s+3]+=a;sum[s+4]++;if((i+1)%fx===0)s+=5}
   if((y+1)%fy===0||y===lines-1){let q=Math.floor(y/fy)*W*4;for(let s=0;s<sum.length;s+=5,q+=4){const a=sum[s+3];if(a){rgba[q]=sum[s]/a;rgba[q+1]=sum[s+1]/a;rgba[q+2]=sum[s+2]/a;rgba[q+3]=a/sum[s+4]}}sum.fill(0)}}}
 return {w:W,h:H,rgba,full:!part}}
// Prepara un JPEG per il browser: toglie i byte prima dell'inizio e l'orientamento EXIF, aggiunge la fine se manca e, con transform 0,
// il segno Adobe che dice «già in RGB». Restituisce anche componenti e misure; null se non è un JPEG.
function pdfJpegFix(b,transform){let p=0;while(p+3<b.length&&!(b[p]===255&&b[p+1]===0xD8&&b[p+2]===255))p++;if(p+3>=b.length)return null;const parts=[b.subarray(p,p+2)];p+=2;let n=0,w=0,h=0,adobe=-1,ids='',jfif=false,keep=[];
 while(p+3<b.length&&b[p]===255){const m=b[p+1];if(m===255){p++;continue}if(m===0xDA)break;if(m>=0xD0&&m<=0xD9||m===1){p+=2;continue}const len=b[p+2]<<8|b[p+3],s=b.subarray(p,p+2+len),tag=pdfLatin(s,4,9);
  if(m>=0xC0&&m<=0xCF&&m!==0xC4&&m!==0xC8&&m!==0xCC){h=s[5]<<8|s[6];w=s[7]<<8|s[8];n=s[9];ids=String.fromCharCode(s[10],s[13],s[16])}if(m===0xE0&&tag.startsWith('JFIF'))jfif=true;if(m===0xEE&&tag==='Adobe')adobe=s[15];if(!(m===0xE1&&tag==='Exif\0'))keep.push(s);p+=2+len}
 if(!n)return null;// Componenti chiamate R, G e B senza altre indicazioni: i browser non sono d'accordo, quindi lo si scrive.
 if(n===3&&adobe<0&&(transform===0||transform==null&&ids==='RGB'&&!jfif)){parts.push(Uint8Array.of(255,0xEE,0,14,65,100,111,98,101,0,100,0,0,0,0,0));keep=keep.filter(s=>s[1]!==0xE0)}
 const rest=b.subarray(p),cut=pdfFindLast(rest,'\xff\xd9')<0;return {n,w,h,adobe,cut,bytes:pdfCat(...parts,...keep,rest,cut?Uint8Array.of(255,0xD9):new Uint8Array(0))}}

// Interprete. Lo stato grafico è un oggetto nostro; al canvas si lasciano solo i ritagli, con save e restore.
// c è il canvas su cui si disegna adesso e (ox,oy) la sua posizione nella pagina: cambiano dentro gruppi e maschere.
const PDF_STOP={stop:true};
const pdfCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
// Cede il passo al browser. setTimeout aspetterebbe almeno 4 ms ogni volta; un messaggio no.
const pdfYield=()=>globalThis.scheduler?.yield?scheduler.yield():typeof MessageChannel==='function'?new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)}):new Promise(r=>setTimeout(r,0));
// Toglie le fermate di colore che stanno già sulla retta fra la prima e l'ultima del tratto, entro mezzo livello.
const pdfStops=l=>{const out=[l[0]];for(let i=0;i<l.length-1;){let lo=null,hi=null,j=i+1;const [t0,c0]=l[i];for(let k=i+1;k<l.length;k++){const dt=l[k][0]-t0;if(!(dt>0))break;let fit=true;const s=c0.map((v,q)=>(l[k][1][q]-v)/dt);if(lo)for(let q=0;q<3;q++)if(s[q]<lo[q]||s[q]>hi[q])fit=false;if(fit)j=k;const a=s.map(v=>v-.5/dt),b=s.map(v=>v+.5/dt);lo=lo?lo.map((v,q)=>Math.max(v,a[q])):a;hi=hi?hi.map((v,q)=>Math.min(v,b[q])):b;if(lo.some((v,q)=>v>hi[q]))break}out.push(l[j]);i=j}return out};
class PdfPainter{
 constructor(doc,ctx,o){Object.assign(this,o);this.doc=doc;this.c=ctx;this.ox=0;this.oy=0;this.stack=[];this.floor=0;this.extra=0;this.active=new Set();this.texts=[];this.count=0;this.unit=0;this.inText=false;this.knock=this.piece=null;this.union=null;this.turn=performance.now();this.res=null;this.mono=false;this.off=0;this.marks=[];this.compat=0;this.soft=null;this.base=null;this.clearPath()}
 start(m,box){this.base=m;const ink=()=>({cs:PDF_GRAY,css:'rgb(0,0,0)',pattern:null,none:false});this.view=m;this.s={m,box,fill:ink(),stroke:ink(),ca:1,CA:1,bm:'source-over',smask:null,tmask:null,lw:1,cap:0,join:0,miter:10,dash:[],phase:0,font:null,size:0,tc:0,tw:0,tz:1,tl:0,ts:0,tr:0};this.tm=this.lm=[1,0,0,1,0,0]}
 warn(code,detail){this.doc.warn(code,detail)}
 save(){this.flush();if(this.stack.length-this.floor>=1000){this.extra++;return}this.stack.push(this.s);this.s={...this.s};this.c.save()}
 restore(){this.flush();if(this.extra){this.extra--;return}if(this.stack.length<=this.floor)return;this.s=this.stack.pop();this.c.restore()}
 at(m){this.c.setTransform(m[0],m[1],m[2],m[3],m[4]-this.ox,m[5]-this.oy)}
 // Prepara il canvas a disegnare: matrice, opacità e fusione. Con una maschera attiva si disegna su un foglio a parte, che flush riporta sulla pagina.
 brush(m,alpha,box){const s=this.s,f=this.soft;if(f&&f.unit!==this.unit){const hit=b=>!b||!box||b[0]<box[2]+1&&box[0]<b[2]+1&&b[1]<box[3]+1&&box[1]<b[3]+1;if(f.seen.length>200||f.seen.some(hit))this.flush();else f.unit=this.unit}if(this.soft)this.soft.seen.push(box);if(this.piece&&(this.piece.unit!==this.unit||this.piece.alpha!==alpha))this.flush();if(this.knock)this.openPiece(alpha);else if(s.smask&&!this.soft&&!this.piece)this.openSoft(box);this.at(m);const on=this.piece;this.c.globalAlpha=on?1:alpha;this.c.globalCompositeOperation=on||this.soft?'source-over':s.bm}
 // Dentro un gruppo knockout ogni oggetto prende il posto dei precedenti: si disegna da solo su un foglio, poi si ritaglia la sua forma e si aggiunge il suo colore.
 openPiece(alpha){const b=this.whole(this.s.box)||{x:0,y:0,w:1,h:1},s=this.s,f=this.sheet(b);this.piece={f,alpha,unit:this.unit,bm:s.bm,mask:s.smask}}
 punch(f,alpha,bm,mask){const k=this.knock,b=f.b,c=this.c,put=(c,cv,x,y,op,a=1)=>{c.setTransform(1,0,0,1,0,0);c.globalCompositeOperation=op;c.globalAlpha=a;c.drawImage(cv,x,y)};let u=f.cv;
  if(mask||bm!=='source-over'&&k.below){const t=this.makeCanvas(b.w,b.h),q=t.getContext('2d');put(q,u,0,0,'source-over');if(mask)put(q,mask.cv,mask.x-b.x,mask.y-b.y,'destination-in');u=t;if(bm!=='source-over'&&k.below){const t=this.makeCanvas(b.w,b.h),q=t.getContext('2d');put(q,k.below.cv,k.below.x-b.x,k.below.y-b.y,'source-over');put(q,u,0,0,bm,alpha);put(q,f.cv,0,0,'destination-in');u=t;alpha=1}}
  put(c,f.cv,b.x-this.ox,b.y-this.oy,'destination-out');put(c,u,b.x-this.ox,b.y-this.oy,'lighter',alpha)}
 clipTo(p,rule,m,b){this.flush();this.at(m);this.c.clip(p,rule);this.s.box=pdfMeet(this.s.box,b)}
 whole(b){b=pdfMeet(b,this.s.box);const x=Math.floor(b[0]),y=Math.floor(b[1]),w=Math.ceil(b[2])-x,h=Math.ceil(b[3])-y;return w>0&&h>0&&Number.isFinite(w*h)?{x,y,w,h}:null}
 sheet(b){const keep=[this.c,this.ox,this.oy,this.soft,this.knock,this.piece],cv=this.makeCanvas(b.w,b.h);this.c=cv.getContext('2d');this.ox=b.x;this.oy=b.y;this.soft=this.knock=this.piece=null;return {cv,b,back:()=>{[this.c,this.ox,this.oy,this.soft,this.knock,this.piece]=keep}}}
 // Riporta un foglio sulla pagina, dopo averlo passato dalla maschera.
 lay(f,alpha,bm,mask){if(this.knock)return this.punch(f,alpha,bm,mask);if(mask){const c=f.cv.getContext('2d');c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='destination-in';c.drawImage(mask.cv,mask.x-f.b.x,mask.y-f.b.y)}this.at([1,0,0,1,0,0]);this.c.globalAlpha=alpha;this.c.globalCompositeOperation=bm;this.c.drawImage(f.cv,f.b.x,f.b.y)}
 openSoft(box){const b=this.whole(this.s.box);if(!b)return;const f=this.sheet(b);this.soft={...f,mask:this.s.smask,bm:this.s.bm,unit:this.unit,seen:[box]}}
 flush(){const k=this.piece;if(k){k.f.back();this.punch(k.f,k.alpha,k.bm,k.mask)}const f=this.soft;if(!f)return;f.back();this.lay(f,1,f.bm,f.mask)}
 // Disegna fn su un foglio suo e lo posa tutto insieme: serve ai gruppi trasparenti e ai motivi.
 async group(box,fn,alpha,bm,mask,seed){this.flush();const b=this.whole(box);if(!b)return;const under=this.c.canvas,ux=this.ox,uy=this.oy,f=this.sheet(b),keep=[this.floor,this.extra];if(seed&&under)this.c.drawImage(under,ux-b.x,uy-b.y);this.floor=this.stack.length;this.extra=0;let err=null;try{await fn()}catch(e){err=e}
  this.extra=0;while(this.stack.length>this.floor)this.restore();this.flush();[this.floor,this.extra]=keep;f.back();this.lay(f,alpha,bm,mask);if(err)throw err}
 // Come group, ma solo se opacità, fusione o maschera lo richiedono.
 async layered(box,alpha,fn,force,seed){this.flush();if(seed&&!this.knock&&this.s.bm!=='source-over'&&this.whole(box))return this.lifted(box,alpha,fn);const s=this.s,{ca,CA,bm,smask,tmask}=s;if(!force&&!this.knock&&alpha===1&&bm==='source-over'&&!smask)return fn();Object.assign(s,{ca:1,CA:1,bm:'source-over',smask:null,tmask:null});try{await this.group(box,fn,alpha,bm,smask,seed&&bm==='source-over')}finally{Object.assign(s,{ca,CA,bm,smask,tmask})}}
 // Un gruppo non isolato che poi si fonde con la pagina: lo si disegna da solo, per sapere dove copre, e sopra lo sfondo, per i suoi colori; poi lo sfondo si toglie.
 async lifted(box,alpha,fn){const s=this.s,{ca,CA,bm,smask,tmask}=s,b=this.whole(box),under=this.c.canvas,ux=this.ox,uy=this.oy,get=c=>c.getImageData(0,0,b.w,b.h),had=this.texts.length;Object.assign(s,{ca:1,CA:1,bm:'source-over',smask:null,tmask:null});let one,two,f;
  const pass=async seed=>{let im;const f=this.sheet(b),keep=[this.floor,this.extra],mine=this.s;if(seed)this.c.drawImage(under,ux-b.x,uy-b.y);this.floor=this.stack.length;this.extra=0;const c=this.c;try{await fn()}finally{this.extra=0;while(this.stack.length>this.floor)this.restore();this.flush();[this.floor,this.extra]=keep;f.back();this.s=mine}im=get(c);return im};
  try{one=await pass(false);this.texts.length=had;two=await pass(true)}finally{Object.assign(s,{ca,CA,bm,smask,tmask})}f=this.sheet(b);f.back();const c=f.cv.getContext('2d',{willReadFrequently:true});c.drawImage(under,ux-b.x,uy-b.y);const z=get(c).data,o=one.data,t=two.data;await this.pause();
  for(let i=0;i<o.length;i+=4){const a=o[i+3]/255;if(a)for(let k=0;k<3;k++)o[i+k]=(t[i+k]*t[i+3]-(1-a)*z[i+k]*z[i+3])/(255*a)}c.putImageData(one,0,0);this.lay(f,alpha,bm,smask)}
 // Un disegnatore su un altro canvas, con uno stato nuovo: maschere e caselle dei motivi.
 async child(c,x,y,m,box,fn){const p=new PdfPainter(this.doc,c,{signal:this.signal,makePath:this.makePath,makeCanvas:this.makeCanvas,yieldMs:this.yieldMs,back:this.back});p.start(m,box);Object.assign(p,{ox:x,oy:y,active:this.active,count:this.count,res:this.res,pictures:this.pictures});c.save();try{await fn(p)}finally{p.extra=p.floor=0;p.flush();while(p.stack.length)p.restore();c.restore();this.count=p.count}}
 // Esegue fn con uno stato suo: alla fine pila, tracciato e testo tornano com'erano, anche se i q non sono stati chiusi.
 async inside(key,fn){if(this.active.has(key)||this.active.size>=this.doc.limits.forms){this.warn('annidamento');return}this.active.add(key);this.save();const deep=this.extra,keep=[this.floor,this.extra,this.path,this.hair,this.pb,this.clipRule,this.cx,this.cy,this.tm,this.lm,this.res,this.mono,this.marks,this.off,this.tclip,this.base];
  this.floor=this.stack.length;this.extra=0;this.marks=[];this.tclip=null;this.clearPath();
  try{return await fn()}finally{this.extra=0;while(this.stack.length>this.floor)this.restore();[this.floor,this.extra,this.path,this.hair,this.pb,this.clipRule,this.cx,this.cy,this.tm,this.lm,this.res,this.mono,this.marks,this.off,this.tclip,this.base]=keep;this.active.delete(key);this.restore()}}
 async pause(){if(this.signal?.aborted)throw pdfError('interrotto','Disegno interrotto');if(performance.now()-this.turn<this.yieldMs)return;await pdfYield();this.turn=performance.now();if(this.signal?.aborted)throw pdfError('interrotto','Disegno interrotto')}
 // Legge ed esegue un contenuto. Un errore costa un comando, non la pagina; troppi errori di fila fermano la lettura.
 async run(bytes,res){const lx=new PdfLexer(bytes);let args=[],bad=0,words=0;this.res=res;const had=this.defaults,back=this.lx;this.lx=lx;this.defaults=await this.usual(res);try{return await this.steps(lx,args,bad,words)}finally{this.defaults=had;this.lx=back}}
 // DefaultGray, DefaultRGB e DefaultCMYK delle risorse sostituiscono i colori del dispositivo.
 async usual(res){const all=await this.doc.key(res,'ColorSpace');if(!(all instanceof PdfDict))return null;let o=null;for(const k in PDF_DEFAULTS)if(all.has(PDF_DEFAULTS[k])){const c=await pdfColorSpace(this.doc,new PdfName('Device'+k),res);if(c&&c!==PDF_DEVICE['Device'+k])(o=o||{})[k]=c}return o}
 async steps(lx,args,bad,words){
  for(;;){let o;try{o=lx.next()}catch(e){this.warn('oggetto-illeggibile');args=[];continue}if(o===PDF_EOF)return;
   if(!(o instanceof PdfOp)){if(!(++words&4095))await this.pause();if(args.length>=64)args.shift();args.push(o);continue}
   if(!this.inText)this.unit++;if(++this.count>this.doc.limits.ops){this.warn('pagina-troppo-complessa');throw PDF_STOP}if(!(this.count&63))await this.pause();
   let names=PDF_OPS[o.op]?[o.op]:pdfSplitOps(o.op);
   if(!names){
    // Un operatore e il numero che lo segue, attaccati («q1 0 0 1»).
    const g=/^([A-Za-z*]+)[-+.\d]/.exec(o.op);if(g&&Object.hasOwn(PDF_OPS,g[1])){names=[g[1]];lx.pos-=o.op.length-g[1].length}}
   if(!names){args=[];if(!/^[\]>){}]+$/.test(o.op)&&++bad>500){this.warn('contenuto-illeggibile');return}if(!this.compat)this.warn('operatore-sconosciuto',o.op.slice(0,20));continue}
   bad=0;for(const n of names){try{const r=this.exec(n,args);if(r)await r}catch(e){if(e===PDF_STOP||e.code==='interrotto')throw e;this.warn('operatore-non-riuscito',n)}args=[];this.lx=lx}}}
 exec(name,a){const [n,fn,free]=PDF_OPS[name];if(a.length<n||!free&&n&&!a.slice(-n).every(Number.isFinite)){this.warn('argomenti-mancanti',name);return}return fn(this,n&&a.length>n&&free!==2?a.slice(-n):a)}

 // Tracciati. pb è il rettangolo che li contiene, hair i rettangoli senza spessore, che si vedono come linee sottili.
 // segs conta i tratti del sottotracciato aperto, still dice se non si è mai mosso dal punto di partenza: dots e lone raccolgono punti e linee sole.
 clearPath(){this.path=null;this.hair=null;this.dots=this.lone=null;this.segs=0;this.still=false;this.pb=[Infinity,Infinity,-Infinity,-Infinity];this.clipRule='';this.cx=this.cy=this.sx=this.sy=0}
 reach(x,y){const b=this.pb;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
 endSub(){if(this.segs){if(this.still)(this.dots??=[]).push(this.sx,this.sy);else if(this.segs===1)(this.lone??=[]).push(this.sx,this.sy,this.cx,this.cy)}this.segs=0;this.still=true}
 move(x,y){this.path=this.path||this.makePath();this.endSub();this.path.moveTo(x,y);this.reach(x,y);this.cx=this.sx=x;this.cy=this.sy=y}
 line(x,y){if(!this.path)return this.move(x,y);this.segs++;if(x!==this.sx||y!==this.sy)this.still=false;this.path.lineTo(x,y);this.reach(x,y);this.cx=x;this.cy=y}
 curve(a,b,c,d,x,y){if(!this.path)this.move(a,b);this.path.bezierCurveTo(a,b,c,d,x,y);this.segs+=2;if(x!==this.sx||y!==this.sy||a!==x||b!==y||c!==x||d!==y)this.still=false;this.reach(a,b);this.reach(c,d);this.reach(x,y);this.cx=x;this.cy=y}
 rect(x,y,w,h){this.path=this.path||this.makePath();this.endSub();if(!w&&!h)(this.dots??=[]).push(x,y);this.path.rect(x,y,w,h);this.reach(x,y);this.reach(x+w,y+h);this.cx=this.sx=x;this.cy=this.sy=y;if(!w!==!h){this.hair=this.hair||this.makePath();this.hair.moveTo(x,y);this.hair.lineTo(x+w,y+h)}}
 close(){if(this.path){if(this.still)this.segs++;this.endSub();this.path.closePath();this.cx=this.sx;this.cy=this.sy}}
 async paint(rule,stroke){const s=this.s,p=this.path;if(p&&!this.off){const box=pdfBounds(s.m,this.pb);this.endSub();if(rule&&this.lone){const l=this.lone;this.hair??=this.makePath();for(let i=0;i<l.length;i+=4){this.hair.moveTo(l[i],l[i+1]);this.hair.lineTo(l[i+2],l[i+3])}}
   // Un punto tracciato con estremi tondi o quadrati si vede: al canvas serve un trattino minuscolo.
   if(stroke&&s.cap&&this.dots){const l=this.dots,e=Math.max(Math.abs(s.lw)*.001,.01/pdfScaleOf(s.m));for(let i=0;i<l.length;i+=2){p.moveTo(l[i],l[i+1]);p.lineTo(l[i]+e,l[i+1])}}
   const hair=this.hair,fill=async()=>{await this.fillPath(p,rule,s.m,box);if(hair&&!s.fill.pattern)this.hairline(hair,box)};
   if(rule&&stroke&&!this.knock&&(s.ca<1||s.CA<1||s.bm!=='source-over'))await this.both(box,fill,()=>this.strokePath(p,s.m,s.lw,box));
   else{if(rule)await fill();if(stroke)await this.strokePath(p,s.m,s.lw,box)}}
  if(this.clipRule)this.clipTo(p||this.makePath(),this.clipRule,s.m,p?pdfBounds(s.m,this.pb):[0,0,0,0])
  this.clearPath()}
 // Riempimento e tratto insieme valgono come un oggetto solo: il tratto copre il riempimento, non ci si somma.
 both(box,fill,stroke){const s=this.s,w=Math.abs(s.lw)*pdfScaleOf(s.m)*(s.join?1:Math.max(1,Math.min(s.miter,10)))+2,{ca,CA}=s;box=[box[0]-w,box[1]-w,box[2]+w,box[3]+w];if(ca===CA)return this.layered(box,ca,async()=>{await fill();await stroke()},true);
  // Con colori pieni basta un foglio: il tratto toglie il riempimento sotto di sé e prende il suo posto.
  if(!s.stroke.pattern&&!s.stroke.none)return this.layered(box,1,async()=>{s.ca=ca;await fill();s.CA=1;s.bm='destination-out';await stroke();s.CA=CA;s.bm='lighter';await stroke();s.bm='source-over'},true);
  return this.layered(box,1,async()=>{this.knock={below:null};s.ca=ca;s.CA=CA;this.unit++;await fill();this.unit++;await stroke()},true)}
 fillPath(p,rule,m,box){const s=this.s,f=s.fill;if(f.none)return;if(f.pattern)return this.layered(box,s.ca,async()=>{this.save();this.clipTo(p,rule,m,box);await this.paintPattern(f.pattern,box);this.restore()});
  this.brush(m,s.ca,box);this.c.fillStyle=f.css;this.c.fill(p,rule)}
 // Tratti, lettere di sistema e maschere riempiti con un motivo: prima la forma, poi il motivo solo dove c'è la forma.
 shaped(which,box,alpha,fn){const s=this.s,f=s[which];box=[box[0]-2,box[1]-2,box[2]+2,box[3]+2];return this.layered(box,alpha,()=>this.group(box,async()=>{s[which]={...f,pattern:null};try{fn()}finally{s[which]=f}await this.group(box,()=>this.paintPattern(f.pattern,box),1,'source-in')},1,'source-over'))}
 // Due maschere insieme: resta ciò che passa da entrambe.
 meet(a,b){if(!a||!b)return a||b||null;const cv=this.makeCanvas(a.cv.width,a.cv.height),c=cv.getContext('2d');c.drawImage(a.cv,0,0);c.globalCompositeOperation='destination-in';c.drawImage(b.cv,b.x-a.x,b.y-a.y);return {cv,x:a.x,y:a.y}}
 hairline(p,box){const s=this.s;if(s.fill.none)return;this.brush(s.m,s.ca,box);this.pen(1/pdfScaleOf(s.m),true);this.c.strokeStyle=s.fill.css;this.c.stroke(p)}
 // La penna: mai più sottile di un punto dello schermo. k riporta lo spessore alle misure della matrice in uso.
 pen(w,plain){const c=this.c,s=this.s;c.lineWidth=w;c.lineCap=plain?'butt':['butt','round','square'][s.cap]||'butt';c.lineJoin=plain?'miter':['miter','round','bevel'][s.join]||'miter';c.miterLimit=Math.max(1,s.miter);c.setLineDash(plain?[]:s.dash);c.lineDashOffset=s.phase}
 strokePath(p,m,lw,box){const s=this.s,f=s.stroke;if(f.none)return;if(f.pattern){const w=Math.abs(lw)*pdfScaleOf(m)*(s.join?1:2);return this.shaped('stroke',[box[0]-w,box[1]-w,box[2]+w,box[3]+w],s.CA,()=>this.strokePath(p,m,lw,box))}const w=s.smask?Math.abs(lw)*pdfScaleOf(m)*(s.join?1:Math.max(1,s.miter))+1:0;this.brush(m,s.CA,[box[0]-w,box[1]-w,box[2]+w,box[3]+w]);this.pen(Math.max(Math.abs(lw),(lw?.6:1)/pdfScaleOf(m)));this.c.strokeStyle=f.css;this.c.stroke(p)}

 // Colori: which è fill oppure stroke. Dentro un glifo Type 3 senza colori propri (d1) i comandi di colore non contano.
 async space(which,name){if(this.mono)return;const cs=await pdfColorSpace(this.doc,name,this.res);this.s[which]={cs,...this.ink(cs?cs.rgb(cs.initial):[0,0,0]),pattern:null,none:!!cs?.none}}
 // Il colore pronto per il canvas, dopo l'eventuale funzione di trasferimento (TR).
 ink(raw){const x=this.s.xf;return {raw,css:pdfCss(x?raw.map((v,i)=>x[i][Math.round(v)]):raw)}}
 device(which,cs,a){if(!this.mono)this.s[which]={cs,...this.ink((this.defaults?.[cs.name]||cs===PDF_CMYK&&this.doc.cmyk||cs).rgb(a)),pattern:null,none:false}}
 color(which,a){if(this.mono)return;let cs=this.s[which].cs;if(cs?.name==='Pattern')return this.pattern(which,cs,a);a=a.filter(Number.isFinite);cs=cs||pdfByCount(a.length);if(!cs||a.length<cs.n){this.warn('argomenti-mancanti','scn');return}this.s[which]={cs:this.s[which].cs,...this.ink(cs.rgb(a.slice(-cs.n))),pattern:null,none:!!cs.none}}
 // Motivi e sfumature come colore. La loro matrice parte dalla pagina (o dal form), non da quella del momento.
 async pattern(which,cs,a){const o=a.at(-1) instanceof PdfName?await this.resource('Pattern',a.at(-1).name):null,f={cs,css:'rgb(0,0,0)',pattern:null,none:true},doc=this.doc;this.s[which]=f;if(!o)return;const m=pdfMul(pdfMatrix(await doc.list(await doc.key(o,'Matrix')))||[1,0,0,1,0,0],this.base);
  if(await doc.key(o,'PatternType')===2)f.pattern={shade:await doc.key(o,'Shading'),m};else if(o instanceof PdfStream){const v=a.filter(Number.isFinite),b=cs.base||pdfByCount(v.length);f.pattern={tile:o,m,css:await doc.key(o,'PaintType')===2?b&&v.length>=b.n?pdfCss(b.rgb(v)):'rgb(0,0,0)':''}}f.none=!f.pattern}
 paintPattern(p,box){return p.tile?this.tile(p,box):this.shade(p.shade,p.m,box,true)}
 async tile(pt,box){const doc=this.doc,o=pt.tile,bb=await doc.box(await doc.key(o,'BBox')),inv=pdfInverse(pt.m);if(!bb||!inv){this.warn('motivo-saltato');return}const xs=Math.abs(await doc.key(o,'XStep'))||bb[2]-bb[0],ys=Math.abs(await doc.key(o,'YStep'))||bb[3]-bb[1],r=await doc.key(o,'Resources'),bytes=await doc.stream(o),area=pdfBounds(inv,pdfMeet(box,this.s.box)),m=pt.m;
  const cell=(p,m)=>p.inside(o,async()=>{const s=p.s,ink=()=>({cs:PDF_GRAY,css:pt.css||'rgb(0,0,0)',pattern:null,none:false});Object.assign(s,{m,fill:ink(),stroke:ink(),ca:1,CA:1,bm:'source-over',smask:null,tmask:null,lw:1,cap:0,join:0,miter:10,dash:[],phase:0,tr:0,tc:0,tw:0,tz:1,ts:0});p.base=m;p.mono=!!pt.css;const q=p.makePath();q.rect(bb[0],bb[1],bb[2]-bb[0],bb[3]-bb[1]);p.clipTo(q,'nonzero',m,pdfBounds(m,bb));const had=p.texts.length;try{await p.run(bytes,r instanceof PdfDict?r:p.res)}finally{p.texts.length=had}});
  const i0=Math.ceil((area[0]-bb[2])/xs),i1=Math.floor((area[2]-bb[0])/xs),j0=Math.ceil((area[1]-bb[3])/ys),j1=Math.floor((area[3]-bb[1])/ys);if(!((i1-i0+1)*(j1-j0+1)>0))return;
  // Poche caselle si disegnano una per una; tante, una volta sola su un foglio che si ripete.
  if((i1-i0+1)*(j1-j0+1)<=9){for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)await cell(this,pdfMul([1,0,0,1,i*xs,j*ys],m));return}
  const W=pdfClamp(Math.round(xs*Math.hypot(m[0],m[1])),1,3000),H=pdfClamp(Math.round(ys*Math.hypot(m[2],m[3])),1,3000),key=[W,H,pt.css].join(),all=this.tiles=this.tiles||new Map();let e=all.get(o);
  if(e?.key!==key){const cv=this.makeCanvas(W,H),t=[W/xs,0,0,H/ys,-bb[0]*W/xs,-bb[1]*H/ys],a1=Math.ceil((bb[2]-bb[0])/xs-.001)-1,b1=Math.ceil((bb[3]-bb[1])/ys-.001)-1,a=Math.min(a1,b1?24:600),b=Math.min(b1,a1?24:600);if(a<a1||b<b1)this.warn('motivo-incompleto');await this.child(cv.getContext('2d'),0,0,t,[0,0,W,H],async p=>{for(let j=-b;j<=0;j++)for(let i=-a;i<=0;i++)await cell(p,pdfMul([1,0,0,1,i*xs,j*ys],t))});e={key,cv};all.set(o,e)}
  const kx=W/xs,ky=H/ys;this.brush(pdfMul([1/kx,0,0,1/ky,bb[0],bb[1]],m),1);this.c.fillStyle=this.c.createPattern(e.cv,'repeat');this.c.fillRect((area[0]-bb[0])*kx,(area[1]-bb[1])*ky,(area[2]-area[0])*kx,(area[3]-area[1])*ky)}
 // Sfumature. back: la sfumatura fa da motivo, e vale anche il suo colore di sfondo.
 async shade(o,m,box,back){const doc=this.doc,skip=()=>this.warn('sfumatura-saltata'),type=await doc.key(o,'ShadingType'),d=o instanceof PdfStream?o.dict:o,inv=pdfInverse(m),b=this.whole(box);if(!b)return;if(!(d instanceof PdfDict)||!(type>=1&&type<=7)||!inv)return skip();
  const cs=await pdfColorSpace(doc,d.get('ColorSpace')??null,this.res),fn=d.has('Function')?await pdfFunction(doc,d.get('Function')):null,nums=async k=>(await doc.list(d.get(k))).map(Number),alpha=this.s.ca,bg=await nums('Background'),bb=await doc.box(d.get('BBox'));if(!cs||type<4&&!fn)return skip();
  if(back&&bg.length>=cs.n){this.brush([1,0,0,1,0,0],alpha);this.c.fillStyle=this.ink(cs.rgb(bg)).css;this.c.fillRect(b.x,b.y,b.w,b.h)}
  this.save();try{if(bb){const q=this.makePath();q.rect(bb[0],bb[1],bb[2]-bb[0],bb[3]-bb[1]);this.clipTo(q,'nonzero',m,pdfBounds(m,bb))}
   let ball=null;if(type===2||type===3){const k=await nums('Coords'),dom=await nums('Domain'),ext=await doc.list(d.get('Extend'));if(k.length<(type===2?4:6)||!k.every(Number.isFinite))return skip();const [a,z]=dom.length===2?dom:[0,1];
    // Due cerchi uno fuori dall'altro e senza prolungamento: il canvas sceglie sempre il cerchio più avanti, anche se non si vede. Si fa punto per punto.
    ball=type===3&&(ext[0]!==true||ext[1]!==true)&&Math.hypot(k[3]-k[0],k[4]-k[1])>Math.abs(k[5]-k[2])?{k,ext,tab:Array.from({length:1025},(_,i)=>[...cs.rgb(fn([a+(z-a)*i/1024]))])}:null;
    if(!ball){this.brush(m,alpha);const c=this.c,g=type===2?c.createLinearGradient(k[0],k[1],k[2],k[3]):c.createRadialGradient(k[0],k[1],Math.max(0,k[2]),k[3],k[4],Math.max(0,k[5]));
    if(ext[0]!==true)g.addColorStop(0,'rgba(0,0,0,0)');
    // I colori si calcolano una volta per sfumatura. Delle 257 prove restano solo quelle che una riga dritta fra le vicine non dà già.
    const memo=doc.shades??=new WeakMap(),raw=d.get('ColorSpace');let e=memo.get(o);if(!e||e.cs!==cs&&raw instanceof PdfName){const ts=Array.from({length:257},(_,i)=>i/256);for(const b of fn.breaks||[]){const t=(b-a)/(z-a);if(t>1e-6&&t<1-1e-6)ts.push(t-1e-7,t)}ts.sort((x,y)=>x-y);memo.set(o,e={cs,all:ts.map(t=>[t,[...cs.rgb(fn([a+(z-a)*t]))]])});e.few=pdfStops(e.all)}
    for(const [t,v] of this.s.xf?e.all:e.few)g.addColorStop(t,this.ink(v).css);if(ext[1]!==true)g.addColorStop(1,'rgba(0,0,0,0)');
    const r=pdfBounds(inv,[b.x,b.y,b.x+b.w,b.y+b.h]);c.fillStyle=g;c.fillRect(r[0],r[1],r[2]-r[0],r[3]-r[1]);return}}
   // Gli altri tipi si calcolano punto per punto su un foglio grande quanto l'area visibile, o meno se è enorme.
   const f=Math.max(1,Math.sqrt(b.w*b.h/4e6)),w=Math.ceil(b.w/f),h=Math.ceil(b.h/f),px=new Uint8ClampedArray(w*h*4),put=(i,c)=>{px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];px[i+3]=255};
   if(ball){const {k:[x0,y0,r0,x1,y1,r1],ext,tab}=ball,dx=x1-x0,dy=y1-y0,dr=r1-r0,A=dx*dx+dy*dy-dr*dr,fit=t=>r0+t*dr>=0&&(t>=0||ext[0]===true)&&(t<=1||ext[1]===true);
    for(let y=0,i=0;y<h;y++){if(!(y&31))await this.pause();for(let x=0;x<w;x++,i+=4){const q=pdfPoint(inv,b.x+(x+.5)*f,b.y+(y+.5)*f),X=q[0]-x0,Y=q[1]-y0,B=X*dx+Y*dy+r0*dr,D=B*B-A*(X*X+Y*Y-r0*r0);if(D<0)continue;const s=Math.sqrt(D);let t=(B+s)/A;if(!fit(t)){t=(B-s)/A;if(!fit(t))continue}put(i,tab[pdfClamp(Math.round(t*1024),0,1024)])}}}
   else if(type===1){let dom=await nums('Domain');if(dom.length<4)dom=[0,1,0,1];const t=pdfInverse(pdfMul(pdfMatrix(await nums('Matrix'))||[1,0,0,1,0,0],m));if(!t)return skip();for(let y=0,i=0;y<h;y++){if(!(y&15))await this.pause();for(let x=0;x<w;x++,i+=4){const q=pdfPoint(t,b.x+(x+.5)*f,b.y+(y+.5)*f);if(q[0]>=dom[0]&&q[0]<=dom[1]&&q[1]>=dom[2]&&q[1]<=dom[3])put(i,cs.rgb(fn(q)))}}}
   else{const list=await this.mesh(o,type,cs,fn,await nums('Decode'),pdfMul(m,[1/f,0,0,1/f,-b.x/f,-b.y/f]));let n=0;for(const t of list){n+=64+pdfTriangle(px,w,h,t);if(n>65536){n=0;await this.pause()}}}
   this.brush([f,0,0,f,b.x,b.y],alpha);this.c.drawImage(pdfSurface({w,h,rgba:px},this.makeCanvas),0,0)}finally{this.restore()}}
 // Maglie: triangoli liberi (4), griglie (5), superfici di Coons (6) e tensoriali (7). Restituisce triangoli con i colori ai vertici.
 async mesh(o,type,cs,fn,dec,m){const doc=this.doc,num=async k=>Number(await doc.key(o,k))||0,bp=await num('BitsPerCoordinate'),bc=await num('BitsPerComponent'),bf=await num('BitsPerFlag'),per=await num('VerticesPerRow'),data=await doc.stream(o);let turns=0;const r=new PdfBits(data,0,data.length),n=fn?1:cs.n,out=[];if(!bp||!bc||dec.length<4+2*n){this.warn('sfumatura-saltata');return out}
  const val=(bits,i)=>dec[2*i]+r.bits(bits)*(dec[2*i+1]-dec[2*i])/(2**bits-1),point=()=>{const x=val(bp,0),y=val(bp,1);return pdfPoint(m,x,y)},color=()=>{const v=[];for(let i=0;i<n;i++)v.push(val(bc,2+i));return v},plain=fn||cs===PDF_RGB||cs===PDF_GRAY,ink=v=>v.q??={p:v.p,c:fn?v.c:cs.rgb(v.c)};
  // Con una funzione il parametro si interpola e il colore si cerca alla fine.
  if(fn){const a=dec[4],z=dec[5];out.ramp={a,k:z===a?0:255/(z-a),c:Array.from({length:256},(_,i)=>cs.rgb(fn([a+(z-a)*i/255])))}}const push=(a,b,c)=>out.push({v:[ink(a),ink(b),ink(c)],ramp:out.ramp}),far=(a,b)=>Math.max(Math.abs(a.p[0]-b.p[0]),Math.abs(a.p[1]-b.p[1]));
  // I colori si mescolano nello spazio della sfumatura: se non è RGB, i triangoli grandi si dividono.
  const add=(a,b,c)=>{const n=plain||type>5?1:Math.min(16,Math.ceil(Math.max(far(a,b),far(b,c),far(a,c))/12)||1);if(n<2)return push(a,b,c);const at=(i,j)=>{const u=i/n,v=j/n,w=1-u-v,mix=(x,y,z)=>x.map((_,k)=>x[k]*w+y[k]*u+z[k]*v);return {p:mix(a.p,b.p,c.p),c:mix(a.c,b.c,c.c)}};let up=null;for(let j=0;j<=n;j++){const row=[];for(let i=0;i<=n-j;i++)row.push(at(i,j));if(up)for(let i=0;i<row.length;i++){push(up[i],up[i+1],row[i]);if(i)push(up[i],row[i-1],row[i])}up=row}},vertex=()=>{const p=point(),c=color();r.align();return {p,c}};
  try{if(type===4){let a,b,c;while(out.length<1e6){const f=r.bits(bf)&3,v=vertex();if(f===0||!c){a=v;r.bits(bf);b=vertex();r.bits(bf);c=vertex()}else{if(f===1)a=b;b=c;c=v}add(a,b,c)}}
   else if(type===5){let up=null;while(per>1&&out.length<1e6){const row=[];for(let i=0;i<per;i++)row.push(vertex());if(up)for(let i=1;i<per;i++){add(up[i-1],up[i],row[i-1]);add(up[i],row[i-1],row[i])}up=row}}
   else{let P=null,C=null;while(out.length<1e6){const f=r.bits(bf)&3,np=[],nc=[];if(f&&P){const k=f*3;for(let i=0;i<4;i++)np.push(P[(k+i)%12]);nc.push(C[f],C[(f+1)%4])}while(np.length<(type===7?16:12))np.push(point());while(nc.length<4)nc.push(color());r.align();P=np;C=nc;pdfPatch(P,C,add);if(!(++turns&7))await this.pause()}}}
  catch(e){if(e.code==='interrotto')throw e}return out}

 // Testo.
 async setFont(name,size){const s=this.s;s.size=size;const d=await this.resource('Font',name);s.font=d instanceof PdfDict?await this.fontOf(d):null}
 fontOf(d){const all=this.doc.fonts=this.doc.fonts||new WeakMap();return this.doc.remember(all,d,()=>pdfFont(this.doc,d))}
 async resource(kind,name){const r=await this.doc.key(await this.doc.key(this.res,kind),name);if(r==null)this.warn('risorsa-mancante',kind+' '+name);return r}
 textMove(x,y){this.tm=this.lm=pdfMul([1,0,0,1,x,y],this.lm)}
 // Con la trasparenza le lettere di una scritta sono un oggetto solo: dove si toccano il colore non deve raddoppiare.
 async show(parts){const s=this.s,mode=s.tr&3;if(s.ca<1&&!this.off&&!this.knock&&s.font){if(mode===2)return this.layered(s.box,s.ca,()=>this.spell(parts),true);if(mode===0&&s.font.face&&!s.fill.pattern&&s.tk!==false){const u=this.union={p:this.makePath(),b:[Infinity,Infinity,-Infinity,-Infinity],n:0};try{await this.spell(parts)}finally{this.union=null}if(u.n)return this.fillPath(u.p,'nonzero',[1,0,0,1,0,0],u.b);return}}return this.spell(parts)}
 async spell(parts){const s=this.s,f=s.font,doc=this.doc;if(!f||!s.size){if(!f)this.warn('testo-senza-font');return}
  const from=pdfMul([s.size*s.tz,0,0,s.size,0,s.ts],this.tm),k=s.size/1000,up=f.vertical;let text='',len=0;
  const go=(x,y)=>{this.tm=pdfMul([1,0,0,1,x,y],this.tm);len+=up?y:x};
  for(const p of parts){if(typeof p==='number'){if(p<-200&&text&&!text.endsWith(' '))text+=' ';if(up)go(0,-p*k);else go(-p*k*s.tz,0);continue}if(!(p instanceof PdfStr))continue;
   for(const g of f.decode(p)){text+=g.text;const extra=s.tc+(g.space?s.tw:0);if(!g.text&&(g.gid||!f.face)&&!f.type3)this.warn('testo-non-leggibile',f.name);
    if(!this.off){if(s.tk===false)this.unit++;const m=pdfMul([s.size*s.tz,0,0,s.size,0,s.ts],this.tm),r=this.glyph(f,g,pdfMul(up?pdfMul([1,0,0,1,-g.vx/1000,-g.vy/1000],m):m,s.m));if(r)await r}
    if(up)go(0,g.wy*k+extra);else go((g.width*k+extra)*s.tz,0)}}
  if(!text||this.off)return;const page=pdfMul(pdfMul(from,s.m),this.back),one=pdfMul(pdfMul(this.lineOf(from,s),s.m),this.back);this.texts.push({text,matrix:page,width:Math.abs(len)*(up?Math.hypot(one[2],one[3]):Math.hypot(one[0],one[1]))})}
 lineOf(from,s){const x=s.size*s.tz||1,y=s.size||1;return [from[0]/x,from[1]/x,from[2]/y,from[3]/y,0,0]}
 glyph(f,g,m){if(f.type3)return this.s.tr===3?null:this.type3(f,g,m);const mode=this.s.tr&3,fill=mode===0||mode===2,stroke=mode===1||mode===2,clip=this.s.tr>3;if(mode===3&&!clip)return;
  if(!f.face)return this.sysGlyph(f,g,m,fill,stroke);
  f.paths=f.paths||new Map();let e=f.paths.get(g.gid);if(e)this.doc.again(e.said);else{const {r,said}=this.doc.hear(()=>pdfTry(()=>f.face.glyph(g.gid),[])),cmd=r||[];if(cmd.length){const p=this.makePath(),b=[Infinity,Infinity,-Infinity,-Infinity];pdfTrace(p,cmd,null,b);e={p,cmd,b,said}}else e={p:null,said};f.paths.set(g.gid,e)}
  if(!e.p)return;const t=pdfMul(f.face.matrix,m),box=pdfBounds(t,e.b);if(clip){this.tclip=this.tclip||{p:this.makePath(),b:[Infinity,Infinity,-Infinity,-Infinity]};pdfTrace(this.tclip.p,e.cmd,t,this.tclip.b)}
  const u=this.union;if(u&&fill){u.p.addPath(e.p,{a:t[0],b:t[1],c:t[2],d:t[3],e:t[4],f:t[5]});u.n++;u.b=[Math.min(u.b[0],box[0]),Math.min(u.b[1],box[1]),Math.max(u.b[2],box[2]),Math.max(u.b[3],box[3])];return}
  if(fill){const r=this.fillPath(e.p,'nonzero',t,box);if(r&&stroke)return r.then(()=>this.strokeGlyph(e.p,t,box));if(r)return r}if(stroke)return this.strokeGlyph(e.p,t,box)}
 strokeGlyph(p,t,box){return this.strokePath(p,t,this.s.lw*pdfScaleOf(this.s.m)/pdfScaleOf(t),box)}
 // Un font non incorporato: la lettera di sistema, stretta o allargata fino alla larghezza scritta nel PDF.
 sysGlyph(f,g,m,fill,stroke){const t=g.draw??g.text;if(!t||!t.trim())return;const s=this.s,y=f.css;if(fill&&stroke&&(s.fill.pattern||s.stroke.pattern)){const tr=s.tr,half=(a,b)=>{const r=this.sysGlyph(f,g,m,a,b);s.tr=tr;return r},r=half(true,false),next=()=>{s.tr=tr&3;return half(false,true)};return r?r.then(next):next()}const bad=fill&&s.fill.pattern?'fill':stroke&&s.stroke.pattern?'stroke':'';if(bad)return this.shaped(bad,pdfBounds(m,[-.5,-.5,1.5,1.3]),bad==='fill'?s.ca:s.CA,()=>this.sysGlyph(f,g,m,fill,stroke));const bx=pdfBounds(m,[-1.5,-1.5,2.5,2.5]);let c=this.c;c.font=`${y.style} ${y.weight} 100px ${y.family}`;const w=c.measureText(t).width,want=g.width/10,fit=w>0&&want>0&&!f.vertical?want/w:1,k=fit>1.5?1:Math.max(fit,.3);let at=pdfMul([k/100,0,0,-.01,0,0],m);
  // In verticale la lettera sta al centro della colonna; trattini e parentesi ruotano, virgole e kana piccoli salgono a destra.
  if(f.vertical){const x=(want-w)/2,c=w/2;at=pdfMul(/[ー〜～―—–…‥‖∥＿｜|（）()［］\[\]｛｝{}〈〉《》「」『』【】〔〕：；＝=]/.test(t)?[0,1,-1,0,x+c-38,-38-c]:/[、。，．]/.test(t)?[1,0,0,1,x+60,-60]:/[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/.test(t)?[1,0,0,1,x+12,-12]:[1,0,0,1,x,0],at)}

  const face=c.font;if(s.tr>3){this.tclip??={p:this.makePath(),b:[Infinity,Infinity,-Infinity,-Infinity]};(this.tclip.sys??=[]).push({face,t,at})}if(fill&&!s.fill.none){this.brush(at,s.ca,bx);c=this.c;c.font=face;c.fillStyle=s.fill.css;c.fillText(t,0,0)}if(stroke&&!s.stroke.none){this.brush(at,s.CA,bx);c=this.c;c.font=face;this.pen(s.lw*pdfScaleOf(s.m)/pdfScaleOf(m)*100);c.strokeStyle=s.stroke.css;c.strokeText(t,0,0)}}
 async type3(f,g,m){const t=f.type3,st=await this.doc.get(t.procs.get(g.name));if(!(st instanceof PdfStream)){if(g.name)this.warn('glifo-mancante',g.name);return}t.bytes=t.bytes||new Map();let b=t.bytes.get(st);if(!b){b=await this.doc.stream(st);t.bytes.set(st,b)}const res=t.resources||this.res;
  await this.inside(st,async()=>{const s=this.s;s.m=pdfMul(t.matrix,m);s.tr=0;s.tc=s.tw=s.ts=0;s.tz=1;this.inGlyph=(this.inGlyph||0)+1;const had=this.texts.length;try{await this.run(b,res)}finally{this.inGlyph--;this.texts.length=had}})}
 endText(){const t=this.tclip;if(!t)return;this.tclip=null;if(t.sys){this.flush();const s=this.s,b=this.whole(s.box);if(!b)return;const cv=this.makeCanvas(b.w,b.h),c=cv.getContext('2d');c.setTransform(1,0,0,1,-b.x,-b.y);c.fillStyle='rgb(0,0,0)';if(t.b[0]<=t.b[2])c.fill(t.p,'nonzero');for(const {face,t:x,at:m} of t.sys){c.setTransform(m[0],m[1],m[2],m[3],m[4]-b.x,m[5]-b.y);c.font=face;c.fillText(x,0,0)}s.tmask=this.meet({cv,x:b.x,y:b.y},s.tmask);s.smask=this.meet(s.smask,s.tmask);return}this.clipTo(t.p,'nonzero',[1,0,0,1,0,0],t.b)}

 // Oggetti esterni.
 async object(name){const o=await this.resource('XObject',name);if(!(o instanceof PdfStream)||this.off||o.dict.has('OC')&&await this.unseen(await this.doc.key(o,'OC')))return;const t=(await this.doc.key(o,'Subtype'))?.name;if(t==='Form'||!t&&o.dict.has('BBox'))return this.form(o);if(t==='Image')return this.image(o);this.warn('oggetto-sconosciuto',t)}
 async form(o){const doc=this.doc;await this.inside(o,async()=>{const s=this.s,m=pdfMatrix(await doc.list(await doc.key(o,'Matrix'))),b=await doc.box(await doc.key(o,'BBox')),r=await doc.key(o,'Resources'),g=await doc.key(o,'Group'),res=r instanceof PdfDict?r:this.res;if(m)s.m=pdfMul(m,s.m);this.base=s.m;
   const raw=b?null:await doc.list(await doc.key(o,'BBox'));if(raw&&raw.length===4&&raw.every(Number.isFinite)&&(raw[0]===raw[2]||raw[1]===raw[3]))return;
   if(b){const p=this.makePath();p.rect(b[0],b[1],b[2]-b[0],b[3]-b[1]);this.clipTo(p,'nonzero',s.m,pdfBounds(s.m,b))}
   const go=async()=>this.run(await doc.form(o),res);if(!pdfIsName(await doc.key(g,'S'),'Transparency'))return go();const alone=await doc.key(g,'I')===true,c=this.c.canvas;await this.inkGroup(g,res);this.flush();
   if(await doc.key(g,'K')===true){const below=alone||!c?null:{cv:this.c.canvas,x:this.ox,y:this.oy};return this.layered(s.box,s.ca,()=>{this.knock={below};return go()},true)}
   if(s.ca===1&&s.bm==='source-over'&&!s.smask&&!this.knock){if(alone&&await this.blends(res))return this.group(s.box,go,1,'source-over');return go()}return this.layered(s.box,s.ca,go,false,!alone&&!this.knock&&await this.blends(res))})}
 // Annotazioni e campi dei moduli: si disegna l'aspetto scritto nel PDF, portato dentro il loro rettangolo.
 async notes(list,box,turn=0){const doc=this.doc,had=this.texts.length;for(const a of list){if(!(a instanceof PdfDict))continue;const kind=(await doc.key(a,'Subtype'))?.name,flags=Number(await doc.key(a,'F'))||0;if(kind==='Popup'||flags&34||a.has('OC')&&await this.unseen(await doc.key(a,'OC')))continue;
   let n=await doc.key(await doc.key(a,'AP'),'N');if(n instanceof PdfDict){const st=await doc.key(a,'AS');if(st instanceof PdfName&&!n.has(st.name))continue;n=st instanceof PdfName?await doc.get(n.get(st.name)):null}if(!(n instanceof PdfStream)){if(kind==='Link'&&!a.has('Border')&&!a.has('BS'))continue;let k=null;try{k=await this.look(a,kind)}catch(e){if(e===PDF_STOP||e.code==='interrotto')throw e}if(!k){this.warn('annotazioni',kind);continue}if(!k.text)continue;
    this.flush();this.extra=0;while(this.stack.length>this.floor)this.restore();this.start(this.view0,box);this.s.ca=this.s.CA=k.ca;if(k.mul)this.s.bm='multiply';this.off=0;this.marks=[];this.inText=false;this.clearPath();await this.run(new TextEncoder().encode(`q ${k.text} Q`),k.res);this.texts.length=had;continue}
   const r=await doc.box(a.get('Rect')),b=await doc.box(await doc.key(n,'BBox'));if(!r||!b)continue;const q=pdfBounds(pdfMatrix(await doc.list(await doc.key(n,'Matrix')))||[1,0,0,1,0,0],b),sx=(r[2]-r[0])/(q[2]-q[0]),sy=(r[3]-r[1])/(q[3]-q[1]);if(!Number.isFinite(sx*sy))continue;
   this.flush();this.extra=0;while(this.stack.length>this.floor)this.restore();let at=pdfMul([sx,0,0,sy,r[0]-q[0]*sx,r[1]-q[1]*sy],this.view0);
   // NoRotate: resta dritta anche se la pagina è girata, appesa all'angolo in alto a sinistra.
   if(flags&16&&turn){const c=[1,0,-1,0][turn/90],s=[0,1,0,-1][turn/90],x=r[0],y=r[3];at=pdfMul(pdfMul([sx,0,0,sy,r[0]-q[0]*sx,r[1]-q[1]*sy],[c,s,-s,c,x-c*x+s*y,y-s*x-c*y]),this.view0)}this.start(at,box);this.off=0;this.marks=[];this.inText=false;this.clearPath();try{await this.form(n)}catch(e){if(e===PDF_STOP||e.code==='interrotto')throw e;this.warn('operatore-non-riuscito','annotazione')}}this.texts.length=had}
 // Aspetto di un'annotazione che non lo porta con sé (ISO 32000-1, 12.5.6 e 12.7.3.3): comandi come quelli di una pagina.
 // null se non sappiamo disegnarla; text vuoto se non c'è niente da vedere.
 async look(a,kind){const doc=this.doc,key=k=>doc.key(a,k),nums=async v=>(await doc.list(v)).map(n=>Number.isFinite(n)?n:0),f=n=>+(Number.isFinite(n)?n:0).toFixed(3),col=(c,up)=>{const o={1:'g',3:'rg',4:'k'}[c.length];return o?c.map(f).join(' ')+' '+(up?o.toUpperCase():o)+' ':''};
  const q=await nums(a.get('Rect')),R=[Math.min(q[0],q[2]),Math.min(q[1],q[3]),Math.max(q[0],q[2]),Math.max(q[1],q[3])],bs=await key('BS'),bo=await doc.list(a.get('Border')),c=a.has('C')?await nums(a.get('C')):[0],ic=await nums(a.get('IC')),O=await key('CA'),ca=typeof O==='number'?pdfClamp(O,0,1):1;
  let w=await doc.key(bs,'W');if(typeof w!=='number')w=typeof bo[2]==='number'?bo[2]:1;w=Math.max(0,w);const dash=pdfIsName(await doc.key(bs,'S'),'D')?await nums(bs.get('D')??[3]):bs==null&&Array.isArray(bo[3])?await nums(bo[3]):[],res=new PdfDict();
  if(kind==='Widget'||kind==='FreeText')return this.field(a,R,kind,{f,col,w,c,ca});
  const pen=`${col(c,1)}${col(ic)}${f(w)} w ${dash.length?`[${dash.map(n=>f(Math.abs(n))).join(' ')}] 0 d `:''}`,paint=(line,fill)=>line&&fill?'B':line?'S':fill?'f':'n',line=c.length&&w>0,path=(p,shut)=>{let s='';for(let i=0;i+1<p.length;i+=2)s+=`${f(p[i])} ${f(p[i+1])} ${i?'l':'m'} `;return s+(shut?'h ':'')};
  const ring=(x,y,rx,ry)=>{const k=.5523,u=rx*k,v=ry*k;return [[x+rx,y,'m'],[x+rx,y+v,x+u,y+ry,x,y+ry,'c'],[x-u,y+ry,x-rx,y+v,x-rx,y,'c'],[x-rx,y-v,x-u,y-ry,x,y-ry,'c'],[x+u,y-ry,x+rx,y-v,x+rx,y,'c']].map(o=>o.map(n=>typeof n==='number'?f(n):n).join(' ')).join(' ')+' h '};
  if(kind==='Link'){const W=R[2]-R[0]-w,H=R[3]-R[1]-w;return {res,ca:1,text:!line||W<=0||H<=0?'':pen+(pdfIsName(await doc.key(bs,'S'),'U')?`${f(R[0])} ${f(R[1]+w/2)} m ${f(R[2])} ${f(R[1]+w/2)} l S`:`${f(R[0]+w/2)} ${f(R[1]+w/2)} ${f(W)} ${f(H)} re S`)}}
  if(kind==='Square'||kind==='Circle'){const d=await nums(a.get('RD')),x=R[0]+(d[0]||0)+w/2,y=R[1]+(d[1]||0)+w/2,W=R[2]-(d[2]||0)-w/2-x,H=R[3]-(d[3]||0)-w/2-y;return {res,ca,text:W<=0||H<=0?'':pen+(kind==='Square'?`${f(x)} ${f(y)} ${f(W)} ${f(H)} re `:ring(x+W/2,y+H/2,W/2,H/2))+paint(line,ic.length)}}
  if(kind==='Line'||kind==='PolyLine'||kind==='Polygon'){const p=await nums(a.get(kind==='Line'?'L':'Vertices')),n=p.length&~1,le=(await doc.list(a.get('LE'))).map(x=>x?.name);if(n<4)return {text:''};let s=pen+path(p.slice(0,2e4),kind==='Polygon')+(kind==='Polygon'?paint(line,ic.length):line?'S':'n')+' ';
   // Punte delle linee: una forma attorno all'estremo, girata lungo la linea.
   if(kind!=='Polygon'&&line)for(const [t,x,y,dx,dy] of [[le[0],p[0],p[1],p[0]-p[2],p[1]-p[3]],[le[1],p[n-2],p[n-1],p[n-2]-p[n-4],p[n-1]-p[n-3]]]){const l=Math.hypot(dx,dy)||1,e=dx/l*w,g=dy/l*w,m=v=>v.map((_,i)=>i&1?y+v[i-1]*g+v[i]*e:x+v[i]*e-v[i+1]*g),k={OpenArrow:[-9,5,0,0,-9,-5],ClosedArrow:[-9,5,0,0,-9,-5],ROpenArrow:[9,5,0,0,9,-5],RClosedArrow:[9,5,0,0,9,-5],Butt:[0,-3,0,3],Slash:[-1.7,-3,1.7,3],Square:[-3,-3,3,-3,3,3,-3,3],Diamond:[-3,0,0,-3,3,0,0,3]}[t],shut=/Closed|Square|Diamond/.test(t);if(t==='Circle')s+='[] 0 d '+ring(x,y,3*w,3*w)+paint(1,ic.length)+' ';else if(k)s+='[] 0 d '+path(m(k),shut)+paint(1,shut&&ic.length)+' '}return {res,ca,text:s}}
  if(kind==='Ink'){let s=pen+'1 J 1 j ';for(const l of (await doc.list(a.get('InkList'))).slice(0,5e3)){const p=await nums(l);s+=p.length===2?path([...p,...p]):path(p)}return {res,ca,text:line?s+'S':''}}
  if(/^(Highlight|Underline|StrikeOut|Squiggly)$/.test(kind)){let p=(await nums(a.get('QuadPoints'))).slice(0,8e4);if(p.length<8)p=[R[0],R[3],R[2],R[3],R[0],R[1],R[2],R[1]];const mul=kind==='Highlight';if(!c.length)return {text:''};let s=mul?col(a.has('C')?c:[1,1,0]):col(c,1);
   for(let i=0;i+7<p.length;i+=8){const [ax,ay,bx,by,cx,cy,dx,dy]=p.slice(i,i+8),h=Math.hypot(ax-cx,ay-cy),at=t=>[cx+(ax-cx)*t,cy+(ay-cy)*t,dx+(bx-dx)*t,dy+(by-dy)*t];if(mul){s+=path([ax,ay,bx,by,dx,dy,cx,cy],1)+'f ';continue}s+=f(Math.max(.5,h/16))+' w ';
    if(kind!=='Squiggly'){s+=path(at(kind==='Underline'?.08:.45))+'S ';continue}const l=at(.03),u=at(.12),n=Math.min(2e3,Math.max(2,Math.round(Math.hypot(dx-cx,dy-cy)/Math.max(1,h/8)))),z=[];for(let j=0;j<=n;j++){const e=j&1?u:l;z.push(e[0]+(e[2]-e[0])*j/n,e[1]+(e[3]-e[1])*j/n)}s+=path(z)+'S '}return {res,ca,mul,text:s}}
  return null}
 // Campi dei moduli e testo libero: sfondo, bordo e valore con il carattere scritto in DA.
 async field(a,R,kind,{f,col,w,c,ca}){const doc=this.doc,form=await doc.key(await doc.get(doc.trailer.get('Root')),'AcroForm'),up=async k=>{for(let d=a,i=0;d instanceof PdfDict&&i<32;i++,d=await doc.key(d,'Parent'))if(d.has(k))return doc.get(d.get(k));return null},nums=async v=>(await doc.list(v)).filter(Number.isFinite),free=kind==='FreeText',mk=await doc.key(a,'MK'),ft=free?'Tx':(await up('FT'))?.name,ff=Number(await up('Ff'))||0;
  let W=R[2]-R[0],H=R[3]-R[1],s='';if(!(W>0&&H>0))return {text:''};const turn=((Number(await doc.key(mk,'R'))||0)%360+360)%360,m={90:[0,1,-1,0,W,0],180:[-1,0,0,-1,W,H],270:[0,-1,1,0,0,H]}[turn]||[1,0,0,1,0,0];if(turn%180)[W,H]=[H,W];s=`1 0 0 1 ${f(R[0])} ${f(R[1])} cm ${m.map(f).join(' ')} cm `;
  const bg=free?a.has('C')?c:[]:await nums(await doc.key(mk,'BG')),bc=free?[]:await nums(await doc.key(mk,'BC'));if(bg.length)s+=`${col(bg)}0 0 ${f(W)} ${f(H)} re f `;if(bc.length&&w>0)s+=`${col(bc,1)}${f(w)} w ${f(w/2)} ${f(w/2)} ${f(W-w)} ${f(H-w)} re S `;else if(!free)w=bc.length?w:0;
  const str=v=>v instanceof PdfStr?pdfText(v):v instanceof PdfName?v.name:'',fonts=await doc.key(await doc.key(form,'DR'),'Font');let da=await up('DA')??await doc.key(form,'DA'),Q=Number(await up('Q')??await doc.key(form,'Q'))||0,rows=[],picked=new Set(),wrap=false,list=false,comb=0;da=da instanceof PdfStr?pdfLatin(da.bytes).slice(0,500):'';
  const tf=/\/([^\s\/\[\]()<>]+)\s+(-?[\d.]+)\s+Tf/.exec(da);let size=Math.abs(Number(tf?.[2]))||0,fd=tf&&await doc.key(fonts,tf[1]);da=da.replace(/\/\S+\s+-?[\d.]+\s+Tf/,'').replace(/[^\d.\sgrkGRK-]/g,'');
  if(ft==='Btn'){const cap=str(await doc.key(mk,'CA'));if(ff&65536)rows=[cap];else{const on=(await doc.key(a,'AS'))?.name;if(!on||on==='Off')return {text:s,ca:1,res:new PdfDict()};rows=[cap||'4'];fd=new PdfDict(new Map([['Type',new PdfName('Font')],['Subtype',new PdfName('Type1')],['BaseFont',new PdfName('ZapfDingbats')]]))}Q=1}
  else if(ft==='Tx'){let v=await (free?doc.key(a,'Contents'):up('V'));v=v instanceof PdfStream?pdfText({bytes:await doc.stream(v)}):str(v);v=v.slice(0,65536);wrap=free||!!(ff&4096);if(ff&8192)v='*'.repeat(v.length);rows=wrap?v.split(/\r\n|[\r\n]/):[v.replace(/[\r\n]+/g,' ')];if(ff&16777216&&!wrap)comb=Math.min(1e3,Number(await up('MaxLen'))||0)}
  else if(ft==='Ch'){const opt=[],I=await nums(await up('I')),V=(await up('V')),vs=(Array.isArray(V)?await doc.list(V):[V]).map(str);for(const o of (await doc.list(await up('Opt'))).slice(0,1e4)){const p=Array.isArray(o)?await doc.list(o):[o,o];opt.push([str(p[0]),str(p[1]??p[0])])}
   const hit=I.length&&I.every(i=>opt[i]&&vs.includes(opt[i][0])||!vs[0])?I:vs.map(v=>opt.findIndex(o=>o[0]===v||o[1]===v)).filter(i=>i>=0);if(ff&131072)rows=[hit.length?opt[hit[0]][1]:vs[0]];else{list=true;const top=Math.max(0,Number(await up('TI'))||0);rows=opt.slice(top,top+500).map(o=>o[1]);for(const i of hit)picked.add(i-top)}}
  else if(ft!=='Sig')return null;
  if(!rows.some(Boolean))return {text:s,ca:free?ca:1,res:new PdfDict()};
  const plain=()=>new PdfDict(new Map([['Type',new PdfName('Font')],['Subtype',new PdfName('Type1')],['BaseFont',new PdfName('Helvetica')],['Encoding',new PdfName('WinAnsiEncoding')]]));if(!(fd instanceof PdfDict)||pdfIsName(await doc.key(fd,'Subtype'),'Type0'))fd=plain();
  const codes=new Map();let font=await this.fontOf(fd);const dings=/dingbats/i.test(font.name);for(let i=255;i>=0;i--){const g=font.decode(new PdfStr(Uint8Array.of(i)))[0];if(g)codes.set(dings?String.fromCharCode(i):g.text,[i,g.width/1e3])}
  let put=t=>[...t].map(ch=>codes.get(ch)||codes.get(ch===' '?' ':ch.normalize('NFD')[0])||(this.warn('testo-non-leggibile',font.name),codes.get('?'))).filter(Boolean),wide=g=>g.reduce((n,x)=>n+x[1],0),pad=w+2,room=Math.max(1,W-2*pad);
  // Caratteri che il font del campo non ha: font di sistema, una riga per volta, così il browser unisce le lettere arabe e le mette in ordine.
  let whole=null;if(!dings&&rows.some(t=>[...t].some(ch=>ch>' '&&!codes.has(ch)&&!codes.has(ch.normalize('NFD')[0])))){const css={style:'normal',weight:'400',family:'Helvetica, Arial, sans-serif'},seen=new Map(),all=[],c=this.c;fd=new PdfDict();font={face:null,css,vertical:false,type3:null,name:'',decode:s=>{const o=[];for(let i=0;i+1<s.bytes.length;i+=2){const g=all[s.bytes[i]<<8|s.bytes[i+1]];if(g)o.push({code:0,width:g[1]*1e3,gid:0,text:g[2],space:false,name:''})}return o}};this.doc.fonts.set(fd,{r:font,said:[]});
   whole=t=>{let g=seen.get(t);if(!g){c.font='400 100px '+css.family;g=[all.length&65535,c.measureText(t).width/100,t];all[g[0]]=g;seen.set(t,g)}return g};put=t=>t?(comb?[...t]:[t]).map(whole):[]}
  const fold=z=>{const out=[];for(const r of rows){let line=[],n=0;for(const word of r.split(/(?<= )/)){const g=put(word),l=wide(g)*z;if(line.length&&n+l>room+(word.endsWith(' ')?z*.3:0)){out.push(line);line=[];n=0}line.push(...g);n+=l}out.push(line);if(out.length*z>H+z)break}return out};
  let L;if(!size){if(wrap){size=12;while(size>4&&fold(size).length*size*1.15>H-2*pad)size--}else if(list)size=12;else{L=rows.map(put);size=pdfClamp(Math.min((H-2*w)*.75,comb?99:room/Math.max(.01,wide(L[0]))),2,ft==='Btn'?99:24)}}L=wrap?fold(size):rows.slice(0,Math.ceil(H/size)+1).map(put);if(whole&&!comb)L=L.map(g=>g.length>1?[whole(g.map(x=>x[2]).join('').trimEnd())]:g);
  const lead=size*1.15,hex=g=>g.map(x=>x[0].toString(16).padStart(whole?4:2,'0')).join('');s+=`${f(w)} ${f(w)} ${f(W-2*w)} ${f(H-2*w)} re W n `;
  if(list)for(const i of picked)if(i>=0&&i<L.length)s+=`.6 .757 .855 rg ${f(w)} ${f(H-w-(i+1)*lead)} ${f(W-2*w)} ${f(lead)} re f `;s+=`BT 0 g ${da} /F ${f(size)} Tf `;
  const y0=wrap||list?H-w-size*(list?.95:1.05):(H-size*.72)/2+(dings?0:size*.01);L.forEach((g,i)=>{const y=y0-i*lead;if(comb){g.slice(0,comb).forEach((x,j)=>s+=`1 0 0 1 ${f((j+.5)*W/comb-x[1]*size/2)} ${f(y)} Tm <${hex([x])}> Tj `);return}s+=`1 0 0 1 ${f(Q===1?(W-wide(g)*size)/2:Q===2?W-pad-wide(g)*size:pad)} ${f(y)} Tm <${hex(g)}> Tj `});
  return {text:s+'ET',ca:free?ca:1,res:new PdfDict(new Map([['Font',new PdfDict(new Map([['F',fd]]))]]))}}
 // Un gruppo isolato costa un foglio: serve solo se dentro qualcosa si fonde con ciò che c'è sotto.
 // safe sono le fusioni che danno lo stesso risultato sul bianco e sul vuoto. Si guarda anche nei form richiamati.
 async blends(res,safe=/^(Normal|Compatible)$/,seen=new Set()){if(!(res instanceof PdfDict)||seen.has(res)||seen.size>200)return false;seen.add(res);const doc=this.doc,memo=doc.mixed??=new WeakMap();let e=memo.get(res);
  if(!e){e={modes:new Set(),kids:[]};const d=await doc.key(res,'ExtGState'),x=await doc.key(res,'XObject');if(d instanceof PdfDict)for(const k of d.map.keys()){const b=await doc.key(await doc.key(d,k),'BM');if(b)e.modes.add(b.name)}
   if(x instanceof PdfDict)for(const k of x.map.keys()){const o=await doc.key(x,k);if(pdfIsName(await doc.key(o,'Subtype'),'Form'))e.kids.push(await doc.key(o,'Resources'))}memo.set(res,e)}
  for(const m of e.modes)if(!safe.test(m))return true;for(const k of e.kids)if(await this.blends(k,safe,seen))return true;return false}
 // Le fusioni si calcolano sempre in RGB: se il gruppo chiede la quadricromia, quelle che darebbero un altro colore si dicono.
 async inkGroup(g,res){if(!(g instanceof PdfDict)||!g.has('CS')||!await this.blends(res,/^(Normal|Compatible|Multiply|Darken)$/))return;if((await pdfColorSpace(this.doc,g.get('CS'),res))?.n===4)this.warn('fusione-approssimata')}
 async extState(name){const doc=this.doc,d=await this.resource('ExtGState',name);if(!(d instanceof PdfDict))return;this.flush();const s=this.s,num=async(k,to)=>{const v=await doc.key(d,k);if(typeof v==='number')s[to]=v};
  await num('LW','lw');await num('LC','cap');await num('LJ','join');await num('ML','miter');await num('ca','ca');await num('CA','CA');s.ca=pdfClamp(s.ca,0,1);s.CA=pdfClamp(s.CA,0,1);if(d.has('D'))PDF_OPS.d[1](this,await doc.list(d.get('D')));
  const f=await doc.list(d.get('Font'));if(f[0] instanceof PdfDict){s.font=await this.fontOf(f[0]);s.size=Number(f[1])||0}if(await doc.key(d,'OP')===true||await doc.key(d,'op')===true)this.warn('sovrastampa');if(this.knock&&await doc.key(d,'AIS')===true)this.warn('fusione-approssimata');if(d.has('TK'))s.tk=await doc.get(d.get('TK'));if(d.has('TR2')||d.has('TR')){const v=await doc.get(d.get('TR2')??d.get('TR')),l=Array.isArray(v)?await doc.list(v):[v,v,v];s.xf=null;if(!l.some(x=>x instanceof PdfName||x==null)&&l.length>2){const f=[];for(const x of l.slice(0,3)){const g=await pdfFunction(doc,x);f.push(Uint8ClampedArray.from({length:256},(_,i)=>g([i/255])[0]*255))}s.xf=f}for(const k of ['fill','stroke'])if(s[k].raw)s[k]={...s[k],...this.ink(s[k].raw)}}
  if(d.has('BM')){const v=await doc.get(d.get('BM')),n=(Array.isArray(v)?await doc.list(v):[v]).map(x=>PDF_BLEND[x?.name]).find(Boolean);if(!n)this.warn('fusione-sconosciuta');s.bm=n||'source-over'}
  if(d.has('SMask')){const v=await doc.get(d.get('SMask'));s.smask=this.meet(v instanceof PdfDict?await this.softMask(v):null,s.tmask)}}
 // Una maschera diventa un foglio con la sola opacità, preso dalla luminosità o dall'alfa di un form.
 async softMask(d){const doc=this.doc,g=await doc.key(d,'G'),b=this.whole(this.s.box);if(!(g instanceof PdfStream)||!b)return null;const old=this.lastMask,key=[...this.s.m,b.x,b.y,b.w,b.h].join();if(old&&old.d===d&&old.key===key)return old.mask;const lum=!pdfIsName(await doc.key(d,'S'),'Alpha'),cv=this.makeCanvas(b.w,b.h),c=cv.getContext('2d',{willReadFrequently:true}),tr=d.has('TR')?await pdfFunction(doc,d.get('TR')):null;
  if(lum){const bc=(await doc.list(d.get('BC'))).map(Number),gr=await doc.key(g,'Group'),cs=gr instanceof PdfDict&&gr.has('CS')?await pdfColorSpace(doc,gr.get('CS'),await doc.key(g,'Resources')):pdfByCount(bc.length);c.fillStyle=pdfCss(cs&&bc.length>=cs.n&&bc.length?cs.rgb(bc):[0,0,0]);c.fillRect(0,0,b.w,b.h)}
  await this.child(c,b.x,b.y,this.s.m,[b.x,b.y,b.x+b.w,b.y+b.h],p=>{
   // Fogli tenuti in memoria e non sulla scheda grafica: rileggerli costa molto meno.
   p.makeCanvas=(w,h)=>{const c=this.makeCanvas(w,h);c.getContext('2d',{willReadFrequently:true});return c};return p.form(g)});await this.pause();const im=c.getImageData(0,0,b.w,b.h),q=im.data,t=tr?Uint8ClampedArray.from({length:256},(_,i)=>tr([i/255])[0]*255):null;
  for(let i=0;i<q.length;i+=4){const v=lum?q[i]*.3+q[i+1]*.59+q[i+2]*.11+.5|0:q[i+3];q[i+3]=t?t[v]:v}await this.pause();c.putImageData(im,0,0);const mask={cv,x:b.x,y:b.y};this.lastMask={d,key,mask};return mask}

 // Livelli (contenuti facoltativi): quelli spenti all'apertura non si disegnano.
 async mark(o){const d=o instanceof PdfName?await this.doc.key(await this.doc.key(this.res,'Properties'),o.name):o,off=d instanceof PdfDict&&await this.unseen(d);this.marks.push(off);if(off)this.off++}
 unmark(){if(this.marks.pop())this.off--}
 async unseen(d){const doc=this.doc;if(!(d instanceof PdfDict))return false;if(!doc.layers)doc.layers=(async()=>{const o=await doc.key(await doc.get(doc.trailer.get('Root')),'OCProperties'),c=await doc.key(o,'D'),all=await doc.list(await doc.key(o,'OCGs')),off=new Set(pdfIsName(await doc.key(c,'BaseState'),'OFF')?all:[]);for(const x of await doc.list(await doc.key(c,'ON')))off.delete(x);for(const x of await doc.list(await doc.key(c,'OFF')))off.add(x);const names=async(o,d)=>{const v=await doc.key(o,'Intent'),l=(Array.isArray(v)?await doc.list(v):[v]).map(x=>x?.name).filter(Boolean);return l.length?l:d},want=await names(c,['View']);if(!want.includes('All'))for(const x of [...off])if(!(await names(x,['View'])).some(n=>want.includes(n)))off.delete(x);
  for(const a of await doc.list(await doc.key(c,'AS')))if(pdfIsName(await doc.key(a,'Event'),'View'))for(const x of await doc.list(await doc.key(a,'OCGs'))){const v=(await doc.key(await doc.key(await doc.key(x,'Usage'),'View'),'ViewState'))?.name;if(v==='OFF')off.add(x);else if(v==='ON')off.delete(x)}return off})();
  const off=await doc.layers;if(!pdfIsName(d.get('Type'),'OCMD'))return off.has(d);
  // VE: un'espressione con And, Or e Not sui livelli.
  if(d.has('VE')){let n=0;const on=async(x,deep)=>{x=await doc.get(x);if(x instanceof PdfDict)return !off.has(x);if(!Array.isArray(x)||deep>20||++n>1000)return true;const op=(await doc.get(x[0]))?.name,l=[];for(const y of x.slice(1))l.push(await on(y,deep+1));return op==='Not'?!l[0]:op==='Or'?l.some(Boolean):l.every(Boolean)};return !await on(d.get('VE'),0)}
  const g=await doc.get(d.get('OCGs')),l=(Array.isArray(g)?await doc.list(g):[g]).filter(x=>x instanceof PdfDict),p=(await doc.key(d,'P'))?.name;if(!l.length)return false;const n=l.filter(x=>off.has(x)).length;return p==='AllOn'?n>0:p==='AnyOff'?n===0:p==='AllOff'?n<l.length:n===l.length}
 // Immagini: occupano il quadrato da 0 a 1 della matrice corrente. Quelle non mostrabili lasciano un riquadro grigio.
 async image(o){const s=this.s,doc=this.doc;if(this.off)return;const mask=await doc.key(o,'ImageMask','IM')===true;if(mask?s.fill.none:this.mono)return;if(s.smask!==s.tmask&&!mask&&(await doc.key(o,'SMask') instanceof PdfStream||Number(await doc.key(o,'SMaskInData'))>0)){this.flush();const had=s.smask;s.smask=s.tmask;try{return await this.image(o)}finally{this.flush();s.smask=had}}if(mask&&s.fill.pattern){const p=await this.picture(o,mask);return p?this.shaped('fill',pdfBounds(s.m,[0,0,1,1]),s.ca,()=>this.stick(p,true)):undefined}
  const im=await this.picture(o,mask);if(!im){this.brush(s.m,s.ca,pdfBounds(s.m,[0,0,1,1]));const c=this.c;c.fillStyle='rgb(230,230,230)';c.fillRect(0,0,1,1);return}this.stick(im,await doc.key(o,'Interpolate','I')===true)}
 stick(im,smooth){const s=this.s,m=pdfSnap(s.m,this.edge),up=Math.min(Math.hypot(m[0],m[1])/im.w,Math.hypot(m[2],m[3])/im.h);this.brush(pdfMul([1/im.w,0,0,-1/im.h,0,1],m),s.ca,pdfBounds(m,[0,0,1,1]));const c=this.c;c.imageSmoothingEnabled=up<2||smooth;c.imageSmoothingQuality='high';c.drawImage(im.bitmap,0,0)}
 // Le immagini ripetute nella pagina (loghi, sfondi) si preparano una volta sola, finché stanno in memoria.
 async picture(o,mask){const all=this.pictures=this.pictures||new Map(),m=this.s.m,xf=this.s.xf,want=[Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3])],css=mask?this.s.fill.css:'';let e=all.get(o);if(e&&e.css===css&&e.xf===xf&&(e.im?.full!==false||e.want[0]>=want[0]*.99&&e.want[1]>=want[1]*.99))return e.im;const im=await pdfImage(this.doc,o,this.res,{makeCanvas:this.makeCanvas,ink:mask?css.match(/\d+/g).map(Number):undefined,want,pause:()=>this.pause()});if(im&&xf&&!mask){const q=im.rgba||pdfPixels(im.bitmap,this.makeCanvas);for(let i=0;i<q.length;i+=4)for(let k=0;k<3;k++)q[i+k]=xf[k][q[i+k]];im.rgba=q;im.bitmap=null}if(im)im.bitmap=pdfSurface(im,this.makeCanvas),im.rgba=null;
  all.delete(o);all.set(o,{css,xf,want,im});let sum=0;for(const x of all.values())sum+=x.im?x.im.w*x.im.h:0;for(const [k,x] of all){if(sum<=32e6||k===o)break;sum-=x.im?x.im.w*x.im.h:0;all.delete(k)}return im}
 // Immagine scritta nei contenuti: BI voci ID dati EI. Senza filtri la lunghezza si calcola; altrimenti EI vale solo se dopo ci sono comandi credibili.
 // Lo stesso contenuto (i glifi Type 3, i form) torna molte volte: l'immagine già letta si ritrova dalla sua posizione.
 async inline(){const lx=this.lx,b=lx.b,m=new Map(),from=lx.pos,memo=this.doc.inlines??=new WeakMap();let all=memo.get(b);const had=all?.get(from);if(had){lx.pos=had.next;return this.image(had.st)}for(;;){const k=lx.next();if(k===PDF_EOF)return;if(k instanceof PdfOp){if(k.op==='ID')break;continue}if(!(k instanceof PdfName))continue;const v=lx.next();if(v instanceof PdfOp){if(v.op==='ID')break;continue}m.set(k.name,v)}
  let s=lx.pos;if(b[s]===13&&b[s+1]===10)s+=2;else if(PDF_CH[b[s]]===1)s++;const d=new PdfDict(m),get=(...k)=>this.doc.key(d,...k),ei=p=>b[p]===69&&b[p+1]===73&&(p+2>=b.length||PDF_CH[b[p+2]]&3);let end=-1,next=-1;
  if(!m.has('Filter')&&!m.has('F')){const mask=await get('ImageMask','IM')===true,cs=mask?PDF_GRAY:await pdfColorSpace(this.doc,m.get('ColorSpace')??m.get('CS')??null,this.res),n=(cs?.n||1)*(mask?1:await get('BitsPerComponent','BPC')||8),size=Math.ceil((await get('Width','W')||0)*n/8)*(await get('Height','H')||0);let p=s+size;while(PDF_CH[b[p]]===1)p++;if(ei(p)){end=s+size;next=p+2}}
  if(end<0)for(let p=b.indexOf(69,s);p>=0;p=b.indexOf(69,p+1))if(ei(p)&&this.credible(b,p+2)){end=p>s&&PDF_CH[b[p-1]]===1?p-1:p;next=p+2;break}
  if(end<0){this.warn('immagine-incompleta');end=next=b.length}lx.pos=next;const st=new PdfStream(d,b.subarray(s,end));if(!all)memo.set(b,all=new Map());if(all.size<1e4)all.set(from,{st,next});return this.image(st)}
 credible(b,p){const lx=new PdfLexer(b.subarray(p,p+1000));try{for(let i=0;i<12;i++){const o=lx.next();if(o===PDF_EOF)return true;if(o instanceof PdfOp)return !!(PDF_OPS[o.op]||pdfSplitOps(o.op))}}catch(e){}return false}
}
// Le immagini dritte si appoggiano ai punti interi dello schermo: così le strisce di una scansione non lasciano fessure.
function pdfSnap(m,edge){const flat=Math.abs(m[1])<1e-6&&Math.abs(m[2])<1e-6,side=Math.abs(m[0])<1e-6&&Math.abs(m[3])<1e-6;if(!flat&&!side)return m;const b=pdfBounds(m,[0,0,1,1]),x0=Math.round(b[0]),y0=Math.round(b[1]);let x1=Math.max(x0+1,Math.round(b[2])),y1=Math.max(y0+1,Math.round(b[3]));
 // Una pagina di misura non intera ha l'ultima riga coperta solo in parte: un'immagine che arriva al bordo la riempie.
 if(edge){if(b[2]>x1&&x1===edge[0]-1)x1++;if(b[3]>y1&&y1===edge[1]-1)y1++}const ax=(v)=>v>0?[x1-x0,x0]:[x0-x1,x1],ay=v=>v>0?[y1-y0,y0]:[y0-y1,y1];
 if(flat){const [a,e]=ax(m[0]),[d,f]=ay(m[3]);return [a,0,0,d,e,f]}const [c,e]=ax(m[2]),[b1,f]=ay(m[1]);return [0,b1,c,0,e,f]}
// Aggiunge i comandi di un glifo a un tracciato, trasformati se c'è una matrice; b raccoglie gli estremi.
function pdfTrace(p,cmd,m,b){for(const c of cmd){const a=[];for(let i=1;i<c.length;i+=2){const [x,y]=m?pdfPoint(m,c[i],c[i+1]):[c[i],c[i+1]];a.push(x,y);if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
 if(c[0]==='M')p.moveTo(a[0],a[1]);else if(c[0]==='L')p.lineTo(a[0],a[1]);else if(c[0]==='C')p.bezierCurveTo(a[0],a[1],a[2],a[3],a[4],a[5]);else p.closePath()}}
const PDF_BLEND={__proto__:null,Normal:'source-over',Compatible:'source-over',Multiply:'multiply',Screen:'screen',Overlay:'overlay',Darken:'darken',Lighten:'lighten',ColorDodge:'color-dodge',ColorBurn:'color-burn',HardLight:'hard-light',SoftLight:'soft-light',Difference:'difference',Exclusion:'exclusion',Hue:'hue',Saturation:'saturation',Color:'color',Luminosity:'luminosity'};
// Una superficie: dodici punti sul bordo, quattro interni (dati o ricavati dal bordo) e quattro colori agli angoli. Si divide in quadretti.
function pdfPatch(P,C,add){const g=[[0,1,2,3],[11,12,13,4],[10,15,14,5],[9,8,7,6]],at=(i,j)=>P[g[i][j]];
 if(P.length<16){const mix=(...l)=>[0,1].map(k=>l.reduce((s,[f,i,j])=>s+f*at(i,j)[k],0)/9);P=P.concat([mix([-4,0,0],[6,0,1],[6,1,0],[-2,0,3],[-2,3,0],[3,3,1],[3,1,3],[-1,3,3]),mix([-4,0,3],[6,0,2],[6,1,3],[-2,0,0],[-2,3,3],[3,3,2],[3,1,0],[-1,3,0]),mix([-4,3,3],[6,3,2],[6,2,3],[-2,3,0],[-2,0,3],[3,0,2],[3,2,0],[-1,0,0]),mix([-4,3,0],[6,3,1],[6,2,0],[-2,3,3],[-2,0,0],[3,0,1],[3,2,3],[-1,0,3])])}
 const X=P.map(p=>p[0]),Y=P.map(p=>p[1]),n=pdfClamp(Math.ceil(Math.max(Math.max(...X)-Math.min(...X),Math.max(...Y)-Math.min(...Y))/8)||4,4,24),B=t=>{const u=1-t;return [u*u*u,3*t*u*u,3*t*t*u,t*t*t]};let up=null;
 for(let a=0;a<=n;a++){const u=a/n,bu=B(u),row=[];for(let b=0;b<=n;b++){const v=b/n,bv=B(v);let x=0,y=0;for(let i=0;i<4;i++)for(let j=0;j<4;j++){const w=bu[i]*bv[j],q=at(i,j);x+=w*q[0];y+=w*q[1]}row.push({p:[x,y],c:C[0].map((_,k)=>(1-u)*((1-v)*C[0][k]+v*C[1][k])+u*((1-v)*C[3][k]+v*C[2][k]))})}
  if(up)for(let b=1;b<=n;b++){add(up[b-1],up[b],row[b-1]);add(up[b],row[b-1],row[b])}up=row}}
// Riempie un triangolo con i colori dei vertici. I bordi contano per intero: fra due triangoli vicini non restano fessure.
// Restituisce quanti punti ha guardato. Per ogni riga si calcola subito il tratto coperto, poi i colori avanzano per somme.
function pdfTriangle(px,w,h,{v:[a,b,c],ramp}){const [ax,ay]=a.p,[bx,by]=b.p,[cx,cy]=c.p,d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(!d||!Number.isFinite(d))return 0;const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));if(x1<x0||y1<y0)return 0;
 const A=a.c,B=b.c,C=c.c,dp=(by-cy)/d,dq=(cy-ay)/d,dr=-dp-dq,e=-1e-6;
 for(let y=y0;y<=y1;y++){const Y=y+.5-cy,X=x0+.5-cx,p=dp*X+(cx-bx)*Y/d,q=dq*X+(ax-cx)*Y/d,s=1-p-q;let lo=0,hi=x1-x0;
  for(let k=0;k<3;k++){const v=k?k===1?q:s:p,g=k?k===1?dq:dr:dp;if(g>0){const z=Math.ceil((e-v)/g);if(z>lo)lo=z}else if(g<0){const z=Math.floor((e-v)/g);if(z<hi)hi=z}else if(v<e)hi=-1}if(hi<lo)continue;
  const P=p+dp*lo,Q=q+dq*lo,S=1-P-Q;let i=(y*w+x0+lo)*4;
  if(ramp){let v=(P*A[0]+Q*B[0]+S*C[0]-ramp.a)*ramp.k;const g=(dp*A[0]+dq*B[0]+dr*C[0])*ramp.k;for(let x=lo;x<=hi;x++,i+=4,v+=g){const o=ramp.c[v>0?v<255?Math.round(v):255:0];px[i]=o[0];px[i+1]=o[1];px[i+2]=o[2];px[i+3]=255}}
  else{let u=P*A[0]+Q*B[0]+S*C[0],v=P*A[1]+Q*B[1]+S*C[1],z=P*A[2]+Q*B[2]+S*C[2];const gu=dp*A[0]+dq*B[0]+dr*C[0],gv=dp*A[1]+dq*B[1]+dr*C[1],gz=dp*A[2]+dq*B[2]+dr*C[2];for(let x=lo;x<=hi;x++,i+=4){px[i]=u;px[i+1]=v;px[i+2]=z;px[i+3]=255;u+=gu;v+=gv;z+=gz}}}
 return (x1-x0+1)*(y1-y0+1)}
// Comandi: numero di argomenti, funzione, e 1 se non sono tutti numeri (2: se ne accettano quanti ce ne sono).
const PDF_OPS={__proto__:null,q:[0,p=>p.save()],Q:[0,p=>p.restore()],cm:[6,(p,a)=>{const m=pdfMul(a,p.s.m);if(m.every(Number.isFinite))p.s.m=m}],
 w:[1,(p,a)=>{p.s.lw=a[0]}],J:[1,(p,a)=>{p.s.cap=a[0]}],j:[1,(p,a)=>{p.s.join=a[0]}],M:[1,(p,a)=>{p.s.miter=a[0]}],i:[1,()=>{}],ri:[1,()=>{},1],gs:[1,(p,a)=>p.extState(a[0]?.name),1],
 d:[2,(p,a)=>{const l=(Array.isArray(a[0])?a[0]:[]).filter(x=>Number.isFinite(x)&&x>=0);p.s.dash=l.some(x=>x>0)?l:[];p.s.phase=Number.isFinite(a[1])?a[1]:0},1],
 m:[2,(p,a)=>p.move(a[0],a[1])],l:[2,(p,a)=>p.line(a[0],a[1])],c:[6,(p,a)=>p.curve(...a)],v:[4,(p,a)=>p.curve(p.cx,p.cy,...a)],y:[4,(p,a)=>p.curve(a[0],a[1],a[2],a[3],a[2],a[3])],re:[4,(p,a)=>p.rect(...a)],h:[0,p=>p.close()],
 S:[0,p=>p.paint('',1)],s:[0,p=>{p.close();return p.paint('',1)}],f:[0,p=>p.paint('nonzero')],F:[0,p=>p.paint('nonzero')],'f*':[0,p=>p.paint('evenodd')],B:[0,p=>p.paint('nonzero',1)],'B*':[0,p=>p.paint('evenodd',1)],b:[0,p=>{p.close();return p.paint('nonzero',1)}],'b*':[0,p=>{p.close();return p.paint('evenodd',1)}],n:[0,p=>p.paint('')],
 W:[0,p=>{p.clipRule='nonzero'}],'W*':[0,p=>{p.clipRule='evenodd'}],
 g:[1,(p,a)=>p.device('fill',PDF_GRAY,a)],G:[1,(p,a)=>p.device('stroke',PDF_GRAY,a)],rg:[3,(p,a)=>p.device('fill',PDF_RGB,a)],RG:[3,(p,a)=>p.device('stroke',PDF_RGB,a)],k:[4,(p,a)=>p.device('fill',PDF_CMYK,a)],K:[4,(p,a)=>p.device('stroke',PDF_CMYK,a)],
 cs:[1,(p,a)=>p.space('fill',a[0]),1],CS:[1,(p,a)=>p.space('stroke',a[0]),1],sc:[1,(p,a)=>p.color('fill',a),2],scn:[1,(p,a)=>p.color('fill',a),2],SC:[1,(p,a)=>p.color('stroke',a),2],SCN:[1,(p,a)=>p.color('stroke',a),2],
 BT:[0,p=>{p.tm=p.lm=[1,0,0,1,0,0];p.inText=true}],ET:[0,p=>{p.inText=false;return p.endText()}],Tc:[1,(p,a)=>{p.s.tc=a[0]}],Tw:[1,(p,a)=>{p.s.tw=a[0]}],Tz:[1,(p,a)=>{p.s.tz=a[0]/100}],TL:[1,(p,a)=>{p.s.tl=a[0]}],Ts:[1,(p,a)=>{p.s.ts=a[0]}],Tr:[1,(p,a)=>{p.s.tr=a[0]>=0&&a[0]<8?a[0]|0:0}],
 Tf:[2,(p,a)=>p.setFont(a[0]?.name,Number(a[1])||0),1],Td:[2,(p,a)=>p.textMove(a[0],a[1])],TD:[2,(p,a)=>{p.s.tl=-a[1];p.textMove(a[0],a[1])}],Tm:[6,(p,a)=>{p.tm=p.lm=a.slice()}],'T*':[0,p=>p.textMove(0,-p.s.tl)],
 Tj:[1,(p,a)=>p.show(a),1],TJ:[1,(p,a)=>p.show(Array.isArray(a[0])?a[0]:a),1],"'":[1,(p,a)=>{p.textMove(0,-p.s.tl);return p.show(a)},1],'"':[3,(p,a)=>{p.s.tw=Number(a[0])||0;p.s.tc=Number(a[1])||0;p.textMove(0,-p.s.tl);return p.show([a[2]])},1],
 d0:[2,()=>{}],d1:[6,p=>{if(p.inGlyph){p.mono=true;p.s.stroke=p.s.fill}}],Do:[1,(p,a)=>p.object(a[0]?.name),1],BI:[0,p=>p.inline()],EI:[0,()=>{}],
 BX:[0,p=>{p.compat++}],EX:[0,p=>{p.compat=Math.max(0,p.compat-1)}],sh:[1,async(p,a)=>{if(p.off)return;const o=await p.resource('Shading',a[0]?.name);if(o)await p.shade(o,p.s.m,p.s.box,false)},1],BMC:[1,p=>{p.marks.push(false)},1],BDC:[2,(p,a)=>pdfIsName(a[0],'OC')?p.mark(a[1]):void p.marks.push(false),1],EMC:[0,p=>p.unmark()],MP:[1,()=>{},1],DP:[2,()=>{},1]};
// Operatori scritti attaccati («refQ»): si dividono solo se tutta la parola è fatta di operatori noti.
function pdfSplitOps(w){if(w.length>12)return null;for(let n=Math.min(3,w.length-1);n>0;n--){const a=w.slice(0,n);if(!Object.hasOwn(PDF_OPS,a))continue;const r=w.slice(n);if(Object.hasOwn(PDF_OPS,r))return [a,r];const b=pdfSplitOps(r);if(b)return [a,...b]}return null}

// Disegna una pagina su un canvas grande come pdfViewport(page,scale). Le pagine di un documento si disegnano una alla volta.
// Restituisce gli avvisi della pagina e i testi nell'ordine di disegno, con matrice e larghezza in punti della pagina.
async function pdfRender(doc,page,ctx,{scale=1,signal=null,makePath=()=>new Path2D(),makeCanvas=pdfCanvas,yieldMs=12,annots=true}={}){const turn=doc.drawing;let free;doc.drawing=new Promise(r=>free=r);await turn;doc.used=0;
 const n=doc.pages.indexOf(page),view=pdfViewport(page,scale),w=Math.ceil(view.w),h=Math.ceil(view.h),p=new PdfPainter(doc,ctx,{signal,makePath,makeCanvas,yieldMs});doc.page=n;await pdfOutput(doc);ctx.save();
 try{await p.pause();if(view.scale<scale*.999)doc.warn('pagina-ridotta');p.back=pdfInverse(view.matrix);p.view0=view.matrix;p.edge=[w,h];p.start(view.matrix,[0,0,w,h]);ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.fillStyle='rgb(255,255,255)';ctx.fillRect(0,0,w,h);
  // I contenuti sono uno o più flussi: insieme fanno un testo solo, e un comando può cominciare in uno e finire nell'altro.
  const c=await doc.get(page.dict.get('Contents')),sink=new PdfSink(Math.min(doc.limits.stream,64e6));for(const x of Array.isArray(c)?c:[c]){const st=await doc.get(x);if(st instanceof PdfStream)sink.add(await doc.stream(st));else if(x!=null)doc.warn('contenuto-mancante');sink.put(10)}if(sink.full)doc.warn('flusso-troppo-grande');
  // La pagina è un gruppo isolato: le fusioni non devono vedere il foglio bianco.
  const pg=await doc.key(page.dict,'Group'),K=await doc.key(pg,'K')===true;await p.inkGroup(pg,page.resources);
  const go=async()=>{try{if(K)p.knock={below:null};await p.run(sink.bytes(),page.resources)}catch(e){if(e!==PDF_STOP)throw e}if(K){p.extra=0;while(p.stack.length>p.floor)p.restore();p.flush();p.knock=null}if(annots)await p.notes(await doc.list(page.dict.get('Annots')),[0,0,w,h],page.rotate)};await (K||await p.blends(page.resources,/^(Normal|Compatible|Multiply|Darken)$/)?p.group(p.s.box,go,1,'source-over'):go())}
 catch(e){if(e!==PDF_STOP)throw e}
 finally{p.extra=0;p.floor=0;p.flush();while(p.stack.length)p.restore();ctx.restore();doc.page=null;free()}
 return {warnings:doc.warnings.filter(x=>x.page===n),texts:p.texts}}
