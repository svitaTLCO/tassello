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
function pdfViewport(page,scale=1){const [x0,y0,x1,y1]=page.box,w=x1-x0,h=y1-y0,max=page.limit||PDF_LIMITS.canvas;let s=Math.min(scale,Math.sqrt(max/(w*h)),16384/w,16384/h);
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
  return x=>{const v=cut(x)[0];let k=0;while(k<fs.length-1&&v>=bo[k])k++;const a=k?bo[k-1]:dom[0],b=k<bo.length?bo[k]:dom[1],p=en[2*k]??0,q=en[2*k+1]??1;return end(fs[k]([b>a?p+(v-a)*(q-p)/(b-a):p]))}}
 if(type===0&&o instanceof PdfStream&&ran.length&&dom.length<=16)return pdfSampled(await doc.stream(o),await nums('Size'),await doc.key(o,'BitsPerSample')||8,dom,ran,await nums('Encode'),await nums('Decode'),cut);
 if(type===4&&o instanceof PdfStream){const code=pdfPostParse(new PdfLexer(await doc.stream(o)));if(code)return x=>{const st=cut(x);try{pdfPostRun(code,st)}catch(e){return end([])}return end(st.slice(-(ran.length>>1)).map(Number))}}
 doc.warn('funzione-sconosciuta',String(type));const n=Math.max(1,ran.length>>1);return ()=>Array(n).fill(0)}
// Tipo 0: una tabella di campioni a più dimensioni, con interpolazione lineare fra i vicini.
function pdfSampled(b,size,bits,dom,ran,en,de,cut){const m=dom.length>>1,n=ran.length>>1,max=2**bits-1,step=[];let total=n;for(let i=0;i<m;i++){size[i]=Math.max(1,size[i]||1);step.push(total);total*=size[i]}
 const read=k=>{let at=k*bits,v=0;if(bits>=8){for(let i=0,p=at>>3;i<bits>>3;i++)v=v*256+(b[p+i]||0);return v}return (b[at>>3]||0)>>(8-bits-(at&7))&max};
 return x=>{const v=cut(x),lo=[],fr=[];for(let i=0;i<m;i++){const a=dom[2*i],z=dom[2*i+1],p=en[2*i]??0,q=en[2*i+1]??size[i]-1,e=pdfClamp(z>a?p+((v[i]??a)-a)*(q-p)/(z-a):p,0,size[i]-1);lo.push(Math.min(Math.floor(e),Math.max(0,size[i]-2)));fr.push(e-lo[i])}
  return Array.from({length:n},(_,j)=>{let s=0;for(let c=0;c<1<<m;c++){let w=1,k=j;for(let i=0;i<m&&w;i++){const up=c>>i&1;w*=up?fr[i]:1-fr[i];k+=(lo[i]+up)*step[i]}if(w)s+=w*read(k)}
   const r0=ran[2*j],r1=ran[2*j+1],d0=de[2*j]??r0,d1=de[2*j+1]??r1;return pdfClamp(d0+s/max*(d1-d0),r0,r1)})}}
// Tipo 4: il piccolo linguaggio a pila dei PDF. Non ha cicli, quindi finisce sempre.
function pdfPostParse(lx){let n=0;const body=()=>{const a=[];for(;;){const o=lx.next();if(++n>2e4)throw Error('funzione');if(o===PDF_EOF||o instanceof PdfOp&&o.op==='}')return a;a.push(o instanceof PdfOp?o.op==='{'?body():o.op:o)}};return pdfTry(()=>{const o=lx.next();return o instanceof PdfOp&&o.op==='{'?body():null})}
const PDF_POST=(()=>{const R=180/Math.PI,two=f=>s=>{const b=s.pop(),a=s.pop();s.push(f(a,b))},one=f=>s=>s.push(f(s.pop())),bool=(f,g)=>two((a,b)=>typeof a==='boolean'?f(a,b):g(a,b));
 return {__proto__:null,add:two((a,b)=>a+b),sub:two((a,b)=>a-b),mul:two((a,b)=>a*b),div:two((a,b)=>b?a/b:0),idiv:two((a,b)=>b?Math.trunc(a/b):0),mod:two((a,b)=>b?a%b:0),exp:two((a,b)=>a**b),atan:two((a,b)=>(Math.atan2(a,b)*R+360)%360),
  neg:one(a=>-a),abs:one(Math.abs),ceiling:one(Math.ceil),floor:one(Math.floor),round:one(a=>Math.floor(a+.5)),truncate:one(Math.trunc),cvi:one(Math.trunc),cvr:one(a=>a),sqrt:one(a=>Math.sqrt(Math.max(0,a))),sin:one(a=>Math.sin(a/R)),cos:one(a=>Math.cos(a/R)),ln:one(a=>Math.log(a)),log:one(a=>Math.log10(a)),
  eq:two((a,b)=>a===b),ne:two((a,b)=>a!==b),gt:two((a,b)=>a>b),ge:two((a,b)=>a>=b),lt:two((a,b)=>a<b),le:two((a,b)=>a<=b),and:bool((a,b)=>a&&b,(a,b)=>a&b),or:bool((a,b)=>a||b,(a,b)=>a|b),xor:bool((a,b)=>a!==b,(a,b)=>a^b),not:one(a=>typeof a==='boolean'?!a:~a),bitshift:two((a,b)=>b>0?a<<b:a>>-b),
  pop:s=>{s.pop()},exch:s=>{const b=s.pop(),a=s.pop();s.push(b,a)},dup:s=>s.push(s.at(-1)),copy:s=>{const n=s.pop();if(n>0)s.push(...s.slice(-n))},index:s=>{const n=s.pop();s.push(s.at(-1-n))},
  roll:s=>{let j=s.pop();const n=s.pop();if(!(n>0)||n>s.length)return;const t=s.splice(-n);j=((j%n)+n)%n;s.push(...t.slice(n-j),...t.slice(0,n-j))}}})();
function pdfPostRun(code,s){for(let i=0;i<code.length;i++){const o=code[i];if(typeof o!=='string'&&!Array.isArray(o)){s.push(o);continue}if(Array.isArray(o)){const n=code[i+1];if(n==='if'){i++;if(s.pop())pdfPostRun(o,s)}else if(Array.isArray(n)&&code[i+2]==='ifelse'){i+=2;pdfPostRun(s.pop()?o:n,s)}continue}
  const f=PDF_POST[o];if(!f)throw Error('operatore '+o);f(s);if(s.length>1000)throw Error('pila')}}

// Spazi colore: n componenti, initial il colore di partenza, rgb(componenti) -> [r,g,b] da 0 a 255.
const pdfByte=v=>v>0?v<1?v*255:255:0;
// I sedici angoli della quadricromia in sRGB, misurati su inchiostri da stampa; in mezzo si interpola. Il nero è nero pieno.
const PDF_INKS=[[255,255,255],[0,174,239],[236,0,140],[46,49,146],[255,242,0],[0,166,81],[237,28,36],[55,52,53]];
function pdfCmyk(v){const c=pdfClamp(v[0]||0,0,1),m=pdfClamp(v[1]||0,0,1),y=pdfClamp(v[2]||0,0,1),k=1-pdfClamp(v[3]||0,0,1),o=[0,0,0],I=PDF_INKS;for(let i=0;i<3;i++){const a=I[0][i]+(I[1][i]-I[0][i])*c,b=I[2][i]+(I[3][i]-I[2][i])*c,d=I[4][i]+(I[5][i]-I[4][i])*c,e=I[6][i]+(I[7][i]-I[6][i])*c,p=a+(b-a)*m,q=d+(e-d)*m;o[i]=(p+(q-p)*y)*k}return o}
const PDF_GRAY={name:'Gray',n:1,initial:[0],rgb:v=>{const g=pdfByte(v[0]);return [g,g,g]}},PDF_RGB={name:'RGB',n:3,initial:[0,0,0],rgb:v=>[pdfByte(v[0]),pdfByte(v[1]),pdfByte(v[2])]},PDF_CMYK={name:'CMYK',n:4,initial:[0,0,0,1],rgb:pdfCmyk};
const PDF_DEVICE={__proto__:null,DeviceGray:PDF_GRAY,G:PDF_GRAY,CalGray:PDF_GRAY,DeviceRGB:PDF_RGB,RGB:PDF_RGB,CalRGB:PDF_RGB,DeviceCMYK:PDF_CMYK,CMYK:PDF_CMYK,CalCMYK:PDF_CMYK};
const pdfByCount=n=>n===1?PDF_GRAY:n===3?PDF_RGB:n===4?PDF_CMYK:null;
function pdfLab(range){const g=t=>t>6/29?t*t*t:(t-4/29)*108/841,s=v=>pdfByte(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);
 return {name:'Lab',n:3,initial:[0,0,0],range:[0,100,...range],rgb:v=>{const l=(pdfClamp(v[0],0,100)+16)/116,x=.95047*g(l+pdfClamp(v[1],range[0],range[1])/500),y=g(l),z=1.08883*g(l-pdfClamp(v[2],range[2],range[3])/200);
  return [s(3.2406*x-1.5372*y-.4986*z),s(-.9689*x+1.8758*y+.0415*z),s(.0557*x-.204*y+1.057*z)]}}}
