// Motore PDF, colore: spazi del PDF, profili ICC (ICC.1) e conversione veloce dei campioni delle immagini.
// Uno spazio ha n componenti, initial il colore di partenza e rgb(componenti) -> [r,g,b] da 0 a 255.
const pdfByte=v=>v>0?v<1?v*255:255:0;
// I sedici angoli della quadricromia in sRGB, misurati su inchiostri da stampa; in mezzo si interpola. Il nero è nero pieno. Gli otto senza nero:
// bianco 255 255 255, C 0 174 239, M 236 0 140, CM 46 49 146, Y 255 242 0, CY 0 166 81, MY 237 28 36, CMY 55 52 53.
function pdfCmyk(v){let c=v[0],m=v[1],y=v[2],k=v[3];c=c>0?c<1?c:1:0;m=m>0?m<1?m:1:0;y=y>0?y<1?y:1:0;k=1-(k>0?k<1?k:1:0);
 let a=255-255*c,b=236-190*c,d=255-255*c,e=237-182*c,p=a+(b-a)*m;const r=(p+(d+(e-d)*m-p)*y)*k;a=255-81*c;b=49*c;d=242-76*c;e=28+24*c;p=a+(b-a)*m;const g=(p+(d+(e-d)*m-p)*y)*k;a=255-16*c;b=140+6*c;d=81*c;e=36+17*c;p=a+(b-a)*m;return [r,g,(p+(d+(e-d)*m-p)*y)*k]}
const PDF_GRAY={name:'Gray',n:1,initial:[0],rgb:v=>{const g=pdfByte(v[0]);return [g,g,g]}},PDF_RGB={name:'RGB',n:3,initial:[0,0,0],rgb:v=>[pdfByte(v[0]),pdfByte(v[1]),pdfByte(v[2])]},PDF_CMYK={name:'CMYK',n:4,initial:[0,0,0,1],rgb:pdfCmyk};
const PDF_DEVICE={__proto__:null,DeviceGray:PDF_GRAY,G:PDF_GRAY,CalGray:PDF_GRAY,DeviceRGB:PDF_RGB,RGB:PDF_RGB,CalRGB:PDF_RGB,DeviceCMYK:PDF_CMYK,CMYK:PDF_CMYK,CalCMYK:PDF_CMYK},PDF_DEFAULTS={__proto__:null,Gray:'DefaultGray',RGB:'DefaultRGB',CMYK:'DefaultCMYK'};
const pdfByCount=(n,doc)=>n===1?PDF_GRAY:n===3?PDF_RGB:n===4?doc?.cmyk||PDF_CMYK:null;
// XYZ con bianco D50 (quello dei profili) -> sRGB. La curva finale si legge da una tabella: il calcolo della potenza costa troppo.
const PDF_GAMMA=Float32Array.from({length:4097},(_,i)=>{const v=i/4096;return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)});
const PDF_GAMMA8=Uint8ClampedArray.from({length:16384},(_,i)=>{const v=(i+.5)/16384;return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)});
const pdfSrgb=v=>{if(!(v>0))return 0;if(v>=1)return 255;if(v<.02)return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);v*=4096;const i=v|0;return PDF_GAMMA[i]+(PDF_GAMMA[i+1]-PDF_GAMMA[i])*(v-i)};
const pdfXyzLin=(x,y,z)=>[3.1338561*x-1.6168667*y-.4906146*z,-.9787684*x+1.9161415*y+.033454*z,.0719453*x-.2289914*y+1.4052427*z],pdfXyz=(x,y,z)=>{const c=pdfXyzLin(x,y,z);return [pdfSrgb(c[0]),pdfSrgb(c[1]),pdfSrgb(c[2])]};
// Spazi fatti di tre curve e una matrice: m porta i valori lineari in sRGB lineare, una colonna per componente.
const pdfLinear=(name,c,m)=>({name,n:3,initial:[0,0,0],lin:{c,m},rgb:v=>{const x=c[0](v[0]),y=c[1](v[1]),z=c[2](v[2]);return [0,1,2].map(i=>pdfSrgb(m[0][i]*x+m[1][i]*y+m[2][i]*z))}});
const pdfLabXyz=(L,a,b)=>{const g=t=>t>6/29?t*t*t:(t-4/29)*108/841,l=(L+16)/116;return pdfXyz(.9642*g(l+a/500),g(l),.8249*g(l-b/200))};
function pdfLab(range){return {name:'Lab',n:3,initial:[0,0,0],range:[0,100,...range],rgb:v=>pdfLabXyz(pdfClamp(v[0],0,100),pdfClamp(v[1],range[0],range[1]),pdfClamp(v[2],range[2],range[3]))}}
// Spazi calibrati: gamma e matrice scritti nel PDF. Il bianco dichiarato diventa il bianco dello schermo (adattamento di Bradford).
function pdfCal(n,w,g,m){if(!(w.length===3&&w.every(v=>v>0)))w=[.9505,1,1.089];const B=[.8951,.2664,-.1614,-.7502,1.7135,.0367,.0389,-.0685,1.0296],I=[.9869929,-.1470543,.1599627,.4323053,.5183603,.0492912,-.0085287,.0400428,.9684867],by=(M,x,y,z)=>[M[0]*x+M[1]*y+M[2]*z,M[3]*x+M[4]*y+M[5]*z,M[6]*x+M[7]*y+M[8]*z],f=by(B,...w),t=by(B,.9642,1,.8249),p=v=>v>0?v<1?v:1:0;
 if(n===1){const G=g[0]>0?g[0]:1;return {name:'CalGray',n:1,initial:[0],rgb:v=>{const y=pdfSrgb(p(v[0])**G);return [y,y,y]}}}
 if(g.length!==3||!g.every(v=>v>0))g=[1,1,1];if(m.length!==9)m=[1,0,0,0,1,0,0,0,1];
 return pdfLinear('CalRGB',g.map(e=>v=>p(v)**e),[0,3,6].map(k=>{const q=by(B,m[k],m[k+1],m[k+2]);return pdfXyzLin(...by(I,q[0]*t[0]/f[0],q[1]*t[1]/f[1],q[2]*t[2]/f[2]))}))}