// Lo spazio colore di un oggetto, o null (con avviso) se non si riconosce. res: il dizionario delle risorse in uso.
async function pdfColorSpace(doc,o,res,deep=0){o=await doc.get(o);if(deep>8)return null;
 if(o instanceof PdfName){if(o.name==='Pattern')return {name:'Pattern',n:0,initial:[],base:null,rgb:()=>[0,0,0]};const named=await doc.key(await doc.key(res,'ColorSpace'),o.name);if(named&&!(named instanceof PdfName&&named.name===o.name))return pdfColorSpace(doc,named,res,deep+1);if(PDF_DEVICE[o.name])return PDF_DEVICE[o.name];doc.warn('colore-sconosciuto',o.name);return null}
 if(!Array.isArray(o)){if(o!==null)doc.warn('colore-sconosciuto');return null}
 doc.spaces=doc.spaces||new WeakMap();if(doc.busy.has(o)){doc.warn('colore-sconosciuto');return null}
 return doc.remember(doc.spaces,o,async()=>{doc.busy.add(o);try{return await pdfSpaceOf(doc,o,res,deep)}finally{doc.busy.delete(o)}})}
async function pdfSpaceOf(doc,o,res,deep){const kind=(await doc.get(o[0]))?.name,sub=x=>pdfColorSpace(doc,x,res,deep+1);
 if(o.length===1||PDF_DEVICE[kind])return sub(o[0]);
 if(kind==='Lab'){const r=await doc.list(await doc.key(await doc.get(o[1]),'Range'));return pdfLab(r.length===4&&r.every(Number.isFinite)?r:[-100,100,-100,100])}
 if(kind==='ICCBased'){const st=await doc.get(o[1]),n=await doc.key(st,'N'),alt=st instanceof PdfStream&&st.dict.has('Alternate')?await sub(st.dict.get('Alternate')):null;return alt?.name==='Lab'&&n===3?alt:pdfByCount(n)||alt}
 if(kind==='Indexed'||kind==='I'){const base=await sub(o[1])||PDF_GRAY,hi=pdfClamp(await doc.get(o[2])||0,0,255),t=await doc.get(o[3]),b=t instanceof PdfStr?t.bytes:t instanceof PdfStream?await doc.stream(t):new Uint8Array(0),table=[];
  for(let i=0;i<=hi;i++){const c=[];for(let k=0;k<base.n;k++){const v=(b[i*base.n+k]||0)/255,r=base.range;c.push(r?r[2*k]+v*(r[2*k+1]-r[2*k]):v)}table.push((i+1)*base.n<=b.length?base.rgb(c):[0,0,0])}return {name:'Indexed',n:1,initial:[0],table,rgb:v=>table[pdfClamp(Math.floor(v[0])||0,0,hi)]}}
 if(kind==='Separation'||kind==='DeviceN'){const names=kind==='DeviceN'?await doc.list(o[1]):[await doc.get(o[1])],alt=await sub(o[2])||PDF_GRAY,f=await pdfFunction(doc,o[3]),n=Math.max(1,names.length);let last='',memo;
  return {name:kind,n,initial:Array(n).fill(1),none:names.every(x=>pdfIsName(x,'None')),rgb:v=>{const k=String(v);if(k===last&&memo)return memo;last=k;return memo=alt.rgb(f(v))}}}
 if(kind==='Pattern')return {name:'Pattern',n:0,initial:[],base:o[1]!==undefined?await sub(o[1]):null,rgb:()=>[0,0,0]};
 doc.warn('colore-sconosciuto',kind||'');return null}
const pdfCss=c=>`rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

// Immagini. Restituisce {w,h,rgba} oppure {w,h,bitmap}; null, con avviso, se non si può mostrare.
// ink è il colore delle maschere (ImageMask); pause cede il controllo durante le immagini lunghe.
async function pdfImage(doc,st,res,{makeCanvas=pdfCanvas,ink=[0,0,0],pause=null,plain=false,size=[0,0]}={}){const d=st.dict,key=(...k)=>doc.key(st,...k),warn=c=>doc.warn(c);let w=Math.floor(await key('Width','W'))||size[0],h=Math.floor(await key('Height','H'))||size[1];
 if(!(w>0&&h>0)){warn('immagine-illeggibile');return null}if(w*h>doc.limits.image){warn('immagine-troppo-grande');return null}
 const mask=await key('ImageMask','IM')===true;let {bytes:b,image}=await doc.decode(st),bpc=mask?1:await key('BitsPerComponent','BPC'),cs=mask?PDF_GRAY:d.has('ColorSpace')||d.has('CS')?await pdfColorSpace(doc,d.get('ColorSpace')??d.get('CS'),res):null,row=0,bitmap=null;
 let dec=await doc.list(d.get('Decode')??d.get('D')),cut=await key('Mask');const soft=plain?null:await key('SMask');if(!dec.every(Number.isFinite))dec=[];cut=Array.isArray(cut)?(await doc.list(cut)).filter(Number.isFinite):cut;const parm=k=>image.parms.get(k);
 if(image?.kind==='jpx'){warn('jpeg2000');return null}
 if(image?.kind==='ccitt'){const o={};for(const k of ['K','Columns','Rows','BlackIs1','EncodedByteAlign'])if(parm(k)!=null)o[k]=parm(k);row=(Math.max(1,o.Columns||1728)+7)>>3;b=pdfCcitt(b,o,h,warn,doc.limits.stream);bpc=1}
 if(image?.kind==='jbig2'){const g=await doc.get(parm('JBIG2Globals')),r=pdfJbig2(b,g instanceof PdfStream?await doc.stream(g):null,h,warn);if(!r){warn('immagine-illeggibile');return null}b=r.bytes;row=(r.w+7)>>3;bpc=1}
 if(image?.kind==='jpeg'){const j=pdfJpegFix(b,parm('ColorTransform')??undefined),turned=dec.length&&dec.every((v,i)=>v===(i&1?0:1));if(!j){warn('immagine-illeggibile');return null}if(j.w*j.h>doc.limits.image){warn('immagine-troppo-grande');return null}
  // Il browser considera sempre invertiti i JPEG in quadricromia: se i valori sono diretti li rende neri, senza rimedio.
  if(j.n===4&&!turned){warn('jpeg-cmyk');return null}const big=Math.sqrt(j.w*j.h/doc.limits.raster),size=big>1?{resizeWidth:Math.max(1,Math.floor(j.w/big)),resizeHeight:Math.max(1,Math.floor(j.h/big)),resizeQuality:'high'}:{};
  try{bitmap=await createImageBitmap(new Blob([j.bytes],{type:'image/jpeg'}),{colorSpaceConversion:'none',premultiplyAlpha:'none',...size})}catch(e){warn('immagine-illeggibile');return null}if(j.cut)warn('immagine-incompleta');w=bitmap.width;h=bitmap.height;
  // Colori speciali: i valori del JPEG passano dallo spazio colore del PDF.
  const own=j.n===1?cs&&cs!==PDF_GRAY||dec[0]>dec[1]:j.n===3&&(cs&&cs.n===3&&cs!==PDF_RGB||turned);if(own||Array.isArray(cut)&&cut.length&&j.n<4){const px=pdfPixels(bitmap,makeCanvas),n=j.n;b=new Uint8Array(w*h*n);for(let i=0,o=0;i<px.length;i+=4)for(let k=0;k<n;k++)b[o++]=px[i+k];bpc=8;row=0;bitmap.close?.();bitmap=null;if(cs?.n!==n)cs=pdfByCount(n)}}
 let out=bitmap?{w,h,bitmap}:await pdfRaster(doc,b,{w,h,bpc,cs,dec,row,mask,ink,pause,cut:Array.isArray(cut)?cut:null});if(!out||plain||mask)return out;
 const m=soft instanceof PdfStream?soft:cut instanceof PdfStream&&await doc.key(cut,'ImageMask')===true?cut:null;if(!m)return out;const a=await pdfImage(doc,m,res,{makeCanvas,pause,plain:true,size:[w,h]});if(!a)return out;
 const A=a.rgba||pdfPixels(a.bitmap,makeCanvas);if(m===soft)for(let i=0;i<A.length;i+=4){A[i+3]=A[i]}
 if(out.rgba&&a.w===out.w&&a.h===out.h){for(let i=3;i<A.length;i+=4)out.rgba[i]=A[i];return out}
 // Misure diverse: la più piccola si ingrandisce.
 const W=Math.max(out.w,a.w),H=Math.max(out.h,a.h),cv=makeCanvas(W,H),c=cv.getContext('2d');c.drawImage(pdfSurface(out,makeCanvas),0,0,W,H);c.globalCompositeOperation='destination-in';c.drawImage(pdfSurface({w:a.w,h:a.h,rgba:A},makeCanvas),0,0,W,H);return {w:W,h:H,bitmap:cv}}
function pdfSurface(o,makeCanvas){if(o.bitmap)return o.bitmap;const cv=makeCanvas(o.w,o.h),c=cv.getContext('2d'),d=c.createImageData(o.w,o.h);d.data.set(o.rgba);c.putImageData(d,0,0);return cv}
function pdfPixels(bitmap,makeCanvas){const w=bitmap.width,h=bitmap.height,c=makeCanvas(w,h).getContext('2d',{willReadFrequently:true});c.drawImage(bitmap,0,0);return c.getImageData(0,0,w,h).data}
// Campioni -> rgba, una riga alla volta. Le immagini oltre limits.raster si riducono mentre si leggono, con la media dei punti vicini.
async function pdfRaster(doc,b,{w,h,bpc,cs,dec,row,mask,ink,pause,cut}){let n=cs?.n;if(!n){const k=b.length*8/(w*h*(bpc||8));n=k>=4?4:k>=3?3:1;cs=pdfByCount(n)}
 if(![1,2,4,8,16].includes(bpc)){const k=b.length*8/(w*h*n);bpc=[16,8,4,2,1].find(x=>x<=k)||8}
 row=row||Math.ceil(w*n*bpc/8);const wide=bpc===16?2:1,bits=Math.min(8,bpc),max=2**bits-1,idx=cs.name==='Indexed',range=k=>dec.length>=2*n?[dec[2*k],dec[2*k+1]]:idx?[0,2**bpc-1]:cs.range?[cs.range[2*k],cs.range[2*k+1]]:[0,1],luts=Array.from({length:n},(_,k)=>{const [a,z]=range(k);return Float32Array.from({length:max+1},(_,v)=>a+v*(z-a)/max)});
 const lines=Math.min(h,Math.floor(b.length/row));if(lines<h)doc.warn('immagine-incompleta');
 let pal=null;if(n===1){pal=new Uint8ClampedArray(1024);for(let v=0;v<=max;v++){const c=mask?ink:cs.rgb([luts[0][v]]);pal.set([c[0],c[1],c[2],mask&&luts[0][v]>=.5?0:255],v*4)}}
 const direct=cs===PDF_RGB?luts.map(l=>Uint8ClampedArray.from(l,v=>v*255)):null,f=Math.ceil(Math.sqrt(w*h/doc.limits.raster)),W=Math.ceil(w/f),H=Math.ceil(h/f),rgba=new Uint8ClampedArray(W*H*4),line=f>1?new Uint8ClampedArray(w*4):null,sum=f>1?new Float64Array(W*5):null,raw=new Uint8Array(w*n),v=Array(n).fill(0);let last=-1,lc=[0,0,0];
 const cutting=cut&&cut.length>=2*n;
 for(let y=0;y<lines;y++){if(pause&&!(y&63))await pause();const at=y*row,o=line||rgba;let p=line?0:y*w*4;
  if(bits===8)for(let i=0,q=at;i<raw.length;i++,q+=wide)raw[i]=b[q];else for(let i=0,bit=0;i<raw.length;i++,bit+=bits)raw[i]=b[at+(bit>>3)]>>(8-bits-(bit&7))&max;
  if(pal)for(let i=0;i<w;i++,p+=4){const k=raw[i]*4;o[p]=pal[k];o[p+1]=pal[k+1];o[p+2]=pal[k+2];o[p+3]=pal[k+3]}
  else if(direct)for(let i=0;i<raw.length;i+=3,p+=4){o[p]=direct[0][raw[i]];o[p+1]=direct[1][raw[i+1]];o[p+2]=direct[2][raw[i+2]];o[p+3]=255}
  else for(let i=0;i<raw.length;i+=n,p+=4){let k=0;for(let j=0;j<n;j++)k=k*256+raw[i+j];if(k!==last||n>6){for(let j=0;j<n;j++)v[j]=luts[j][raw[i+j]];lc=cs.rgb(v);last=k}o[p]=lc[0];o[p+1]=lc[1];o[p+2]=lc[2];o[p+3]=255}
  if(cutting){p=line?3:y*w*4+3;for(let i=0;i<raw.length;i+=n,p+=4){let hit=true;for(let j=0;j<n&&hit;j++)hit=raw[i+j]>=cut[2*j]&&raw[i+j]<=cut[2*j+1];if(hit)o[p]=0}}
  if(line){for(let i=0,x=0,s=0;i<w;i++,x+=4){const a=line[x+3];sum[s]+=line[x]*a;sum[s+1]+=line[x+1]*a;sum[s+2]+=line[x+2]*a;sum[s+3]+=a;sum[s+4]++;if((i+1)%f===0)s+=5}
   if((y+1)%f===0||y===lines-1){let q=Math.floor(y/f)*W*4;for(let s=0;s<sum.length;s+=5,q+=4){const a=sum[s+3];if(a){rgba[q]=sum[s]/a;rgba[q+1]=sum[s+1]/a;rgba[q+2]=sum[s+2]/a;rgba[q+3]=a/sum[s+4]}}sum.fill(0)}}}
 return {w:W,h:H,rgba}}
// Prepara un JPEG per il browser: toglie i byte prima dell'inizio e l'orientamento EXIF, aggiunge la fine se manca e, con transform 0,
// il segno Adobe che dice «già in RGB». Restituisce anche componenti e misure; null se non è un JPEG.
function pdfJpegFix(b,transform){let p=0;while(p+3<b.length&&!(b[p]===255&&b[p+1]===0xD8&&b[p+2]===255))p++;if(p+3>=b.length)return null;const parts=[b.subarray(p,p+2)];p+=2;let n=0,w=0,h=0,adobe=-1,keep=[];
 while(p+3<b.length&&b[p]===255){const m=b[p+1];if(m===255){p++;continue}if(m===0xDA)break;if(m>=0xD0&&m<=0xD9||m===1){p+=2;continue}const len=b[p+2]<<8|b[p+3],s=b.subarray(p,p+2+len),tag=pdfLatin(s,4,9);
  if(m>=0xC0&&m<=0xCF&&m!==0xC4&&m!==0xC8&&m!==0xCC){h=s[5]<<8|s[6];w=s[7]<<8|s[8];n=s[9]}if(m===0xEE&&tag==='Adobe')adobe=s[15];if(!(m===0xE1&&tag==='Exif\0'))keep.push(s);p+=2+len}
 if(!n)return null;if(transform===0&&n===3&&adobe<0){parts.push(Uint8Array.of(255,0xEE,0,14,65,100,111,98,101,0,100,0,0,0,0,0));keep=keep.filter(s=>s[1]!==0xE0)}
 const rest=b.subarray(p),cut=pdfFindLast(rest,'\xff\xd9')<0;return {n,w,h,adobe,cut,bytes:pdfCat(...parts,...keep,rest,cut?Uint8Array.of(255,0xD9):new Uint8Array(0))}}

// Interprete. Lo stato grafico è un oggetto nostro; al canvas si lasciano solo i ritagli, con save e restore.
// c è il canvas su cui si disegna adesso e (ox,oy) la sua posizione nella pagina: cambiano dentro gruppi e maschere.
const PDF_STOP={stop:true};
const pdfCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
class PdfPainter{
 constructor(doc,ctx,o){Object.assign(this,o);this.doc=doc;this.c=ctx;this.ox=0;this.oy=0;this.stack=[];this.floor=0;this.extra=0;this.active=new Set();this.texts=[];this.count=0;this.turn=performance.now();this.res=null;this.mono=false;this.off=0;this.marks=[];this.compat=0;this.soft=null;this.base=null;this.clearPath()}
 start(m,box){this.base=m;const ink=()=>({cs:PDF_GRAY,css:'rgb(0,0,0)',pattern:null,none:false});this.view=m;this.s={m,box,fill:ink(),stroke:ink(),ca:1,CA:1,bm:'source-over',smask:null,lw:1,cap:0,join:0,miter:10,dash:[],phase:0,font:null,size:0,tc:0,tw:0,tz:1,tl:0,ts:0,tr:0};this.tm=this.lm=[1,0,0,1,0,0]}
 warn(code,detail){this.doc.warn(code,detail)}
 save(){this.flush();if(this.stack.length-this.floor>=1000){this.extra++;return}this.stack.push(this.s);this.s={...this.s};this.c.save()}
 restore(){this.flush();if(this.extra){this.extra--;return}if(this.stack.length<=this.floor)return;this.s=this.stack.pop();this.c.restore()}
 at(m){this.c.setTransform(m[0],m[1],m[2],m[3],m[4]-this.ox,m[5]-this.oy)}
 // Prepara il canvas a disegnare: matrice, opacità e fusione. Con una maschera attiva si disegna su un foglio a parte, che flush riporta sulla pagina.
 brush(m,alpha){if(this.s.smask&&!this.soft)this.openSoft();this.at(m);this.c.globalAlpha=alpha;this.c.globalCompositeOperation=this.soft?'source-over':this.s.bm}
 clipTo(p,rule,m,b){this.flush();this.at(m);this.c.clip(p,rule);this.s.box=pdfMeet(this.s.box,b)}
 whole(b){b=pdfMeet(b,this.s.box);const x=Math.floor(b[0]),y=Math.floor(b[1]),w=Math.ceil(b[2])-x,h=Math.ceil(b[3])-y;return w>0&&h>0&&Number.isFinite(w*h)?{x,y,w,h}:null}
 sheet(b){const keep=[this.c,this.ox,this.oy,this.soft],cv=this.makeCanvas(b.w,b.h);this.c=cv.getContext('2d');this.ox=b.x;this.oy=b.y;this.soft=null;return {cv,b,back:()=>{[this.c,this.ox,this.oy,this.soft]=keep}}}
 // Riporta un foglio sulla pagina, dopo averlo passato dalla maschera.
 lay(f,alpha,bm,mask){if(mask){const c=f.cv.getContext('2d');c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='destination-in';c.drawImage(mask.cv,mask.x-f.b.x,mask.y-f.b.y)}this.at([1,0,0,1,0,0]);this.c.globalAlpha=alpha;this.c.globalCompositeOperation=bm;this.c.drawImage(f.cv,f.b.x,f.b.y)}
 openSoft(){const b=this.whole(this.s.box);if(!b)return;const f=this.sheet(b);this.soft={...f,mask:this.s.smask,bm:this.s.bm}}
 flush(){const f=this.soft;if(!f)return;f.back();this.lay(f,1,f.bm,f.mask)}
 // Disegna fn su un foglio suo e lo posa tutto insieme: serve ai gruppi trasparenti e ai motivi.
 async group(box,fn,alpha,bm,mask){this.flush();const b=this.whole(box);if(!b)return;const f=this.sheet(b),keep=[this.floor,this.extra];this.floor=this.stack.length;this.extra=0;let err=null;try{await fn()}catch(e){err=e}
  this.extra=0;while(this.stack.length>this.floor)this.restore();this.flush();[this.floor,this.extra]=keep;f.back();this.lay(f,alpha,bm,mask);if(err)throw err}
 // Come group, ma solo se opacità, fusione o maschera lo richiedono.
 async layered(box,alpha,fn){this.flush();const s=this.s,{ca,CA,bm,smask}=s;if(alpha===1&&bm==='source-over'&&!smask)return fn();Object.assign(s,{ca:1,CA:1,bm:'source-over',smask:null});try{await this.group(box,fn,alpha,bm,smask)}finally{Object.assign(s,{ca,CA,bm,smask})}}
 // Un disegnatore su un altro canvas, con uno stato nuovo: maschere e caselle dei motivi.
 async child(c,x,y,m,box,fn){const p=new PdfPainter(this.doc,c,{signal:this.signal,makePath:this.makePath,makeCanvas:this.makeCanvas,yieldMs:this.yieldMs,back:this.back});p.start(m,box);Object.assign(p,{ox:x,oy:y,active:this.active,count:this.count,res:this.res,pictures:this.pictures});c.save();try{await fn(p)}finally{p.extra=p.floor=0;p.flush();while(p.stack.length)p.restore();c.restore();this.count=p.count}}
 // Esegue fn con uno stato suo: alla fine pila, tracciato e testo tornano com'erano, anche se i q non sono stati chiusi.
 async inside(key,fn){if(this.active.has(key)||this.active.size>=this.doc.limits.forms){this.warn('annidamento');return}this.active.add(key);this.save();const deep=this.extra,keep=[this.floor,this.extra,this.path,this.hair,this.pb,this.clipRule,this.cx,this.cy,this.tm,this.lm,this.res,this.mono,this.marks,this.off,this.tclip,this.base];
  this.floor=this.stack.length;this.extra=0;this.marks=[];this.tclip=null;this.clearPath();
  try{return await fn()}finally{this.extra=0;while(this.stack.length>this.floor)this.restore();[this.floor,this.extra,this.path,this.hair,this.pb,this.clipRule,this.cx,this.cy,this.tm,this.lm,this.res,this.mono,this.marks,this.off,this.tclip,this.base]=keep;this.active.delete(key);this.restore()}}
 async pause(){if(this.signal?.aborted)throw pdfError('interrotto','Disegno interrotto');if(performance.now()-this.turn<this.yieldMs)return;await new Promise(r=>setTimeout(r,0));this.turn=performance.now();if(this.signal?.aborted)throw pdfError('interrotto','Disegno interrotto')}
 // Legge ed esegue un contenuto. Un errore costa un comando, non la pagina; troppi errori di fila fermano la lettura.
 async run(bytes,res){const lx=new PdfLexer(bytes);let args=[],bad=0,words=0;this.res=res;this.lx=lx;
  for(;;){let o;try{o=lx.next()}catch(e){this.warn('oggetto-illeggibile');args=[];continue}if(o===PDF_EOF)return;
   if(!(o instanceof PdfOp)){if(!(++words&4095))await this.pause();if(args.length>=64)args.shift();args.push(o);continue}
   if(++this.count>this.doc.limits.ops){this.warn('pagina-troppo-complessa');throw PDF_STOP}if(!(this.count&63))await this.pause();
   let names=PDF_OPS[o.op]?[o.op]:pdfSplitOps(o.op);
   if(!names){
    // Un operatore e il numero che lo segue, attaccati («q1 0 0 1»).
    const g=/^([A-Za-z*]+)[-+.\d]/.exec(o.op);if(g&&Object.hasOwn(PDF_OPS,g[1])){names=[g[1]];lx.pos-=o.op.length-g[1].length}}
   if(!names){args=[];if(!/^[\]>){}]+$/.test(o.op)&&++bad>500){this.warn('contenuto-illeggibile');return}if(!this.compat)this.warn('operatore-sconosciuto',o.op.slice(0,20));continue}
   bad=0;for(const n of names){try{const r=this.exec(n,args);if(r)await r}catch(e){if(e===PDF_STOP||e.code==='interrotto')throw e;this.warn('operatore-non-riuscito',n)}args=[];this.lx=lx}}}
 exec(name,a){const [n,fn,free]=PDF_OPS[name];if(a.length<n||!free&&n&&!a.slice(-n).every(Number.isFinite)){this.warn('argomenti-mancanti',name);return}return fn(this,n&&a.length>n&&free!==2?a.slice(-n):a)}

 // Tracciati. pb è il rettangolo che li contiene, hair i rettangoli senza spessore, che si vedono come linee sottili.
 clearPath(){this.path=null;this.hair=null;this.pb=[Infinity,Infinity,-Infinity,-Infinity];this.clipRule='';this.cx=this.cy=this.sx=this.sy=0}
 reach(x,y){const b=this.pb;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
 move(x,y){this.path=this.path||this.makePath();this.path.moveTo(x,y);this.reach(x,y);this.cx=this.sx=x;this.cy=this.sy=y}
 line(x,y){if(!this.path)return this.move(x,y);this.path.lineTo(x,y);this.reach(x,y);this.cx=x;this.cy=y}
 curve(a,b,c,d,x,y){if(!this.path)this.move(a,b);this.path.bezierCurveTo(a,b,c,d,x,y);this.reach(a,b);this.reach(c,d);this.reach(x,y);this.cx=x;this.cy=y}
 rect(x,y,w,h){this.path=this.path||this.makePath();this.path.rect(x,y,w,h);this.reach(x,y);this.reach(x+w,y+h);this.cx=this.sx=x;this.cy=this.sy=y;if(!w!==!h){this.hair=this.hair||this.makePath();this.hair.moveTo(x,y);this.hair.lineTo(x+w,y+h)}}
 close(){if(this.path){this.path.closePath();this.cx=this.sx;this.cy=this.sy}}
 async paint(rule,stroke){const s=this.s,p=this.path;if(p&&!this.off){const box=pdfBounds(s.m,this.pb);
   if(rule){await this.fillPath(p,rule,s.m,box);if(this.hair&&!s.fill.pattern)this.hairline(this.hair)}
   if(stroke)await this.strokePath(p,s.m,s.lw,box)}
  if(this.clipRule)this.clipTo(p||this.makePath(),this.clipRule,s.m,p?pdfBounds(s.m,this.pb):[0,0,0,0])
  this.clearPath()}
 fillPath(p,rule,m,box){const s=this.s,f=s.fill;if(f.none)return;if(f.pattern)return this.layered(box,s.ca,async()=>{this.save();this.clipTo(p,rule,m,box);await this.paintPattern(f.pattern,box);this.restore()});
  this.brush(m,s.ca);this.c.fillStyle=f.css;this.c.fill(p,rule)}
 // Tratti, lettere di sistema e maschere riempiti con un motivo: prima la forma, poi il motivo solo dove c'è la forma.
 shaped(which,box,alpha,fn){const s=this.s,f=s[which];box=[box[0]-2,box[1]-2,box[2]+2,box[3]+2];return this.layered(box,alpha,()=>this.group(box,async()=>{s[which]={...f,pattern:null};try{fn()}finally{s[which]=f}await this.group(box,()=>this.paintPattern(f.pattern,box),1,'source-in')},1,'source-over'))}
 hairline(p){const s=this.s;if(s.fill.none)return;this.brush(s.m,s.ca);this.pen(1/pdfScaleOf(s.m),true);this.c.strokeStyle=s.fill.css;this.c.stroke(p)}
 // La penna: mai più sottile di un punto dello schermo. k riporta lo spessore alle misure della matrice in uso.
 pen(w,plain){const c=this.c,s=this.s;c.lineWidth=w;c.lineCap=plain?'butt':['butt','round','square'][s.cap]||'butt';c.lineJoin=plain?'miter':['miter','round','bevel'][s.join]||'miter';c.miterLimit=Math.max(1,s.miter);c.setLineDash(plain?[]:s.dash);c.lineDashOffset=s.phase}
 strokePath(p,m,lw,box){const s=this.s,f=s.stroke;if(f.none)return;if(f.pattern){const w=Math.abs(lw)*pdfScaleOf(m)*(s.join?1:2);return this.shaped('stroke',[box[0]-w,box[1]-w,box[2]+w,box[3]+w],s.CA,()=>this.strokePath(p,m,lw,box))}this.brush(m,s.CA);this.pen(Math.max(Math.abs(lw),1/pdfScaleOf(m)));this.c.strokeStyle=f.css;this.c.stroke(p)}

 // Colori: which è fill oppure stroke. Dentro un glifo Type 3 senza colori propri (d1) i comandi di colore non contano.
 async space(which,name){if(this.mono)return;const cs=await pdfColorSpace(this.doc,name,this.res);this.s[which]={cs,css:cs?pdfCss(cs.rgb(cs.initial)):'rgb(0,0,0)',pattern:null,none:!!cs?.none}}
 device(which,cs,a){if(!this.mono)this.s[which]={cs,css:pdfCss(cs.rgb(a)),pattern:null,none:false}}
 color(which,a){if(this.mono)return;let cs=this.s[which].cs;if(cs?.name==='Pattern')return this.pattern(which,cs,a);a=a.filter(Number.isFinite);cs=cs||pdfByCount(a.length);if(!cs||a.length<cs.n){this.warn('argomenti-mancanti','scn');return}this.s[which]={cs:this.s[which].cs,css:pdfCss(cs.rgb(a.slice(-cs.n))),pattern:null,none:!!cs.none}}
 // Motivi e sfumature come colore. La loro matrice parte dalla pagina (o dal form), non da quella del momento.
 async pattern(which,cs,a){const o=a.at(-1) instanceof PdfName?await this.resource('Pattern',a.at(-1).name):null,f={cs,css:'rgb(0,0,0)',pattern:null,none:true},doc=this.doc;this.s[which]=f;if(!o)return;const m=pdfMul(pdfMatrix(await doc.list(await doc.key(o,'Matrix')))||[1,0,0,1,0,0],this.base);
  if(await doc.key(o,'PatternType')===2)f.pattern={shade:await doc.key(o,'Shading'),m};else if(o instanceof PdfStream){const v=a.filter(Number.isFinite),b=cs.base||pdfByCount(v.length);f.pattern={tile:o,m,css:await doc.key(o,'PaintType')===2?b&&v.length>=b.n?pdfCss(b.rgb(v)):'rgb(0,0,0)':''}}f.none=!f.pattern}
 paintPattern(p,box){return p.tile?this.tile(p,box):this.shade(p.shade,p.m,box,true)}
 async tile(pt,box){const doc=this.doc,o=pt.tile,bb=await doc.box(await doc.key(o,'BBox')),inv=pdfInverse(pt.m);if(!bb||!inv){this.warn('motivo-saltato');return}const xs=Math.abs(await doc.key(o,'XStep'))||bb[2]-bb[0],ys=Math.abs(await doc.key(o,'YStep'))||bb[3]-bb[1],r=await doc.key(o,'Resources'),bytes=await doc.stream(o),area=pdfBounds(inv,pdfMeet(box,this.s.box)),m=pt.m;
  const cell=(p,m)=>p.inside(o,async()=>{const s=p.s,ink=()=>({cs:PDF_GRAY,css:pt.css||'rgb(0,0,0)',pattern:null,none:false});Object.assign(s,{m,fill:ink(),stroke:ink(),ca:1,CA:1,bm:'source-over',smask:null,lw:1,cap:0,join:0,miter:10,dash:[],phase:0,tr:0,tc:0,tw:0,tz:1,ts:0});p.base=m;p.mono=!!pt.css;const q=p.makePath();q.rect(bb[0],bb[1],bb[2]-bb[0],bb[3]-bb[1]);p.clipTo(q,'nonzero',m,pdfBounds(m,bb));const had=p.texts.length;try{await p.run(bytes,r instanceof PdfDict?r:p.res)}finally{p.texts.length=had}});
  const i0=Math.ceil((area[0]-bb[2])/xs),i1=Math.floor((area[2]-bb[0])/xs),j0=Math.ceil((area[1]-bb[3])/ys),j1=Math.floor((area[3]-bb[1])/ys);if(!((i1-i0+1)*(j1-j0+1)>0))return;
  // Poche caselle si disegnano una per una; tante, una volta sola su un foglio che si ripete.
  if((i1-i0+1)*(j1-j0+1)<=9){for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)await cell(this,pdfMul([1,0,0,1,i*xs,j*ys],m));return}
  const W=pdfClamp(Math.round(xs*Math.hypot(m[0],m[1])),1,3000),H=pdfClamp(Math.round(ys*Math.hypot(m[2],m[3])),1,3000),key=[W,H,pt.css].join(),all=this.tiles=this.tiles||new Map();let e=all.get(o);
  if(e?.key!==key){const cv=this.makeCanvas(W,H),t=[W/xs,0,0,H/ys,-bb[0]*W/xs,-bb[1]*H/ys],a=Math.min(4,Math.ceil((bb[2]-bb[0])/xs-.001)-1),b=Math.min(4,Math.ceil((bb[3]-bb[1])/ys-.001)-1);await this.child(cv.getContext('2d'),0,0,t,[0,0,W,H],async p=>{for(let j=-b;j<=0;j++)for(let i=-a;i<=0;i++)await cell(p,pdfMul([1,0,0,1,i*xs,j*ys],t))});e={key,cv};all.set(o,e)}
  const kx=W/xs,ky=H/ys;this.brush(pdfMul([1/kx,0,0,1/ky,bb[0],bb[1]],m),1);this.c.fillStyle=this.c.createPattern(e.cv,'repeat');this.c.fillRect((area[0]-bb[0])*kx,(area[1]-bb[1])*ky,(area[2]-area[0])*kx,(area[3]-area[1])*ky)}
 // Sfumature. back: la sfumatura fa da motivo, e vale anche il suo colore di sfondo.
 async shade(o,m,box,back){const doc=this.doc,skip=()=>this.warn('sfumatura-saltata'),type=await doc.key(o,'ShadingType'),d=o instanceof PdfStream?o.dict:o,inv=pdfInverse(m),b=this.whole(box);if(!b)return;if(!(d instanceof PdfDict)||!(type>=1&&type<=7)||!inv)return skip();
  const cs=await pdfColorSpace(doc,d.get('ColorSpace')??null,this.res),fn=d.has('Function')?await pdfFunction(doc,d.get('Function')):null,nums=async k=>(await doc.list(d.get(k))).map(Number),alpha=this.s.ca,bg=await nums('Background'),bb=await doc.box(d.get('BBox'));if(!cs||type<4&&!fn)return skip();
  if(back&&bg.length>=cs.n){this.brush([1,0,0,1,0,0],alpha);this.c.fillStyle=pdfCss(cs.rgb(bg));this.c.fillRect(b.x,b.y,b.w,b.h)}
  this.save();try{if(bb){const q=this.makePath();q.rect(bb[0],bb[1],bb[2]-bb[0],bb[3]-bb[1]);this.clipTo(q,'nonzero',m,pdfBounds(m,bb))}
   if(type===2||type===3){const k=await nums('Coords'),dom=await nums('Domain'),ext=await doc.list(d.get('Extend'));if(k.length<(type===2?4:6)||!k.every(Number.isFinite))return skip();this.brush(m,alpha);const c=this.c,g=type===2?c.createLinearGradient(k[0],k[1],k[2],k[3]):c.createRadialGradient(k[0],k[1],Math.max(0,k[2]),k[3],k[4],Math.max(0,k[5])),[a,z]=dom.length===2?dom:[0,1];
    if(ext[0]!==true)g.addColorStop(0,'rgba(0,0,0,0)');for(let i=0;i<=256;i++)g.addColorStop(i/256,pdfCss(cs.rgb(fn([a+(z-a)*i/256]))));if(ext[1]!==true)g.addColorStop(1,'rgba(0,0,0,0)');
    const r=pdfBounds(inv,[b.x,b.y,b.x+b.w,b.y+b.h]);c.fillStyle=g;c.fillRect(r[0],r[1],r[2]-r[0],r[3]-r[1]);return}
   // Gli altri tipi si calcolano punto per punto su un foglio grande quanto l'area visibile, o meno se è enorme.
   const f=Math.max(1,Math.sqrt(b.w*b.h/4e6)),w=Math.ceil(b.w/f),h=Math.ceil(b.h/f),px=new Uint8ClampedArray(w*h*4),put=(i,c)=>{px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];px[i+3]=255};
   if(type===1){let dom=await nums('Domain');if(dom.length<4)dom=[0,1,0,1];const t=pdfInverse(pdfMul(pdfMatrix(await nums('Matrix'))||[1,0,0,1,0,0],m));if(!t)return skip();for(let y=0,i=0;y<h;y++){if(!(y&15))await this.pause();for(let x=0;x<w;x++,i+=4){const q=pdfPoint(t,b.x+(x+.5)*f,b.y+(y+.5)*f);if(q[0]>=dom[0]&&q[0]<=dom[1]&&q[1]>=dom[2]&&q[1]<=dom[3])put(i,cs.rgb(fn(q)))}}}
   else{const list=await this.mesh(o,type,cs,fn,await nums('Decode'),pdfMul(m,[1/f,0,0,1/f,-b.x/f,-b.y/f]));let n=0;for(const t of list){pdfTriangle(px,w,h,t);if(!(++n&255))await this.pause()}}
   this.brush([f,0,0,f,b.x,b.y],alpha);this.c.drawImage(pdfSurface({w,h,rgba:px},this.makeCanvas),0,0)}finally{this.restore()}}
 // Maglie: triangoli liberi (4), griglie (5), superfici di Coons (6) e tensoriali (7). Restituisce triangoli con i colori ai vertici.
 async mesh(o,type,cs,fn,dec,m){const doc=this.doc,num=async k=>Number(await doc.key(o,k))||0,bp=await num('BitsPerCoordinate'),bc=await num('BitsPerComponent'),bf=await num('BitsPerFlag'),per=await num('VerticesPerRow'),data=await doc.stream(o),r=new PdfBits(data,0,data.length),n=fn?1:cs.n,out=[];if(!bp||!bc||dec.length<4+2*n){this.warn('sfumatura-saltata');return out}
  const val=(bits,i)=>dec[2*i]+r.bits(bits)*(dec[2*i+1]-dec[2*i])/(2**bits-1),point=()=>{const x=val(bp,0),y=val(bp,1);return pdfPoint(m,x,y)},color=()=>{const v=[];for(let i=0;i<n;i++)v.push(val(bc,2+i));return fn?v:cs.rgb(v)};
  // Con una funzione il parametro si interpola e il colore si cerca alla fine.
  if(fn){const a=dec[4],z=dec[5];out.ramp={a,k:z===a?0:255/(z-a),c:Array.from({length:256},(_,i)=>cs.rgb(fn([a+(z-a)*i/255])))}}const add=(a,b,c)=>out.push({v:[a,b,c],ramp:out.ramp}),vertex=()=>{const p=point(),c=color();r.align();return {p,c}};
  try{if(type===4){let a,b,c;while(out.length<1e6){const f=r.bits(bf)&3,v=vertex();if(f===0||!c){a=v;r.bits(bf);b=vertex();r.bits(bf);c=vertex()}else{if(f===1)a=b;b=c;c=v}add(a,b,c)}}
   else if(type===5){let up=null;while(per>1&&out.length<1e6){const row=[];for(let i=0;i<per;i++)row.push(vertex());if(up)for(let i=1;i<per;i++){add(up[i-1],up[i],row[i-1]);add(up[i],row[i-1],row[i])}up=row}}
   else{let P=null,C=null;while(out.length<1e6){const f=r.bits(bf)&3,np=[],nc=[];if(f&&P){const k=f*3;for(let i=0;i<4;i++)np.push(P[(k+i)%12]);nc.push(C[f],C[(f+1)%4])}while(np.length<(type===7?16:12))np.push(point());while(nc.length<4)nc.push(color());r.align();P=np;C=nc;pdfPatch(P,C,add)}}}
  catch(e){}return out}

 // Testo.
 async setFont(name,size){const s=this.s;s.size=size;const d=await this.resource('Font',name);s.font=d instanceof PdfDict?await this.fontOf(d):null}
 fontOf(d){const all=this.doc.fonts=this.doc.fonts||new WeakMap();return this.doc.remember(all,d,()=>pdfFont(this.doc,d))}
 async resource(kind,name){const r=await this.doc.key(await this.doc.key(this.res,kind),name);if(r==null)this.warn('risorsa-mancante',kind+' '+name);return r}
 textMove(x,y){this.tm=this.lm=pdfMul([1,0,0,1,x,y],this.lm)}
 async show(parts){const s=this.s,f=s.font,doc=this.doc;if(!f||!s.size){if(!f)this.warn('testo-senza-font');return}
  const from=pdfMul([s.size*s.tz,0,0,s.size,0,s.ts],this.tm),k=s.size/1000,up=f.vertical;let text='',len=0;
  const go=(x,y)=>{this.tm=pdfMul([1,0,0,1,x,y],this.tm);len+=up?y:x};
  for(const p of parts){if(typeof p==='number'){if(p<-200&&text&&!text.endsWith(' '))text+=' ';if(up)go(0,-p*k);else go(-p*k*s.tz,0);continue}if(!(p instanceof PdfStr))continue;
   for(const g of f.decode(p)){text+=g.text;const extra=s.tc+(g.space?s.tw:0);if(!g.text&&(g.gid||!f.face)&&!f.type3)this.warn('testo-non-leggibile',f.name);
    if(!this.off){const m=pdfMul([s.size*s.tz,0,0,s.size,0,s.ts],this.tm),r=this.glyph(f,g,pdfMul(up?pdfMul([1,0,0,1,-g.vx/1000,-g.vy/1000],m):m,s.m));if(r)await r}
    if(up)go(0,g.wy*k+extra);else go((g.width*k+extra)*s.tz,0)}}
  if(!text||this.off)return;const page=pdfMul(pdfMul(from,s.m),this.back),one=pdfMul(pdfMul(this.lineOf(from,s),s.m),this.back);this.texts.push({text,matrix:page,width:Math.abs(len)*(up?Math.hypot(one[2],one[3]):Math.hypot(one[0],one[1]))})}
 lineOf(from,s){const x=s.size*s.tz||1,y=s.size||1;return [from[0]/x,from[1]/x,from[2]/y,from[3]/y,0,0]}
 glyph(f,g,m){if(f.type3)return this.s.tr===3?null:this.type3(f,g,m);const mode=this.s.tr&3,fill=mode===0||mode===2,stroke=mode===1||mode===2,clip=this.s.tr>3;if(mode===3&&!clip)return;
  if(!f.face)return this.sysGlyph(f,g,m,fill,stroke);
  f.paths=f.paths||new Map();let e=f.paths.get(g.gid);if(e)this.doc.again(e.said);else{const {r,said}=this.doc.hear(()=>pdfTry(()=>f.face.glyph(g.gid),[])),cmd=r||[];if(cmd.length){const p=this.makePath(),b=[Infinity,Infinity,-Infinity,-Infinity];pdfTrace(p,cmd,null,b);e={p,cmd,b,said}}else e={p:null,said};f.paths.set(g.gid,e)}
  if(!e.p)return;const t=pdfMul(f.face.matrix,m),box=pdfBounds(t,e.b);if(clip){this.tclip=this.tclip||{p:this.makePath(),b:[Infinity,Infinity,-Infinity,-Infinity]};pdfTrace(this.tclip.p,e.cmd,t,this.tclip.b)}
  if(fill){const r=this.fillPath(e.p,'nonzero',t,box);if(r&&stroke)return r.then(()=>this.strokeGlyph(e.p,t,box));if(r)return r}if(stroke)return this.strokeGlyph(e.p,t,box)}
 strokeGlyph(p,t,box){return this.strokePath(p,t,this.s.lw*pdfScaleOf(this.s.m)/pdfScaleOf(t),box)}
 // Un font non incorporato: la lettera di sistema, stretta o allargata fino alla larghezza scritta nel PDF.
 sysGlyph(f,g,m,fill,stroke){const t=g.text;if(!t||!t.trim())return;const s=this.s,y=f.css,bad=fill&&s.fill.pattern?'fill':stroke&&s.stroke.pattern?'stroke':'';if(bad)return this.shaped(bad,pdfBounds(m,[-.5,-.5,1.5,1.3]),bad==='fill'?s.ca:s.CA,()=>this.sysGlyph(f,g,m,fill,stroke));if(s.smask&&!this.soft)this.openSoft();const c=this.c;c.font=`${y.style} ${y.weight} 100px ${y.family}`;const w=c.measureText(t).width,want=g.width/10,k=w>0&&want>0?pdfClamp(want/w,.3,2):1;const at=pdfMul([k/100,0,0,-.01,0,0],m);
  if(fill&&!s.fill.none){this.brush(at,s.ca);c.fillStyle=s.fill.css;c.fillText(t,0,0)}if(stroke&&!s.stroke.none){this.brush(at,s.CA);this.pen(s.lw*pdfScaleOf(s.m)/pdfScaleOf(m)*100);c.strokeStyle=s.stroke.css;c.strokeText(t,0,0)}}
 async type3(f,g,m){const t=f.type3,st=await this.doc.get(t.procs.get(g.name));if(!(st instanceof PdfStream)){if(g.name)this.warn('glifo-mancante',g.name);return}t.bytes=t.bytes||new Map();let b=t.bytes.get(st);if(!b){b=await this.doc.stream(st);t.bytes.set(st,b)}const res=t.resources||this.res;
  await this.inside(st,async()=>{const s=this.s;s.m=pdfMul(t.matrix,m);s.stroke=s.fill;s.lw=1;s.dash=[];s.tr=0;s.tc=s.tw=s.ts=0;s.tz=1;this.inGlyph=(this.inGlyph||0)+1;const had=this.texts.length;try{await this.run(b,res)}finally{this.inGlyph--;this.texts.length=had}})}
 endText(){const t=this.tclip;if(!t)return;this.tclip=null;this.clipTo(t.p,'nonzero',[1,0,0,1,0,0],t.b)}

 // Oggetti esterni.
 async object(name){const o=await this.resource('XObject',name);if(!(o instanceof PdfStream)||this.off||o.dict.has('OC')&&await this.unseen(await this.doc.key(o,'OC')))return;const t=(await this.doc.key(o,'Subtype'))?.name;if(t==='Form'||!t&&o.dict.has('BBox'))return this.form(o);if(t==='Image')return this.image(o);this.warn('oggetto-sconosciuto',t)}
 async form(o){const doc=this.doc;await this.inside(o,async()=>{const s=this.s,m=pdfMatrix(await doc.list(await doc.key(o,'Matrix'))),b=await doc.box(await doc.key(o,'BBox')),r=await doc.key(o,'Resources'),g=await doc.key(o,'Group'),res=r instanceof PdfDict?r:this.res;if(m)s.m=pdfMul(m,s.m);this.base=s.m;
   if(b){const p=this.makePath();p.rect(b[0],b[1],b[2]-b[0],b[3]-b[1]);this.clipTo(p,'nonzero',s.m,pdfBounds(s.m,b))}
   if(await doc.key(g,'K')===true)this.warn('gruppo-knockout');const go=async()=>this.run(await doc.stream(o),res);if(!pdfIsName(await doc.key(g,'S'),'Transparency'))return go();
   if(s.ca===1&&s.bm==='source-over'&&!s.smask&&await doc.key(g,'I')===true&&await this.blends(res))return this.group(s.box,go,1,'source-over');return this.layered(s.box,s.ca,go)})}
 // Un gruppo isolato costa un foglio: serve solo se dentro qualcosa si fonde con ciò che c'è sotto.
 // safe sono le fusioni che danno lo stesso risultato sul bianco e sul vuoto. Si guarda anche nei form richiamati.
 async blends(res,safe=/^(Normal|Compatible)$/,seen=new Set()){const doc=this.doc,d=await doc.key(res,'ExtGState'),x=await doc.key(res,'XObject');if(seen.has(res)||seen.size>200)return false;seen.add(res);
  if(d instanceof PdfDict)for(const k of d.map.keys()){const b=await doc.key(await doc.key(d,k),'BM');if(b&&!safe.test(b.name))return true}
  if(x instanceof PdfDict)for(const k of x.map.keys()){const o=await doc.key(x,k);if(pdfIsName(await doc.key(o,'Subtype'),'Form')&&await this.blends(await doc.key(o,'Resources'),safe,seen))return true}return false}
 async extState(name){const doc=this.doc,d=await this.resource('ExtGState',name);if(!(d instanceof PdfDict))return;this.flush();const s=this.s,num=async(k,to)=>{const v=await doc.key(d,k);if(typeof v==='number')s[to]=v};
  await num('LW','lw');await num('LC','cap');await num('LJ','join');await num('ML','miter');await num('ca','ca');await num('CA','CA');s.ca=pdfClamp(s.ca,0,1);s.CA=pdfClamp(s.CA,0,1);if(d.has('D'))PDF_OPS.d[1](this,await doc.list(d.get('D')));
  const f=await doc.list(d.get('Font'));if(f[0] instanceof PdfDict){s.font=await this.fontOf(f[0]);s.size=Number(f[1])||0}if(await doc.key(d,'OP')===true||await doc.key(d,'op')===true)this.warn('sovrastampa');
  if(d.has('BM')){const v=await doc.get(d.get('BM')),n=(Array.isArray(v)?await doc.list(v):[v]).map(x=>PDF_BLEND[x?.name]).find(Boolean);if(!n)this.warn('fusione-sconosciuta');s.bm=n||'source-over'}
  if(d.has('SMask')){const v=await doc.get(d.get('SMask'));s.smask=v instanceof PdfDict?await this.softMask(v):null}}
 // Una maschera diventa un foglio con la sola opacità, preso dalla luminosità o dall'alfa di un form.
 async softMask(d){const doc=this.doc,g=await doc.key(d,'G'),b=this.whole(this.s.box);if(!(g instanceof PdfStream)||!b)return null;const lum=!pdfIsName(await doc.key(d,'S'),'Alpha'),cv=this.makeCanvas(b.w,b.h),c=cv.getContext('2d',{willReadFrequently:true}),tr=d.has('TR')?await pdfFunction(doc,d.get('TR')):null;
  if(lum){const bc=(await doc.list(d.get('BC'))).map(Number),gr=await doc.key(g,'Group'),cs=gr instanceof PdfDict&&gr.has('CS')?await pdfColorSpace(doc,gr.get('CS'),await doc.key(g,'Resources')):pdfByCount(bc.length);c.fillStyle=pdfCss(cs&&bc.length>=cs.n&&bc.length?cs.rgb(bc):[0,0,0]);c.fillRect(0,0,b.w,b.h)}
  await this.child(c,b.x,b.y,this.s.m,[b.x,b.y,b.x+b.w,b.y+b.h],p=>p.form(g));const im=c.getImageData(0,0,b.w,b.h),q=im.data,t=tr?Uint8ClampedArray.from({length:256},(_,i)=>tr([i/255])[0]*255):null;
  for(let i=0;i<q.length;i+=4){const v=lum?Math.round(q[i]*.3+q[i+1]*.59+q[i+2]*.11):q[i+3];q[i+3]=t?t[v]:v}c.putImageData(im,0,0);return {cv,x:b.x,y:b.y}}

 // Livelli (contenuti facoltativi): quelli spenti all'apertura non si disegnano.
 async mark(o){const d=o instanceof PdfName?await this.doc.key(await this.doc.key(this.res,'Properties'),o.name):o,off=d instanceof PdfDict&&await this.unseen(d);this.marks.push(off);if(off)this.off++}
 unmark(){if(this.marks.pop())this.off--}
 async unseen(d){const doc=this.doc;if(!(d instanceof PdfDict))return false;if(!doc.layers)doc.layers=(async()=>{const o=await doc.key(await doc.get(doc.trailer.get('Root')),'OCProperties'),c=await doc.key(o,'D'),all=await doc.list(await doc.key(o,'OCGs')),off=new Set(pdfIsName(await doc.key(c,'BaseState'),'OFF')?all:[]);for(const x of await doc.list(await doc.key(c,'ON')))off.delete(x);for(const x of await doc.list(await doc.key(c,'OFF')))off.add(x);return off})();
  const off=await doc.layers;if(!pdfIsName(d.get('Type'),'OCMD'))return off.has(d);const g=await doc.get(d.get('OCGs')),l=(Array.isArray(g)?await doc.list(g):[g]).filter(x=>x instanceof PdfDict),p=(await doc.key(d,'P'))?.name;if(!l.length)return false;const n=l.filter(x=>off.has(x)).length;return p==='AllOn'?n>0:p==='AnyOff'?n===0:p==='AllOff'?n<l.length:n===l.length}
 // Immagini: occupano il quadrato da 0 a 1 della matrice corrente. Quelle non mostrabili lasciano un riquadro grigio.
 async image(o){const s=this.s,doc=this.doc;if(this.off)return;const mask=await doc.key(o,'ImageMask','IM')===true;if(mask?s.fill.none:this.mono)return;if(mask&&s.fill.pattern){const p=await this.picture(o,mask);return p?this.shaped('fill',pdfBounds(s.m,[0,0,1,1]),s.ca,()=>this.stick(p,true)):undefined}
  const im=await this.picture(o,mask);if(!im){this.brush(s.m,s.ca);const c=this.c;c.fillStyle='rgb(230,230,230)';c.fillRect(0,0,1,1);return}this.stick(im,await doc.key(o,'Interpolate','I')===true)}
 stick(im,smooth){const s=this.s,m=pdfSnap(s.m),up=Math.min(Math.hypot(m[0],m[1])/im.w,Math.hypot(m[2],m[3])/im.h);this.brush(pdfMul([1/im.w,0,0,-1/im.h,0,1],m),s.ca);const c=this.c;c.imageSmoothingEnabled=up<2||smooth;c.imageSmoothingQuality='high';c.drawImage(im.bitmap,0,0)}
 // Le immagini ripetute nella pagina (loghi, sfondi) si preparano una volta sola, finché stanno in memoria.
 async picture(o,mask){const all=this.pictures=this.pictures||new Map(),css=mask?this.s.fill.css:'';let e=all.get(o);if(e&&e.css===css)return e.im;const im=await pdfImage(this.doc,o,this.res,{makeCanvas:this.makeCanvas,ink:mask?css.match(/\d+/g).map(Number):undefined,pause:()=>this.pause()});if(im)im.bitmap=pdfSurface(im,this.makeCanvas),im.rgba=null;
  all.delete(o);all.set(o,{css,im});let sum=0;for(const x of all.values())sum+=x.im?x.im.w*x.im.h:0;for(const [k,x] of all){if(sum<=32e6||k===o)break;sum-=x.im?x.im.w*x.im.h:0;all.delete(k)}return im}
 // Immagine scritta nei contenuti: BI voci ID dati EI. Senza filtri la lunghezza si calcola; altrimenti EI vale solo se dopo ci sono comandi credibili.
 async inline(){const lx=this.lx,b=lx.b,m=new Map();for(;;){const k=lx.next();if(k===PDF_EOF)return;if(k instanceof PdfOp){if(k.op==='ID')break;continue}if(!(k instanceof PdfName))continue;const v=lx.next();if(v instanceof PdfOp){if(v.op==='ID')break;continue}m.set(k.name,v)}
  let s=lx.pos;if(b[s]===13&&b[s+1]===10)s+=2;else if(PDF_CH[b[s]]===1)s++;const d=new PdfDict(m),get=(...k)=>this.doc.key(d,...k),ei=p=>b[p]===69&&b[p+1]===73&&(p+2>=b.length||PDF_CH[b[p+2]]&3);let end=-1,next=-1;
  if(!m.has('Filter')&&!m.has('F')){const mask=await get('ImageMask','IM')===true,cs=mask?PDF_GRAY:await pdfColorSpace(this.doc,m.get('ColorSpace')??m.get('CS')??null,this.res),n=(cs?.n||1)*(mask?1:await get('BitsPerComponent','BPC')||8),size=Math.ceil((await get('Width','W')||0)*n/8)*(await get('Height','H')||0);let p=s+size;while(PDF_CH[b[p]]===1)p++;if(ei(p)){end=s+size;next=p+2}}
  if(end<0)for(let p=b.indexOf(69,s);p>=0;p=b.indexOf(69,p+1))if(ei(p)&&this.credible(b,p+2)){end=p>s&&PDF_CH[b[p-1]]===1?p-1:p;next=p+2;break}
  if(end<0){this.warn('immagine-incompleta');end=next=b.length}lx.pos=next;return this.image(new PdfStream(d,b.subarray(s,end)))}
 credible(b,p){const lx=new PdfLexer(b.subarray(p,p+1000));try{for(let i=0;i<12;i++){const o=lx.next();if(o===PDF_EOF)return true;if(o instanceof PdfOp)return !!(PDF_OPS[o.op]||pdfSplitOps(o.op))}}catch(e){}return false}
}
// Le immagini dritte si appoggiano ai punti interi dello schermo: così le strisce di una scansione non lasciano fessure.
function pdfSnap(m){const flat=Math.abs(m[1])<1e-6&&Math.abs(m[2])<1e-6,side=Math.abs(m[0])<1e-6&&Math.abs(m[3])<1e-6;if(!flat&&!side)return m;const b=pdfBounds(m,[0,0,1,1]),x0=Math.round(b[0]),y0=Math.round(b[1]),x1=Math.max(x0+1,Math.round(b[2])),y1=Math.max(y0+1,Math.round(b[3])),ax=(v)=>v>0?[x1-x0,x0]:[x0-x1,x1],ay=v=>v>0?[y1-y0,y0]:[y0-y1,y1];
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
function pdfTriangle(px,w,h,{v:[a,b,c],ramp}){const [ax,ay]=a.p,[bx,by]=b.p,[cx,cy]=c.p,d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(!d||!Number.isFinite(d))return;const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const X=x+.5-cx,Y=y+.5-cy,p=((by-cy)*X+(cx-bx)*Y)/d,q=((cy-ay)*X+(ax-cx)*Y)/d,r=1-p-q;if(p<-1e-6||q<-1e-6||r<-1e-6)continue;const i=(y*w+x)*4;let o;if(ramp)o=ramp.c[pdfClamp(Math.round((p*a.c[0]+q*b.c[0]+r*c.c[0]-ramp.a)*ramp.k),0,255)];else o=[0,1,2].map(k=>p*a.c[k]+q*b.c[k]+r*c.c[k]);px[i]=o[0];px[i+1]=o[1];px[i+2]=o[2];px[i+3]=255}}
// Comandi: numero di argomenti, funzione, e 1 se non sono tutti numeri (2: se ne accettano quanti ce ne sono).
const PDF_OPS={__proto__:null,q:[0,p=>p.save()],Q:[0,p=>p.restore()],cm:[6,(p,a)=>{const m=pdfMul(a,p.s.m);if(m.every(Number.isFinite))p.s.m=m}],
 w:[1,(p,a)=>{p.s.lw=a[0]}],J:[1,(p,a)=>{p.s.cap=a[0]}],j:[1,(p,a)=>{p.s.join=a[0]}],M:[1,(p,a)=>{p.s.miter=a[0]}],i:[1,()=>{}],ri:[1,()=>{},1],gs:[1,(p,a)=>p.extState(a[0]?.name),1],
 d:[2,(p,a)=>{const l=(Array.isArray(a[0])?a[0]:[]).filter(x=>Number.isFinite(x)&&x>=0);p.s.dash=l.some(x=>x>0)?l:[];p.s.phase=Number.isFinite(a[1])?a[1]:0},1],
 m:[2,(p,a)=>p.move(a[0],a[1])],l:[2,(p,a)=>p.line(a[0],a[1])],c:[6,(p,a)=>p.curve(...a)],v:[4,(p,a)=>p.curve(p.cx,p.cy,...a)],y:[4,(p,a)=>p.curve(a[0],a[1],a[2],a[3],a[2],a[3])],re:[4,(p,a)=>p.rect(...a)],h:[0,p=>p.close()],
 S:[0,p=>p.paint('',1)],s:[0,p=>{p.close();return p.paint('',1)}],f:[0,p=>p.paint('nonzero')],F:[0,p=>p.paint('nonzero')],'f*':[0,p=>p.paint('evenodd')],B:[0,p=>p.paint('nonzero',1)],'B*':[0,p=>p.paint('evenodd',1)],b:[0,p=>{p.close();return p.paint('nonzero',1)}],'b*':[0,p=>{p.close();return p.paint('evenodd',1)}],n:[0,p=>p.paint('')],
 W:[0,p=>{p.clipRule='nonzero'}],'W*':[0,p=>{p.clipRule='evenodd'}],
 g:[1,(p,a)=>p.device('fill',PDF_GRAY,a)],G:[1,(p,a)=>p.device('stroke',PDF_GRAY,a)],rg:[3,(p,a)=>p.device('fill',PDF_RGB,a)],RG:[3,(p,a)=>p.device('stroke',PDF_RGB,a)],k:[4,(p,a)=>p.device('fill',PDF_CMYK,a)],K:[4,(p,a)=>p.device('stroke',PDF_CMYK,a)],
 cs:[1,(p,a)=>p.space('fill',a[0]),1],CS:[1,(p,a)=>p.space('stroke',a[0]),1],sc:[1,(p,a)=>p.color('fill',a),2],scn:[1,(p,a)=>p.color('fill',a),2],SC:[1,(p,a)=>p.color('stroke',a),2],SCN:[1,(p,a)=>p.color('stroke',a),2],
 BT:[0,p=>{p.tm=p.lm=[1,0,0,1,0,0]}],ET:[0,p=>p.endText()],Tc:[1,(p,a)=>{p.s.tc=a[0]}],Tw:[1,(p,a)=>{p.s.tw=a[0]}],Tz:[1,(p,a)=>{p.s.tz=a[0]/100}],TL:[1,(p,a)=>{p.s.tl=a[0]}],Ts:[1,(p,a)=>{p.s.ts=a[0]}],Tr:[1,(p,a)=>{p.s.tr=a[0]>=0&&a[0]<8?a[0]|0:0}],
 Tf:[2,(p,a)=>p.setFont(a[0]?.name,Number(a[1])||0),1],Td:[2,(p,a)=>p.textMove(a[0],a[1])],TD:[2,(p,a)=>{p.s.tl=-a[1];p.textMove(a[0],a[1])}],Tm:[6,(p,a)=>{p.tm=p.lm=a.slice()}],'T*':[0,p=>p.textMove(0,-p.s.tl)],
 Tj:[1,(p,a)=>p.show(a),1],TJ:[1,(p,a)=>p.show(Array.isArray(a[0])?a[0]:a),1],"'":[1,(p,a)=>{p.textMove(0,-p.s.tl);return p.show(a)},1],'"':[3,(p,a)=>{p.s.tw=Number(a[0])||0;p.s.tc=Number(a[1])||0;p.textMove(0,-p.s.tl);return p.show([a[2]])},1],
 d0:[2,()=>{}],d1:[6,p=>{if(p.inGlyph)p.mono=true}],Do:[1,(p,a)=>p.object(a[0]?.name),1],BI:[0,p=>p.inline()],EI:[0,()=>{}],
 BX:[0,p=>{p.compat++}],EX:[0,p=>{p.compat=Math.max(0,p.compat-1)}],sh:[1,async(p,a)=>{if(p.off)return;const o=await p.resource('Shading',a[0]?.name);if(o)await p.shade(o,p.s.m,p.s.box,false)},1],BMC:[1,p=>{p.marks.push(false)},1],BDC:[2,(p,a)=>pdfIsName(a[0],'OC')?p.mark(a[1]):void p.marks.push(false),1],EMC:[0,p=>p.unmark()],MP:[1,()=>{},1],DP:[2,()=>{},1]};
// Operatori scritti attaccati («refQ»): si dividono solo se tutta la parola è fatta di operatori noti.
function pdfSplitOps(w){if(w.length>12)return null;for(let n=Math.min(3,w.length-1);n>0;n--){const a=w.slice(0,n);if(!Object.hasOwn(PDF_OPS,a))continue;const r=w.slice(n);if(Object.hasOwn(PDF_OPS,r))return [a,r];const b=pdfSplitOps(r);if(b)return [a,...b]}return null}

// Disegna una pagina su un canvas grande come pdfViewport(page,scale). Le pagine di un documento si disegnano una alla volta.
// Restituisce gli avvisi della pagina e i testi nell'ordine di disegno, con matrice e larghezza in punti della pagina.
async function pdfRender(doc,page,ctx,{scale=1,signal=null,makePath=()=>new Path2D(),makeCanvas=pdfCanvas,yieldMs=12}={}){const turn=doc.drawing;let free;doc.drawing=new Promise(r=>free=r);await turn;doc.used=0;
 const n=doc.pages.indexOf(page),view=pdfViewport(page,scale),w=Math.ceil(view.w),h=Math.ceil(view.h),p=new PdfPainter(doc,ctx,{signal,makePath,makeCanvas,yieldMs});doc.page=n;ctx.save();
 try{await p.pause();if(view.scale<scale*.999)doc.warn('pagina-ridotta');p.back=pdfInverse(view.matrix);p.start(view.matrix,[0,0,w,h]);ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.fillStyle='rgb(255,255,255)';ctx.fillRect(0,0,w,h);
  const kinds=await Promise.all((await doc.list(page.dict.get('Annots'))).map(a=>doc.key(a,'Subtype')));if(kinds.some(k=>k&&!/^(Link|Popup)$/.test(k.name)))doc.warn('annotazioni');
  // I contenuti sono uno o più flussi: insieme fanno un testo solo, e un comando può cominciare in uno e finire nell'altro.
  const c=await doc.get(page.dict.get('Contents')),sink=new PdfSink(Math.min(doc.limits.stream,64e6));for(const x of Array.isArray(c)?c:[c]){const st=await doc.get(x);if(st instanceof PdfStream)sink.add(await doc.stream(st));else if(x!=null)doc.warn('contenuto-mancante');sink.put(10)}if(sink.full)doc.warn('flusso-troppo-grande');
  // La pagina è un gruppo isolato: le fusioni non devono vedere il foglio bianco.
  const go=()=>p.run(sink.bytes(),page.resources);await (await p.blends(page.resources,/^(Normal|Compatible|Multiply|Darken)$/)?p.group(p.s.box,go,1,'source-over'):go())}
 catch(e){if(e!==PDF_STOP)throw e}
 finally{p.extra=0;p.floor=0;p.flush();while(p.stack.length)p.restore();ctx.restore();doc.page=null;free()}
 return {warnings:doc.warnings.filter(x=>x.page===n),texts:p.texts}}