// Uno spazio a tre componenti che dà gli stessi colori di sRGB si sostituisce con sRGB, che non richiede conti.
function pdfPlain(cs){if(cs?.n!==3)return cs;for(let i=0;i<125;i++){const v=[i%5/4,(i/5|0)%5/4,(i/25|0)/4],c=cs.rgb(v);for(let k=0;k<3;k++)if(Math.abs(c[k]-v[k]*255)>2.5)return cs}return PDF_RGB}

// Profili ICC: curve e matrice, oppure tabelle (mft1, mft2, mAB), versione 2 e 4. null se il profilo non si capisce o ha un altro numero di componenti.
function pdfIcc(b,n){try{const u16=p=>b[p]<<8|b[p+1],u32=p=>u16(p)*65536+u16(p+2),s15=p=>(b[p]<<24|b[p+1]<<16|b[p+2]<<8|b[p+3])/65536,name=p=>pdfLatin(b,p,p+4),tags=new Map(),kind=name(16),pcs=name(20),N={'GRAY':1,'RGB ':3,'CMYK':4,'Lab ':3}[kind];
 if(b.length<132||name(36)!=='acsp'||N!==n||pcs!=='XYZ '&&pcs!=='Lab ')return null;for(let i=0,c=Math.min(u32(128),200);i<c;i++){const p=132+i*12;tags.set(name(p),u32(p+4))}
 const size=p=>{const t=name(p);return t==='curv'?12+u32(p+8)*2:12+[4,12,16,20,28][u16(p+8)]},curve=p=>{const t=name(p);if(t==='curv'){const c=u32(p+8);if(!c)return x=>x;if(c===1){const g=u16(p+12)/256;return x=>x**g}if(p+12+c*2>b.length)throw 0;const a=Float32Array.from({length:c},(_,i)=>u16(p+12+i*2)/65535);return x=>{x*=c-1;const i=Math.min(x|0,c-2);return a[i]+(a[i+1]-a[i])*(x-i)}}
  if(t!=='para')throw 0;const f=u16(p+8),v=[0,1,2,3,4,5,6].map(i=>s15(p+12+i*4)),[g,A,B,C,D,E,F]=v,w=x=>(x>0?x:0)**g;return f===0?w:f===1?x=>x>=-B/A?w(A*x+B):0:f===2?x=>x>=-B/A?w(A*x+B)+C:C:f===3?x=>x>=D?w(A*x+B):C*x:x=>x>=D?w(A*x+B)+E:C*x+F};
 const c1=v=>v>0?v<1?v:1:0,table=(g,o,at,two)=>{let len=o;const st=Array(n);for(let i=n-1;i>=0;i--){st[i]=len;len*=g[i]}if(!(len>0&&len<4e7)||at+len*(two?2:1)>b.length||g.some(x=>x<1))throw 0;const T=new Float32Array(len);for(let i=0;i<len;i++)T[i]=two?u16(at+2*i)/65535:b[at+i]/255;
  return v=>{const out=[0,0,0],f=[],lo=[];for(let i=0;i<n;i++){const x=c1(v[i])*(g[i]-1),k=Math.min(x|0,Math.max(0,g[i]-2));lo.push(k);f.push(x-k)}for(let m=0;m<1<<n;m++){let w=1,q=0;for(let i=0;i<n&&w;i++){const h=m>>i&1;w*=h?f[i]:1-f[i];q+=(lo[i]+h)*st[i]}if(w)for(let k=0;k<3;k++)out[k]+=w*T[q+k]}return out}};
 const lut=tags.get('A2B1')??tags.get('A2B0');let to=null;
 if(lut!==undefined){const t=name(lut);if((t==='mft1'||t==='mft2')&&b[lut+8]===n&&b[lut+9]===3){const two=t==='mft2',g=b[lut+10],a=two?u16(lut+48):256,z=two?u16(lut+50):256,s=two?2:1;let p=lut+(two?52:48);const tab=c=>{const T=Float32Array.from({length:c},(_,i)=>two?u16(p+2*i)/65535:b[p+i]/255);p+=c*s;return x=>{x=c1(x)*(c-1);const i=Math.min(x|0,c-2);return T[i]+(T[i+1]-T[i])*(x-i)}};if(a<2||z<2||a>4096||z>4096)throw 0;
   const I=Array.from({length:n},()=>tab(a)),G=table(Array(n).fill(g),3,p,two);p+=g**n*3*s;const O=[0,1,2].map(()=>tab(z)),lab=pcs==='Lab ',k=two?65535/65280:1;to=v=>{const o=G(I.map((f,i)=>f(v[i])));for(let i=0;i<3;i++)o[i]=O[i](o[i]);return lab?pdfLabXyz(o[0]*100*k,o[1]*255*k-128,o[2]*255*k-128):pdfXyz(o[0]*65535/32768,o[1]*65535/32768,o[2]*65535/32768)}}
  else if(t==='mAB '&&b[lut+8]===n&&b[lut+9]===3){const at=i=>{const o=u32(lut+12+i*4);return o?lut+o:0},row=(p,c)=>p&&Array.from({length:c},()=>{const f=curve(p);p+=size(p)+3&~3;return f}),B=row(at(0),3),X=at(1),M=row(at(2),3),Cp=at(3),A=row(at(4),n),G=Cp?table([...b.subarray(Cp,Cp+n)],3,Cp+20,b[Cp+16]===2):null,m=X?Array.from({length:12},(_,i)=>s15(X+i*4)):null;if(!G&&n!==3)throw 0;
   to=v=>{let o=A?A.map((f,i)=>f(c1(v[i]))):v;if(G)o=G(o);if(M)o=M.map((f,i)=>f(c1(o[i])));if(m)o=[0,1,2].map(i=>m[i*3]*o[0]+m[i*3+1]*o[1]+m[i*3+2]*o[2]+m[9+i]);if(B)o=B.map((f,i)=>f(c1(o[i])));return pcs==='Lab '?pdfLabXyz(o[0]*100,o[1]*255-128,o[2]*255-128):pdfXyz(o[0]*65535/32768,o[1]*65535/32768,o[2]*65535/32768)}}}
 if(!to&&n===3&&kind==='RGB '&&tags.has('rXYZ')){const c=['r','g','b'].map(k=>curve(tags.get(k+'TRC'))),m=['r','g','b'].map(k=>[0,1,2].map(i=>s15(tags.get(k+'XYZ')+8+i*4)));const cs=pdfLinear('ICC',c.map(f=>v=>f(c1(v))),m.map(v=>pdfXyzLin(...v)));return cs.rgb([0,0,0]).concat(cs.rgb([.5,.5,.5])).every(Number.isFinite)?pdfPlain(cs):null}
 if(!to&&n===1&&tags.has('kTRC')){const c=curve(tags.get('kTRC')),lab=pcs==='Lab ';to=v=>{const y=c(c1(v[0]));if(lab)return pdfLabXyz(y*100,0,0);const g=pdfSrgb(y);return [g,g,g]}}
 if(!to)return null;const memo=new Map(),cs={name:'ICC',n,initial:n===4?[0,0,0,1]:Array(n).fill(0),lab:kind==='Lab ',rgb:v=>{const k=v.join();let c=memo.get(k);if(!c){c=to(kind==='Lab '?[v[0]/100,(v[1]+128)/255,(v[2]+128)/255]:v);if(memo.size>5000)memo.clear();memo.set(k,c)}return c}};if(kind==='Lab ')cs.range=[0,100,-128,127,-128,127];
 if(!cs.rgb(cs.initial).every(Number.isFinite)||!cs.rgb(Array(n).fill(.5)).every(Number.isFinite))return null;return kind==='Lab '?cs:pdfPlain(cs)}catch(e){return null}}
// Il profilo della stampa a cui il documento è destinato dice come si vede la quadricromia senza profilo proprio.
async function pdfOutput(doc){if(doc.cmyk!==undefined)return;doc.cmyk=null;try{for(const o of await doc.list(await doc.key(await doc.get(doc.trailer.get('Root')),'OutputIntents'))){const st=await doc.key(o,'DestOutputProfile');if(st instanceof PdfStream&&await doc.key(st,'N')===4){doc.cmyk=pdfIcc(await doc.stream(st),4);if(doc.cmyk)return}}}catch(e){}}

// Lo spazio colore di un oggetto, o null (con avviso) se non si riconosce. res: il dizionario delle risorse in uso.
async function pdfColorSpace(doc,o,res,deep=0){o=await doc.get(o);if(deep>8)return null;
 if(o instanceof PdfName){if(o.name==='Pattern')return {name:'Pattern',n:0,initial:[],base:null,rgb:()=>[0,0,0]};const all=await doc.key(res,'ColorSpace'),named=await doc.key(all,o.name);if(named&&!(named instanceof PdfName&&named.name===o.name))return pdfColorSpace(doc,named,res,deep+1);const d=PDF_DEVICE[o.name];
  if(d){const k=PDF_DEFAULTS[d.name];if(all instanceof PdfDict&&all.has(k)){const c=await doc.get(all.get(k));if(!(c instanceof PdfName)){const s=await pdfColorSpace(doc,c,null,deep+1);if(s?.n===d.n)return s}}return d===PDF_CMYK&&doc.cmyk||d}doc.warn('colore-sconosciuto',o.name);return null}
 if(!Array.isArray(o)){if(o!==null)doc.warn('colore-sconosciuto');return null}
 doc.spaces=doc.spaces||new WeakMap();if(doc.busy.has(o)){doc.warn('colore-sconosciuto');return null}
 // Con colori predefiniti propri della pagina lo stesso spazio può dare altri colori: ha una memoria a parte.
 let memo=doc.spaces;const all=res&&await doc.key(res,'ColorSpace');if(all instanceof PdfDict&&Object.values(PDF_DEFAULTS).some(k=>all.has(k))){memo=doc.apart??=new WeakMap();memo.has(all)||memo.set(all,new WeakMap());memo=memo.get(all)}
 return doc.remember(memo,o,async()=>{doc.busy.add(o);try{return await pdfSpaceOf(doc,o,res,deep)}finally{doc.busy.delete(o)}})}
async function pdfSpaceOf(doc,o,res,deep){const kind=(await doc.get(o[0]))?.name,sub=x=>pdfColorSpace(doc,x,res,deep+1);
 if((kind==='CalGray'||kind==='CalRGB')&&o.length>1){const d=await doc.get(o[1]),l=async k=>pdfList(await doc.key(d,k)).filter(Number.isFinite);return pdfPlain(pdfCal(kind==='CalRGB'?3:1,await l('WhitePoint'),await l('Gamma'),await l('Matrix')))}
 if(o.length===1||PDF_DEVICE[kind])return sub(o[0]);
 if(kind==='Lab'){const r=await doc.list(await doc.key(await doc.get(o[1]),'Range'));return pdfLab(r.length===4&&r.every(Number.isFinite)?r:[-100,100,-100,100])}
 if(kind==='ICCBased'){const st=await doc.get(o[1]),n=await doc.key(st,'N');if(st instanceof PdfStream){const p=await doc.remember(doc.profiles=doc.profiles||new WeakMap(),st,async()=>pdfIcc(await doc.stream(st),n));if(p)return p}const alt=st instanceof PdfStream&&st.dict.has('Alternate')?await sub(st.dict.get('Alternate')):null;doc.warn('profilo-illeggibile');return alt?.n===n?alt:pdfByCount(n,doc)||alt}
 if(kind==='Indexed'||kind==='I'){const base=await sub(o[1])||PDF_GRAY,hi=pdfClamp(await doc.get(o[2])||0,0,255),t=await doc.get(o[3]),b=t instanceof PdfStr?t.bytes:t instanceof PdfStream?await doc.stream(t):new Uint8Array(0),table=[];
  for(let i=0;i<=hi;i++){const c=[];for(let k=0;k<base.n;k++){const v=(b[i*base.n+k]||0)/255,r=base.range;c.push(r?r[2*k]+v*(r[2*k+1]-r[2*k]):v)}table.push((i+1)*base.n<=b.length?base.rgb(c):[0,0,0])}return {name:'Indexed',n:1,initial:[0],table,rgb:v=>table[pdfClamp(Math.floor(v[0])||0,0,hi)]}}
 if(kind==='Separation'||kind==='DeviceN'){const names=kind==='DeviceN'?await doc.list(o[1]):[await doc.get(o[1])],alt=await sub(o[2])||PDF_GRAY,f=await pdfFunction(doc,o[3]),n=Math.max(1,names.length);let last='',memo;
  return {name:kind,n,initial:Array(n).fill(1),none:names.every(x=>pdfIsName(x,'None')),rgb:v=>{const k=String(v);if(k===last&&memo)return memo;last=k;return memo=alt.rgb(f(v))}}}
 if(kind==='Pattern')return {name:'Pattern',n:0,initial:[],base:o[1]!==undefined?await sub(o[1]):null,rgb:()=>[0,0,0]};
 doc.warn('colore-sconosciuto',kind||'');return null}
// Conversione dei campioni di un'immagine a 3 o 4 componenti: una griglia di colori già calcolati, interpolata per tetraedri.
// luts porta ogni byte al valore della sua componente. Restituisce fn(campioni, quanti punti, uscita rgba, posizione).
// st è il passo fra un punto e l'altro dei campioni (di solito quante sono le componenti).
async function pdfGrid(cs,luts,pause=()=>{},st=cs.n){if(cs.lin){const [A,B,C]=luts.map((l,i)=>Float32Array.from(l,cs.lin.c[i])),[a,b,c]=cs.lin.m,G=PDF_GAMMA8;return (r,count,o,p)=>{for(let i=0,e=count*st;i<e;i+=st,p+=4){const x=A[r[i]],y=B[r[i+1]],z=C[r[i+2]],R=a[0]*x+b[0]*y+c[0]*z,g=a[1]*x+b[1]*y+c[1]*z,d=a[2]*x+b[2]*y+c[2]*z;o[p]=R<=0?0:R>=1?255:G[R*16384|0];o[p+1]=g<=0?0:g>=1?255:G[g*16384|0];o[p+2]=d<=0?0:d>=1?255:G[d*16384|0];o[p+3]=255}}}
 const n=cs.n;let G=n===3?33:17;
 // Una funzione lenta si campiona meno fitta: la tabella intera resta intorno ai due secondi.
 const t0=performance.now();for(let i=0;i<48;i++)cs.rgb(Array.from({length:n},(_,k)=>{const l=luts[k];return l[(i*(k*2+5)%48)/47*(l.length-1)|0]}));const each=(performance.now()-t0)/48;while(G>5&&each*G**n>2000)G=(G+1)>>1;const max=luts[0].length-1,T=new Float32Array(G**n*3),val=luts.map(l=>Array.from({length:G},(_,i)=>{const x=i/(G-1)*max,k=Math.min(x|0,max-1);return l[k]+(l[k+1]-l[k])*(x-k)})),v=Array(n).fill(0),ix=Array(n).fill(0);
 for(let i=0;i<T.length;i+=3){if(!(i%192)){const w=pause();if(w)await w}for(let k=0;k<n;k++)v[k]=val[k][ix[k]];const c=cs.rgb(v);T[i]=c[0];T[i+1]=c[1];T[i+2]=c[2];for(let k=n-1;k>=0&&++ix[k]===G;k--)ix[k]=0}
 const lo=new Int32Array(max+1),fr=new Float32Array(max+1);for(let i=0;i<=max;i++){const x=i/max*(G-1),k=Math.min(Math.floor(x),G-2);lo[i]=k;fr[i]=x-k}const C=3,B=G*3,A=G*B,K=G*A,X=n===3?[A,B,C]:[K,A,B];
 return (r,count,o,p)=>{const [a,b,c]=X;let l0=-1,l1=0,l2=0,l3=0;for(let i=0,e=count*st;i<e;i+=st,p+=4){const x=r[i],y=r[i+1],z=r[i+2],w=n===4?r[i+3]:0;if(x===l0&&y===l1&&z===l2&&w===l3){o[p]=o[p-4];o[p+1]=o[p-3];o[p+2]=o[p-2];o[p+3]=255;continue}l0=x;l1=y;l2=z;l3=w;
   const fx=fr[x],fy=fr[y],fz=fr[z];let q=lo[x]*a+lo[y]*b+lo[z]*c+(n===4?lo[w]*C:0),s1,s2,f1,f2,f3;
   if(fx>=fy){if(fy>=fz){s1=a;s2=a+b;f1=fx;f2=fy;f3=fz}else if(fx>=fz){s1=a;s2=a+c;f1=fx;f2=fz;f3=fy}else{s1=c;s2=a+c;f1=fz;f2=fx;f3=fy}}else if(fz>=fy){s1=c;s2=b+c;f1=fz;f2=fy;f3=fx}else if(fz>=fx){s1=b;s2=b+c;f1=fy;f2=fz;f3=fx}else{s1=b;s2=a+b;f1=fy;f2=fx;f3=fz}
   const w0=1-f1,w1=f1-f2,w2=f2-f3,s3=a+b+c;let R=w0*T[q]+w1*T[q+s1]+w2*T[q+s2]+f3*T[q+s3],g=w0*T[q+1]+w1*T[q+s1+1]+w2*T[q+s2+1]+f3*T[q+s3+1],d=w0*T[q+2]+w1*T[q+s1+2]+w2*T[q+s2+2]+f3*T[q+s3+2];
   if(n===4){const h=fr[w];if(h){q+=C;R+=h*(w0*T[q]+w1*T[q+s1]+w2*T[q+s2]+f3*T[q+s3]-R);g+=h*(w0*T[q+1]+w1*T[q+s1+1]+w2*T[q+s2+1]+f3*T[q+s3+1]-g);d+=h*(w0*T[q+2]+w1*T[q+s1+2]+w2*T[q+s2+2]+f3*T[q+s3+2]-d)}}
   o[p]=R;o[p+1]=g;o[p+2]=d;o[p+3]=255}}}
