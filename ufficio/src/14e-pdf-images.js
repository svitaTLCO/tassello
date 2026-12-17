// Motore PDF, immagini compresse: JPEG (T.81) e JPEG 2000 (T.800), scritti dagli standard.
const PDF_ZIG=Uint8Array.from([0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63]);
// Trasformata inversa di un blocco 8x8 (fattorizzazione di Loeffler, Ligtenberg e Moschytz). s: coefficienti già moltiplicati; mid e k: livello medio e scala.
const PDF_DCT_T=new Float64Array(64);
function pdfIdct(s,o,at,row,mid,k){const t=PDF_DCT_T;let a,b,c,d,e,f,g,h,z,u,v,w,x,y,q,r;
 for(let i=0;i<8;i++){b=s[i+8];c=s[i+16];d=s[i+24];e=s[i+32];f=s[i+40];g=s[i+48];h=s[i+56];a=s[i];
  if(!(b||c||d||e||f||g||h)){t[i]=t[i+8]=t[i+16]=t[i+24]=t[i+32]=t[i+40]=t[i+48]=t[i+56]=a;continue}
  z=(c+g)*.541196100146197;u=z-g*1.847759065022573;v=z+c*.76536686473018;w=a+e;x=a-e;a=w+v;e=w-v;c=x+u;g=x-u;
  q=h+b;r=f+d;w=h+d;x=f+b;z=(w+x)*1.175875602419359;w=z-w*1.961570560806461;x=z-x*.390180644032257;q*=-.899976223136416;r*=-2.562915447741505;
  h=h*.298631336366119+q+w;f=f*2.053119869104+r+x;d=d*3.072711026650823+r+w;b=b*1.501321110299049+q+x;
  t[i]=a+b;t[i+56]=a-b;t[i+8]=c+d;t[i+48]=c-d;t[i+16]=g+f;t[i+40]=g-f;t[i+24]=e+h;t[i+32]=e-h}
 for(let i=0;i<64;i+=8,at+=row){a=t[i]*k+mid;b=t[i+1];c=t[i+2];d=t[i+3];e=t[i+4]*k;f=t[i+5];g=t[i+6];h=t[i+7];
  z=(c+g)*.541196100146197;u=(z-g*1.847759065022573)*k;v=(z+c*.76536686473018)*k;w=a+e;x=a-e;a=w+v;e=w-v;c=x+u;g=x-u;
  q=h+b;r=f+d;w=h+d;x=f+b;z=(w+x)*1.175875602419359;w=z-w*1.961570560806461;x=z-x*.390180644032257;q*=-.899976223136416;r*=-2.562915447741505;
  h=(h*.298631336366119+q+w)*k;f=(f*2.053119869104+r+x)*k;d=(d*3.072711026650823+r+w)*k;b=(b*1.501321110299049+q+x)*k;
  o[at]=a+b;o[at+7]=a-b;o[at+1]=c+d;o[at+6]=c-d;o[at+2]=g+f;o[at+5]=g-f;o[at+3]=e+h;o[at+4]=e-h}}
function pdfJpegHuff(b,p){const fast=new Uint16Array(512),max=new Int32Array(18).fill(-1),off=new Int32Array(18),sym=b.subarray(p+16,p+272);let code=0,k=0;
 for(let l=1;l<=16;l++){const n=b[p+l-1];off[l]=k-code;if(l<10)for(let i=0;i<n;i++){const v=(l<<8)|sym[k+i],f=(code+i)<<(9-l);if(f<512)fast.fill(v,f,f+(1<<(9-l)))}code+=n;k+=n;if(n)max[l]=code-1;code<<=1}return {fast,max,off,sym,n:k}}
// Restituisce {w,h,n,data} con i campioni intercalati, un byte ciascuno, già passati da YCbCr a RGB o da YCCK a CMYK; null se non è un JPEG leggibile.
// transform è ColorTransform del PDF, height l'altezza da usare se il JPEG non la dice, pause cede il controllo.
async function pdfJpeg(b,{transform,height=0,warn=()=>{},pause=null,limit=PDF_LIMITS.image}={}){let p=0;const L=b.length,q=[],dc=[],ac=[],comps=[];while(p<L&&!(b[p]===255&&b[p+1]===0xD8))p++;p+=2;
 let scans=0,W=0,H=0,prec=8,prog=false,adobe=-1,jfif=false,ri=0,hm=1,vm=1,cut=false,seen=false,acc=0,nb=0,end=false,dry=0,eob=0;const blk=new Int32Array(64);
 const fill=()=>{while(nb<=24){let c=0;if(end)dry++;else if(p>=L){end=true;dry++}else{c=b[p];if(c===255){const d=b[p+1];if(d===0)p+=2;else if(d===255){p++;continue}else{end=true;dry++;c=0}}else p++}acc=acc<<8|c;nb+=8}};
 const code=t=>{if(nb<16)fill();const e=t.fast[acc>>>(nb-9)&511];if(e){nb-=e>>8;return e&255}for(let l=10;l<=16;l++){const c=acc>>>(nb-l)&(1<<l)-1;if(c<=t.max[l]){nb-=l;return t.sym[c+t.off[l]]}}nb-=16;cut=true;return 0};
 const bits=s=>{if(nb<s)fill();nb-=s;return acc>>>nb&(1<<s)-1},ext=s=>{if(!s)return 0;const v=bits(s);return v<1<<(s-1)?v-(1<<s)+1:v};
 const setup=()=>{for(const c of comps){hm=Math.max(hm,c.h);vm=Math.max(vm,c.v)}const X=Math.ceil(W/8/hm),Y=Math.ceil(H/8/vm);let sum=0;for(const c of comps){c.w=Math.ceil(W*c.h/hm);c.H=Math.ceil(H*c.v/vm);c.bw=Math.ceil(c.w/8);c.bh=Math.ceil(c.H/8);c.X=X*c.h;c.Y=Y*c.v;c.row=c.X*8;sum+=c.row*c.Y*8}if(sum>limit*4||W*H>limit)return false;for(const c of comps){if(prog)c.co=new Int16Array(c.row*c.Y*8);else c.px=new Uint8ClampedArray(c.row*c.Y*8).fill(128)}return true};
 const scale=prec=>prec>8?[128,.125/2**(prec-8)]:[128,.125];
 for(;p+3<L;){if(b[p]!==255){p++;continue}const m=b[p+1];if(m===255){p++;continue}if(m===0||m>=0xD0&&m<=0xD8||m===1){p+=2;continue}if(m===0xD9)break;const len=b[p+2]<<8|b[p+3],s=p+4,e=Math.min(L,p+2+len);
  if(m===0xDB)for(let i=s;i<e;){const t=b[i++],w=t>>4;if(i+(w?128:64)>e)break;const o=q[t&3]=new Int32Array(64);for(let k=0;k<64;k++){o[k]=w?b[i]<<8|b[i+1]:b[i];i+=w?2:1}}
  else if(m===0xC4)for(let i=s;i+17<=e;){const t=b[i++],h=pdfJpegHuff(b,i);(t>>4?ac:dc)[t&3]=h;i+=16+h.n}
  else if(m===0xDD)ri=b[s]<<8|b[s+1];
  else if(m===0xE0&&b[s]===74&&b[s+1]===70&&b[s+2]===73&&b[s+3]===70)jfif=true;
  else if(m===0xEE&&b[s]===65&&b[s+1]===100&&b[s+2]===111&&b[s+3]===98&&b[s+4]===101)adobe=b[s+11];
  else if(m===0xC0||m===0xC1||m===0xC2){if(comps.length)break;prog=m===0xC2;prec=b[s];H=b[s+1]<<8|b[s+2];W=b[s+3]<<8|b[s+4];const n=b[s+5];if(!H){for(let i=e;i+5<L;i++)if(b[i]===255&&b[i+1]===0xDC){H=b[i+4]<<8|b[i+5];break}H=H||height}if(!W||!H||!n||n>4||prec!==8&&prec!==12)return null;
   for(let i=0;i<n;i++){const k=s+6+i*3,h=b[k+1]>>4,v=b[k+1]&15;if(!h||!v||h>4||v>4)return null;comps.push({id:b[k],h,v,t:b[k+2]&3,q:null,pred:0})}if(!setup())return null}
  else if(m>0xC2&&m<0xD0&&m!==0xC4&&m!==0xC8&&m!==0xCC)return null;
  else if(m===0xDA){if(!comps.length)return null;if(++scans>100){cut=true;break}const n=b[s],sc=[];for(let i=0;i<n;i++){const c=comps.find(c=>c.id===b[s+1+i*2])||comps[i];if(!c)continue;const t=b[s+2+i*2];c.dc=dc[t>>4&3];c.ac=ac[t&3];c.q=c.q||q[c.t];sc.push(c)}
   const ss=b[s+1+n*2],se=Math.min(63,b[s+2+n*2]),ah=b[s+3+n*2]>>4,al=b[s+3+n*2]&15;p=e;if(!sc.length||sc.some(c=>!c.q||(!prog||!ss)&&!(prog&&ah)&&!c.dc||(!prog||ss)&&!c.ac)){cut=true;continue}seen=true;
   const [mid,k8]=scale(prec),one=sc.length===1,c0=sc[0],mx=one?c0.bw:c0.X/c0.h,my=one?c0.bh:c0.Y/c0.v,total=mx*my;let left=ri,next=0;acc=nb=dry=eob=0;end=false;for(const c of sc)c.pred=0;
   const base=(c,x,y)=>{const t=c.ac,f=t.fast,Q=c.q;let last=0;c.pred+=ext(code(c.dc)&15);for(let k=1;k<64;){if(nb<16)fill();const e=f[acc>>>(nb-9)&511];let rs;if(e){nb-=e>>8;rs=e&255}else rs=code(t);const z=rs&15;if(!z){if(rs<240)break;k+=16;continue}k+=rs>>4;if(k>63){cut=true;break}if(nb<z)fill();nb-=z;const v=acc>>>nb&(1<<z)-1;blk[PDF_ZIG[k]]=(v<1<<(z-1)?v-(1<<z)+1:v)*Q[k];last=k++}
    const at=(y*c.row+x)*8,v=c.pred*Q[0];if(!last){const g=v*k8+mid,o=c.px;for(let i=0,a=at;i<8;i++,a+=c.row)o[a]=o[a+1]=o[a+2]=o[a+3]=o[a+4]=o[a+5]=o[a+6]=o[a+7]=g}else{blk[0]=v;pdfIdct(blk,c.px,at,c.row,mid,k8);blk.fill(0)}};
   const first=(c,x,y)=>{const o=c.co,at=(y*c.X+x)*64;if(!ss){c.pred+=ext(code(c.dc)&15);o[at]=c.pred*(1<<al);return}if(eob){eob--;return}for(let k=ss;k<=se;){const rs=code(c.ac),z=rs&15,r=rs>>4;if(!z){if(r<15){eob=(1<<r)-1+(r?bits(r):0);break}k+=16;continue}k+=r;if(k>63)break;o[at+PDF_ZIG[k++]]=ext(z)*(1<<al)}};
   const more=(c,x,y)=>{const o=c.co,at=(y*c.X+x)*64,one=1<<al;if(!ss){if(bits(1))o[at]|=one;return}let k=ss;const fix=i=>{if(bits(1)&&!(Math.abs(o[i])&one))o[i]+=o[i]>0?one:-one};
    if(!eob)for(;k<=se;){const rs=code(c.ac);let r=rs>>4,v=0;if(!(rs&15)){if(r<15){eob=(1<<r)+(r?bits(r):0);break}}else v=bits(1)?one:-one;for(;k<=se;k++){const i=at+PDF_ZIG[k];if(o[i])fix(i);else if(!r--){if(v)o[i]=v;k++;break}}}
    if(eob){for(;k<=se;k++){const i=at+PDF_ZIG[k];if(o[i])fix(i)}eob--}};
   const go=!prog?base:ah?more:first;
   for(let i=0;i<total;i++){if(one)go(c0,i%mx,i/mx|0);else{const X=i%mx,Y=i/mx|0;for(let j=0;j<sc.length;j++){const c=sc[j];for(let v=0;v<c.v;v++)for(let h=0;h<c.h;h++)go(c,X*c.h+h,Y*c.v+v)}}
    if(!((i+1)%mx)&&pause)await pause();
    if(end&&dry*8-nb>16&&!(ri&&left===1)&&i<total-1){cut=true;if(!ri)break}
    if(ri&&!--left&&i<total-1){left=ri;acc=nb=dry=eob=0;end=false;for(const c of sc)c.pred=0;while(p+1<L&&!(b[p]===255&&b[p+1]&&b[p+1]!==255))p++;const r=b[p+1];if(p+1>=L||r<0xD0||r>0xD7){cut=true;break}p+=2;const skip=(r-0xD0-next)&7;next=(next+1)&7;if(skip&&skip<4){cut=true;i+=skip*ri;next=(next+skip)&7}}}
   continue}
  p=Math.max(p+2,p+2+len)}
 if(!seen)return null;if(p+1>=L||b[p]!==255||b[p+1]!==0xD9)cut=true;if(cut)warn('immagine-incompleta');
 if(prog)for(const c of comps){const o=c.px=new Uint8ClampedArray(c.row*c.Y*8),[mid,k8]=scale(prec),Q=new Int32Array(64),co=c.co;if(c.q)for(let k=0;k<64;k++)Q[PDF_ZIG[k]]=c.q[k];for(let y=0;y<c.Y;y++){if(pause)await pause();for(let x=0;x<c.X;x++){const at=(y*c.X+x)*64;for(let k=0;k<64;k++)blk[k]=co[at+k]*Q[k];pdfIdct(blk,o,(y*c.row+x)*8,c.row,mid,k8)}}c.co=null}
 // Le componenti ridotte si allargano pesando i due campioni vicini 3 a 1, come prevede la disposizione centrata dei campioni.
 const n=comps.length,data=new Uint8ClampedArray(W*H*n),lines=comps.map(c=>{const {px,row,w}=c,fx=hm/c.h,fy=vm/c.v,o=new Uint8Array(W+8),sum=new Int32Array(w+1);if(fx===1&&fy===1)return y=>px.subarray(y*row,y*row+W);
  if((fx===2||fx===1)&&(fy===1||fy===2)&&w>2)return y=>{const r=fy===2?y>>1:y,a=r*row,z=(fy===2?pdfClamp(y&1?r+1:r-1,0,c.H-1):r)*row;if(fx===1){const d=y&1?2:1;for(let i=0;i<W;i++)o[i]=px[a+i]*3+px[z+i]+d>>2;return o}
   if(fy===1){o[0]=px[a];o[1]=px[a]*3+px[a+1]+2>>2;for(let i=1;i<w-1;i++){const v=px[a+i]*3;o[2*i]=v+px[a+i-1]+1>>2;o[2*i+1]=v+px[a+i+1]+2>>2}const i=w-1;o[2*i]=px[a+i]*3+px[a+i-1]+1>>2;o[2*i+1]=px[a+i];return o}
   for(let i=0;i<w;i++)sum[i]=px[a+i]*3+px[z+i];o[0]=sum[0]*4+8>>4;o[1]=sum[0]*3+sum[1]+7>>4;for(let i=1;i<w-1;i++){const v=sum[i]*3;o[2*i]=v+sum[i-1]+8>>4;o[2*i+1]=v+sum[i+1]+7>>4}const i=w-1;o[2*i]=sum[i]*3+sum[i-1]+8>>4;o[2*i+1]=sum[i]*4+7>>4;return o};
  return y=>{const a=Math.min(c.H-1,y*c.v/vm|0)*row;for(let i=0;i<W;i++)o[i]=px[a+(i*c.h/hm|0)];return o}});
 const ycc=n===3?adobe>=0?adobe!==0:transform!=null?transform!==0:jfif||!(comps[0].id===82&&comps[1].id===71&&comps[2].id===66):n===4&&(adobe>=0?adobe===2:transform===1);
 for(let y=0,o=0;y<H;y++){if(pause&&!(y&15))await pause();const [a,c,d,k]=lines.map(f=>f(y));
  if(n===1){data.set(a.subarray(0,W),o);o+=W}
  else if(ycc){const inv=n===4;for(let x=0;x<W;x++){const Y=a[x],cb=c[x]-128,cr=d[x]-128,r=Y+1.402*cr,g=Y-.344136286*cb-.714136286*cr,l=Y+1.772*cb;if(inv){data[o]=255-r;data[o+1]=255-g;data[o+2]=255-l;data[o+3]=k[x];o+=4}else{data[o]=r;data[o+1]=g;data[o+2]=l;o+=3}}}
  else for(let x=0;x<W;x++){data[o++]=a[x];data[o++]=c[x];if(d){data[o++]=d[x];if(k)data[o++]=k[x]}}}
 return {w:W,h:H,n,data,adobe}}

// ---------- JPEG 2000 ----------
// Albero dei minimi: at(x,y,t) dice se il valore della foglia è minore di t; i nodi già letti non si rileggono.
class PdfTagTree{constructor(w,h){this.lv=[];for(;;){this.lv.push({w,v:new Int32Array(w*h),done:new Uint8Array(w*h)});if(w*h<=1)break;w=w+1>>1;h=h+1>>1}}
 at(x,y,t,bit){let low=0;for(let l=this.lv.length-1;l>=0;l--){const n=this.lv[l],i=(y>>l)*n.w+(x>>l);if(n.v[i]<low)n.v[i]=low;while(!n.done[i]&&n.v[i]<t){if(bit())n.done[i]=1;else n.v[i]++}low=n.v[i];if(!n.done[i])return false}return low<t}
 value(x,y){return this.lv[0].v[y*this.lv[0].w+x]}}
// Contesti: per ogni punto un intero con i vicini accesi (bit 0-7: O E N S NO NE SO SE), il segno dei quattro in croce (8-11), acceso (12), visitato (13), già raffinato (14).
const PDF_JPX_ZC=(()=>{const o=[0,1,2].map(()=>new Uint8Array(256));for(let f=0;f<256;f++){const n=m=>{let c=0;for(m&=f;m;m&=m-1)c++;return c},h=n(3),v=n(12),d=n(240),side=(h,v)=>h===2?8:h===1?v?7:d?6:5:v===2?4:v===1?3:Math.min(2,d);o[0][f]=side(h,v);o[1][f]=side(v,h);o[2][f]=d>2?8:d===2?h+v?7:6:d===1?3+Math.min(2,h+v):Math.min(2,h+v)}return o})();
const PDF_JPX_SC=Uint8Array.from({length:256},(_,i)=>{const s=k=>i>>k&1?i>>(k+4)&1?-1:1:0;let h=pdfClamp(s(0)+s(1),-1,1),v=pdfClamp(s(2)+s(3),-1,1),x=0;if(h<0||!h&&v<0){h=-h;v=-v;x=1}return (h?12+v:9+v)<<1|x});
// Un blocco di codice: legge i passaggi e restituisce i valori assoluti in mezzi (il bit basso è la metà non ancora nota) in T.m e i segni in T.s.
// Il decodificatore aritmetico è ripetuto per esteso in ogni punto: qui passa quasi tutto il tempo e una chiamata lo raddoppierebbe.
const PDF_QE2=Uint16Array.from({length:94},(_,i)=>PDF_QE[i>>1]);
function pdfJpxBlock(cb,w,h,orient,planes,style,T){const R=w+2,n=R*(h+2);if(T.f.length<n)T.f=new Int32Array(n);else T.f.fill(0,0,n);if(T.m.length<w*h)T.m=new Int32Array(w*h);else T.m.fill(0,0,w*h);if(T.s.length<w*h)T.s=new Uint8Array(w*h);
 const F=T.f,M=T.m,S=T.s,cx=T.cx,zc=PDF_JPX_ZC[orient],SC=PDF_JPX_SC,E=PDF_QE2,U=PDF_QNEXT.up,N=PDF_QNEXT.down,causal=style&8,VC=~(8|64|128|2048),reset=()=>{cx.fill(0);cx[0]=8;cx[17]=6;cx[18]=92};reset();let bp=planes-1,kind=2;
 for(const g of cb.segs){if(!g.passes)continue;let len=0;for(const x of g.parts)len+=x.length;if(T.d.length<len+2)T.d=new Uint8Array(len*2+2);const D=T.d.subarray(0,len+2);let at=0;for(const x of g.parts){D.set(x,at);at+=x.length}D[len]=D[len+1]=255;
  let p=0,a=32768,c=0,ct=0,s=0,q=0,d=0,t=0,x1=0,rn=0,rv=0;const raw=g.raw;if(!raw){c=D[0]<<16;if(D[0]===255){if(D[1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}c<<=7;ct-=7}
  for(let pass=0;pass<g.passes;pass++){if(bp<0)return;const one=1<<bp,V=3<<bp;
   if(kind===0){for(let y0=0;y0<h;y0+=4){const y1=Math.min(h,y0+4);for(let x=0;x<w;x++)for(let y=y0,i=(y0+1)*R+x+1,k=y0*w+x;y<y1;y++,i+=R,k+=w){let f=F[i];if(causal&&(y&3)===3)f&=VC;if(!(f&255)||f&4096)continue;
      if(raw){if(!rn){const l=rv;rv=p<D.length-2?D[p++]:255;rn=l===255?7:8}d=rv>>--rn&1;if(d){if(!rn){const l=rv;rv=p<D.length-2?D[p++]:255;rn=l===255?7:8}d=rv>>--rn&1;M[k]=V;S[k]=d;F[i]|=4096;F[i-1]|=2|d<<9;F[i+1]|=1|d<<8;F[i-R]|=8|d<<11;F[i+R]|=4|d<<10;F[i-R-1]|=128;F[i-R+1]|=64;F[i+R-1]|=32;F[i+R+1]|=16;}}else{s=cx[t=zc[f&255]];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}if(d){x1=SC[f&15|f>>4&240];s=cx[t=x1>>1];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}d^=x1&1;M[k]=V;S[k]=d;F[i]|=4096;F[i-1]|=2|d<<9;F[i+1]|=1|d<<8;F[i-R]|=8|d<<11;F[i+R]|=4|d<<10;F[i-R-1]|=128;F[i-R+1]|=64;F[i+R-1]|=32;F[i+R+1]|=16;}}F[i]|=8192}}}
   else if(kind===1){for(let y0=0;y0<h;y0+=4){const y1=Math.min(h,y0+4);for(let x=0;x<w;x++)for(let y=y0,i=(y0+1)*R+x+1,k=y0*w+x;y<y1;y++,i+=R,k+=w){let f=F[i];if((f&12288)!==4096)continue;if(causal&&(y&3)===3)f&=VC;
      if(raw){if(!rn){const l=rv;rv=p<D.length-2?D[p++]:255;rn=l===255?7:8}d=rv>>--rn&1;}else{s=cx[t=f&16384?16:f&255?15:14];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}}M[k]+=d?one:-one;F[i]|=16384}}}
   else{for(let y0=0;y0<h;y0+=4){const y1=Math.min(h,y0+4);for(let x=0;x<w;x++){let y=y0,i=(y0+1)*R+x+1,k=y0*w+x,lit=false;
      if(y1-y0===4&&!((F[i]|F[i+R]|F[i+2*R]|(causal?F[i+3*R]&VC:F[i+3*R]))&12543)){s=cx[t=17];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}if(!d)continue;s=cx[t=18];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}let r=d<<1;s=cx[t=18];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}r|=d;y+=r;i+=r*R;k+=r*w;lit=true}
      for(;y<y1;y++,i+=R,k+=w){let f=F[i];if(causal&&(y&3)===3)f&=VC;if(lit||!(f&12288)){if(!lit){s=cx[t=zc[f&255]];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}}if(lit||d){x1=SC[f&15|f>>4&240];s=cx[t=x1>>1];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}d^=x1&1;M[k]=V;S[k]=d;F[i]|=4096;F[i-1]|=2|d<<9;F[i+1]|=1|d<<8;F[i-R]|=8|d<<11;F[i+R]|=4|d<<10;F[i-R-1]|=128;F[i-R+1]|=64;F[i+R-1]|=32;F[i+R+1]|=16;}lit=false}F[i]&=~8192}}}
    if(style&32)for(let z=0;z<4;z++){s=cx[t=18];q=E[s];d=s&1;a-=q;if(c>>>16<q){if(a<q)cx[t]=U[s];else{d^=1;cx[t]=N[s]}a=q}else{c-=q<<16;if(a<32768)if(a<q){d^=1;cx[t]=N[s]}else cx[t]=U[s]}while(a<32768){if(!ct){if(D[p]===255){if(D[p+1]>143){c+=65280;ct=8}else{c+=D[++p]<<9;ct=7}}else{c+=D[++p]<<8;ct=8}}a<<=1;c<<=1;ct--}}
    for(let y=0,i=R+1;y<h;y++,i+=2)for(let x=0;x<w;x++,i++)F[i]&=~8192;bp--}
   kind=kind===2?0:kind+1;if(style&2)reset()}}}
async function pdfIdwt(a,w,h,u,v,rev,pause){const X=u&1,Y=v&1,beat=Math.max(1,2e5/w|0);
 // Righe: con cicli scritti per esteso, perché qui passa quasi tutto il tempo.
 if(w===1){if(X)for(let y=0;y<h;y++)a[y]=rev?a[y]>>1:a[y]/2}
 else for(let y=0;y<h;y++){if(pause&&!(y%beat))await pause();const s=y*w;if(rev){pdfRow53(a,s,w,X,-1);pdfRow53(a,s,w,1-X,1)}else{const K=1.230174104914001;for(let i=X;i<w;i+=2)a[s+i]*=K;for(let i=1-X;i<w;i+=2)a[s+i]/=K;pdfRow97(a,s,w,X,-.443506852043971);pdfRow97(a,s,w,1-X,-.882911075530934);pdfRow97(a,s,w,X,.052980118572961);pdfRow97(a,s,w,1-X,1.586134342059924)}}
 if(h===1){if(Y)for(let x=0;x<w;x++)a[x]=rev?a[x]>>1:a[x]/2;return}
 const each=async(odd,fn)=>{for(let i=odd,t=1;i<h;i+=2,t++){if(pause&&!(t%beat))await pause();const d=i*w,p=(i?i-1:1)*w,q=(i+1<h?i+1:i-1)*w;fn(d,p,q)}};
 if(rev){await each(Y,(d,p,q)=>{for(let x=0;x<w;x++)a[d+x]-=a[p+x]+a[q+x]+2>>2});return each(1-Y,(d,p,q)=>{for(let x=0;x<w;x++)a[d+x]+=a[p+x]+a[q+x]>>1})}
 const K=1.230174104914001;await each(Y,d=>{for(let x=0;x<w;x++)a[d+x]*=K});await each(1-Y,d=>{for(let x=0;x<w;x++)a[d+x]/=K});
 for(const [o,k] of [[Y,-.443506852043971],[1-Y,-.882911075530934],[Y,.052980118572961],[1-Y,1.586134342059924]])await each(o,(d,p,q)=>{for(let x=0;x<w;x++)a[d+x]+=k*(a[p+x]+a[q+x])})}
function pdfRow53(a,s,n,o,up){const e=s+n;let i=s+o;if(!o){a[i]+=up<0?-(a[s+1]*2+2>>2):a[s+1];i+=2}if(up<0)for(;i<e-1;i+=2)a[i]-=a[i-1]+a[i+1]+2>>2;else for(;i<e-1;i+=2)a[i]+=a[i-1]+a[i+1]>>1;if(i===e-1)a[i]+=up<0?-(a[i-1]*2+2>>2):a[i-1]}
function pdfRow97(a,s,n,o,k){const e=s+n;let i=s+o;if(!o){a[i]+=2*k*a[s+1];i+=2}for(;i<e-1;i+=2)a[i]+=k*(a[i-1]+a[i+1]);if(i===e-1)a[i]+=2*k*a[i-1]}
// Legge i riquadri del formato JP2, se ci sono, e poi il flusso di codice.
// Restituisce {w,h,n,prec,data,color,icc,alpha}: un byte per campione; prec sono i bit veri (al massimo 8). fit(w,h) dice quanti livelli di dettaglio saltare.
async function pdfJpx(b,{warn=()=>{},pause=null,limit=PDF_LIMITS.image,fit=()=>0,raw=false}={}){const u16=p=>b[p]<<8|b[p+1],u32=p=>u16(p)*65536+u16(p+2);let at=0,pal=null,map=null,cdef=null,color=0,icc=null;
 const box=(p,end,deep)=>{while(p+8<=end){let n=u32(p),s=p+8;const t=pdfLatin(b,p+4,p+8);if(n===1){n=u32(p+8)*4294967296+u32(p+12);s=p+16}if(!n||p+n>end)n=end-p;const e=p+n;
   if(t==='jp2h'&&!deep)box(s,e,1);else if(t==='jp2c'){at=s;return}
   else if(t==='colr'&&!color&&!icc){if(b[s]===1)color=u32(s+3)||100;else if(b[s]===2)icc=b.subarray(s+3,e)}
   else if(t==='pclr'){const m=u16(s),c=b[s+2],d=[...b.subarray(s+3,s+3+c)].map(v=>(v&127)+1);let q=s+3+c;pal={d,t:[]};for(let i=0;i<m&&q<e;i++)for(let j=0;j<c;j++){const w=d[j]>8?2:1;pal.t.push(w===2?u16(q):b[q]);q+=w}}
   else if(t==='cmap'){map=[];for(let q=s;q+4<=e&&map.length<16;q+=4)map.push([u16(q),b[q+2],b[q+3]])}
   else if(t==='cdef'){cdef=[];for(let i=0,c=u16(s);i<c&&s+2+i*6+6<=e;i++)cdef.push([u16(s+2+i*6),u16(s+4+i*6),u16(s+6+i*6)])}
   if(n<8)return;p=e}};
 if(b[0]===255&&b[1]===0x4F)at=0;else{box(0,b.length,0);if(!(b[at]===255&&b[at+1]===0x4F))at=pdfFind(b,'\xff\x4f\xff\x51',0);if(at<0)return null}
 const img=await pdfJpxCode(b,at+2,{warn,pause,limit,fit});if(!img)return null;let {w,h,comps}=img;
 if(pal&&map&&!raw){const m=pal.d.length;if(pal.t.some((v,i)=>v>>pal.d[i%m]))pal.d.fill(8);if(map.length*w*h>1.6*limit){warn('immagine-troppo-grande');return null}const was=comps;comps=[];for(const [c,kind,k] of map){const s=was[c];if(!s)continue;if(!kind||k>=m){comps.push(s);continue}const last=pal.t.length/m-1|0,o=new Int32Array(s.a.length);for(let i=0;i<o.length;){if(pause)await pause();for(const e=Math.min(o.length,i+1e6);i<e;i++)o[i]=pal.t[pdfClamp(s.a[i],0,last)*m+k]}comps.push({...s,a:o,prec:pal.d[k]})}}
 let alpha=null;if(cdef){const order=[],al=[];for(const [c,type,as] of cdef)if(comps[c]){if(type===0)order[as&&as<99?as-1:c]=comps[c];else if(type===1||type===2){al.push([comps[c],type])}}const l=order.filter(Boolean);if(al.length){alpha=al[0][0]}if(l.length)comps=l}
 if(!comps.length)return null;const n=comps.length,prec=Math.min(8,Math.max(...comps.map(c=>c.prec))),data=new Uint8ClampedArray(w*h*n);
 const put=(c,o,k,n,prec)=>{const {a,cw,ch,dx,dy}=c,div=c.prec>prec?(2**c.prec-1)/(2**prec-1):c.prec<prec?(2**c.prec-1)/(2**prec-1):1;if(cw===w&&ch===h){if(div===1)for(let i=0,j=k;i<a.length;i++,j+=n)o[j]=a[i];else for(let i=0,j=k;i<a.length;i++,j+=n)o[j]=a[i]/div}else for(let y=0,j=k;y<h;y++){const r=Math.min(ch-1,y/dy|0)*cw;for(let x=0;x<w;x++,j+=n)o[j]=a[r+Math.min(cw-1,x/dx|0)]/div}};
 for(let k=0;k<n;k++){if(pause)await pause();put(comps[k],data,k,n,prec)}
 if((color===18||color===3)&&n===3)for(let i=0;i<data.length;i+=3){const Y=data[i],cb=data[i+1]-128,cr=data[i+2]-128;data[i]=Y+1.402*cr;data[i+1]=Y-.344136286*cb-.714136286*cr;data[i+2]=Y+1.772*cb}
 // Gli altri spazi enumerati: bianco e nero con lo zero bianco, luminanza e colore nelle varianti video, CMY e YCCK.
 if(color===100&&n===1||color===11&&n===3)for(let i=0;i<data.length;i++)data[i]=(1<<prec)-1-data[i];
 if((color===1||color===4)&&n===3){const [r,g,h,b]=color===1?[1.5748,.1873,.4681,1.8556]:[1.402,.344136,.714136,1.772];for(let i=0;i<data.length;i+=3){const Y=(data[i]-16)*255/219,u=(data[i+1]-128)*255/224,v=(data[i+2]-128)*255/224;data[i]=Y+r*v;data[i+1]=Y-g*u-h*v;data[i+2]=Y+b*u}}
 if(color===13&&n===4){for(let i=0;i<data.length;i+=4){const Y=data[i],u=data[i+1]-128,v=data[i+2]-128;data[i]=255-(Y+1.402*v);data[i+1]=255-(Y-.344136*u-.714136*v);data[i+2]=255-(Y+1.772*u)}color=12}
 let A=null;if(alpha){A=new Uint8ClampedArray(w*h);put(alpha,A,0,1,8)}return {w,h,W:img.W,H:img.H,n,prec,data,color,icc,alpha:A,deep:Math.max(...comps.map(c=>c.prec))}}
async function pdfJpxCode(b,p,{warn,pause,limit,fit}){const u16=p=>b[p]<<8|b[p+1],u32=p=>u16(p)*65536+u16(p+2),L=b.length,C=[],tiles=new Map(),main={cod:null,coc:[],qcd:null,qcc:[],rgn:[],poc:null},ppm=[];let X=0,Y=0,X0=0,Y0=0,TW=0,TH=0,TX=0,TY=0,bad=false;
 const style=(p,e,own)=>{const o={levels:b[p],cw:(b[p+1]&15)+2,ch:(b[p+2]&15)+2,style:b[p+3],rev:b[p+4]===1,pp:null};if(own){o.pp=[];for(let i=p+5;i<e;i++)o.pp.push([b[i]&15,b[i]>>4])}return !(o.style&64)&&o.levels<=32&&o.cw<=10&&o.ch<=10&&o.cw+o.ch<=12?o:null};
 const quant=(p,e)=>{const s=b[p++],o={kind:s&31,guard:s>>5,s:[]};if(o.kind>2)return null;while(p<e){if(o.kind===0)o.s.push([b[p++]>>3,0]);else{const v=u16(p);o.s.push([v>>11,v&2047]);p+=2}}return o.s.length?o:null};
 const marks=(m,s,e,o)=>{const big=C.length>256,ci=big?u16(s):b[s],q=s+(big?2:1);
  if(m===0x52){const k=style(s+5,e,b[s]&1);if(!k)throw Error('JPX');o.cod={...k,sop:b[s]&2,eph:b[s]&4,prog:b[s+1],layers:u16(s+2),mct:b[s+4]}}
  else if(m===0x53){const k=style(q+1,e,b[q]&1);if(k)o.coc[ci]=k}
  else if(m===0x5C){o.qcd=quant(s,e)}else if(m===0x5D)o.qcc[ci]=quant(q,e);else if(m===0x5E)o.rgn[ci]=b[q+1];
  else if(m===0x5F){const l=o.poc=o.poc||[],k=big?9:7;for(let i=s;i+k<=e;i+=k)l.push(big?[b[i],u16(i+1),u16(i+3),b[i+5],u16(i+6),b[i+8]]:[b[i],b[i+1],u16(i+2),b[i+4],b[i+5]||256,b[i+6]])}};
 try{while(p+3<L){const m=u16(p);if(m===0xFFD9)break;const n=u16(p+2),s=p+4,e=p+2+n;if(e>L||n<2){bad=true;break}
  if(m===0xFF51){X=u32(s+2);Y=u32(s+6);X0=u32(s+10);Y0=u32(s+14);TW=u32(s+18);TH=u32(s+22);TX=u32(s+26);TY=u32(s+30);const n=u16(s+34);if(!n||n>64||X<=X0||Y<=Y0||!TW||!TH||TX>X0||TY>Y0||(X-X0)*(Y-Y0)>limit)return null;for(let i=0;i<n;i++){const k=s+36+i*3;C.push({prec:(b[k]&127)+1,sg:b[k]>>7,dx:b[k+1],dy:b[k+2]});if(!b[k+1]||!b[k+2]||C[i].prec>30)return null}}
  else if(m===0xFF90){if(!C.length)return null;const t=u16(s),len=u32(s+2),part=b[s+6];let end=len?p+len:L;if(end>L){end=L;bad=true}let o=tiles.get(t);if(!o){o={cod:null,coc:[],qcd:null,qcc:[],rgn:[],poc:null,data:[],ppt:[],ppm:[]};tiles.set(t,o)}
   let q=e,parsed=false;while(q+1<end){const k=u16(q);if(k===0xFF93){q+=2;parsed=true;break}const z=u16(q+2);if(k===0xFF61)o.ppt.push([(o.parts||0)*256+b[q+4],b.subarray(q+5,q+2+z)]);else marks(k&255,q+4,Math.min(end,q+2+z),o);q+=2+Math.max(2,z)}
   o.parts=(o.parts||0)+1;if(parsed){o.data.push(b.subarray(q,end));o.ppm.push(tiles.n=(tiles.n||0)+1)}p=Math.max(end,p+12);continue}
  else if(m===0xFF60)ppm.push([b[s],b.subarray(s+1,e)]);else marks(m&255,s,e,main);
  p=e}}catch(e){if(!tiles.size)return null;bad=true}
 if(!C.length||!tiles.size||!main.cod&&![...tiles.values()].some(t=>t.cod))return null;
 // Intestazioni dei pacchetti raccolte nel preambolo: una serie di byte per ogni parte di quadro.
 let heads=null;if(ppm.length){ppm.sort((a,b)=>a[0]-b[0]);const a=pdfCat(...ppm.map(x=>x[1]));heads=[];for(let q=0;q+4<=a.length;){const n=(a[q]<<24|a[q+1]<<16|a[q+2]<<8|a[q+3])>>>0;heads.push(a.subarray(q+4,q+4+n));q+=4+n}}
 let all=0;const ceil=(a,k)=>Math.ceil(a/2**k),cut=Math.min(pdfClamp(fit(X-X0,Y-Y0)|0,0,32),...[main,...tiles.values()].flatMap(t=>[t.cod,...t.coc]).filter(Boolean).map(c=>c.levels)),Q=2**cut;
 for(const c of C){c.x0=ceil(Math.ceil(X0/c.dx),cut);c.y0=ceil(Math.ceil(Y0/c.dy),cut);c.cw=ceil(Math.ceil(X/c.dx),cut)-c.x0;c.ch=ceil(Math.ceil(Y/c.dy),cut)-c.y0;if(c.cw<1||c.ch<1)return null;if((all+=c.cw*c.ch)>1.6*limit){warn('immagine-troppo-grande');return null}}for(const c of C)c.a=new Int32Array(c.cw*c.ch);
 const across=Math.ceil((X-TX)/TW),down=Math.ceil((Y-TY)/TH),T={f:new Int32Array(4356),m:new Int32Array(4096),s:new Uint8Array(4096),d:new Uint8Array(8192),cx:new Uint8Array(19)};let got=0,work=0,steps=0;
 for(const [t,o] of tiles){if(t>=across*down)continue;const cod=o.cod||main.cod;if(!cod){bad=true;continue}const tx=t%across,ty=t/across|0,x0=Math.max(TX+tx*TW,X0),y0=Math.max(TY+ty*TH,Y0),x1=Math.min(TX+(tx+1)*TW,X),y1=Math.min(TY+(ty+1)*TH,Y),precs=[],tc=[];let here=0;
  for(let c=0;c<C.length;c++){if(pause)await pause();const I=C[c],k=o.coc[c]||o.cod||main.coc[c]||main.cod,q=o.qcc[c]||o.qcd||main.qcc[c]||main.qcd;if(!q){bad=true;break}const N=k.levels,roi=o.rgn[c]??main.rgn[c]??0,X0=Math.ceil(x0/I.dx),Y0=Math.ceil(y0/I.dy),X1=Math.ceil(x1/I.dx),Y1=Math.ceil(y1/I.dy),res=[];
   for(let r=0;r<=N;r++){const d=N-r,[px,py]=k.pp?k.pp[Math.min(r,k.pp.length-1)]||[15,15]:[15,15],R={x0:ceil(X0,d),y0:ceil(Y0,d),x1:ceil(X1,d),y1:ceil(Y1,d),a:null};res.push(R);const w=R.x1-R.x0,h=R.y1-R.y0,keep=d>=cut;if(keep&&w>0&&h>0)R.a=k.rev?new Int32Array(w*h):new Float32Array(w*h);
    const gx=Math.floor(R.x0/2**px),gy=Math.floor(R.y0/2**py),pw=w>0?ceil(R.x1,px)-gx:0,ph=h>0?ceil(R.y1,py)-gy:0;if(r&&(!px||!py)&&pw*ph)throw Error('JPX');if((here+=1+pw*ph)>2e5||(work+=1+pw*ph)>5e6)throw Error('JPX');if(!pw||!ph)continue;
    const bands=(r?[[1,0],[0,1],[1,1]]:[[0,0]]).map(([hx,hy],i)=>{const nb=r?d+1:d,f=v=>(a,o)=>Math.ceil((a-(o?2**(nb-1):0))/2**nb),g=f(),idx=r?3*(r-1)+1+i:0,[ep0,mu]=q.kind===1?q.s[0]:q.s[idx]||q.s.at(-1),ep=q.kind===1?ep0+nb-N:ep0,gain=hx+hy;return {x0:g(X0,hx),y0:g(Y0,hy),x1:g(X1,hx),y1:g(Y1,hy),hx,hy,o:hx&&hy?2:hx?1:0,planes:q.guard+ep-1,step:k.rev?1:q.kind?2**(I.prec+gain-ep)*(1+mu/2048):1}}),bx=r?px-1:px,by=r?py-1:py,cw=Math.min(k.cw,bx),ch=Math.min(k.ch,by);
    for(let j=0;j<ph;j++)for(let i=0;i<pw;i++)precs.push({c,r,p:j*pw+i,lay:0,x:Math.max(x0,(gx+i)*2**(px+d)*I.dx),y:Math.max(y0,(gy+j)*2**(py+d)*I.dy),make:()=>bands.map(B=>{const ax=Math.max(B.x0,(gx+i)*2**bx),ay=Math.max(B.y0,(gy+j)*2**by),zx=Math.min(B.x1,(gx+i+1)*2**bx),zy=Math.min(B.y1,(gy+j+1)*2**by);if(ax>=zx||ay>=zy)return null;const i0=ax>>cw,j0=ay>>ch,nw=(zx-1>>cw)-i0+1,nh=(zy-1>>ch)-j0+1;if((work+=nw*nh)>5e6)throw Error('JPX');const list=[];
      for(let y=0;y<nh;y++)for(let x=0;x<nw;x++)list.push({x,y,x0:Math.max(ax,i0+x<<cw),y0:Math.max(ay,j0+y<<ch),x1:Math.min(zx,i0+x+1<<cw),y1:Math.min(zy,j0+y+1<<ch),segs:[],lb:3,zero:-1,passes:0});return {B,list,inc:new PdfTagTree(nw,nh),zb:new PdfTagTree(nw,nh),R,keep,k,roi}}).filter(Boolean)})}
   tc.push({res,k,X0,Y0,X1,Y1})}
  if(tc.length<C.length)continue;
  // Pacchetti nell'ordine scritto nel file.
  const data=pdfCat(...o.data),hd=o.ppt.length?pdfCat(...o.ppt.sort((a,b)=>a[0]-b[0]).map(x=>x[1])):heads?pdfCat(...o.ppm.map(i=>heads[i-1]||new Uint8Array(0))):null;let dp=0,hp=0,done=false;const D=hd||data,by={0:[],1:[],2:(a,b)=>a.r-b.r||a.y-b.y||a.x-b.x||a.c-b.c||a.p-b.p,3:(a,b)=>a.y-b.y||a.x-b.x||a.c-b.c||a.r-b.r||a.p-b.p,4:(a,b)=>a.c-b.c||a.y-b.y||a.x-b.x||a.r-b.r||a.p-b.p};
  const packet=P=>{const l=P.lay++;let acc=0,nb=0,last=0;if(cod.sop&&data[dp]===255&&data[dp+1]===0x91)dp+=6;let q=hd?hp:dp;if(q>=D.length){done=true;return}
   const bit=()=>{if(!nb){if(q>=D.length)throw PDF_STOP;nb=last===255?7:8;last=acc=D[q++]}nb--;return acc>>nb&1},num=n=>{let v=0;while(n-->0)v=v*2+bit();return v};P.bands=P.bands||P.make();const want=[];
   if(bit())for(const g of P.bands)for(const cb of g.list){let inc;if(cb.zero>=0)inc=bit();else inc=g.inc.at(cb.x,cb.y,l+1,bit);if(!inc)continue;
     if(cb.zero<0){let z=1;while(!g.zb.at(cb.x,cb.y,z,bit))if(++z>80)throw PDF_STOP;cb.zero=z-1;P.any=true}
     let n=1;if(bit()){n=2;if(bit()){n=3+num(2);if(n===6){n=6+num(5);if(n===37)n=37+num(7)}}}while(bit())if(++cb.lb>40)throw PDF_STOP;
     const st=g.k.style;while(n>0){let s=cb.segs.at(-1);if(!s||s.passes>=s.max){const i=cb.passes,raw=st&1&&i>=10&&(i-10)%3<2;s={passes:0,parts:[],raw,max:st&4?1:st&1?i<10?10-i:raw?2-(i-10)%3:1:1e9};cb.segs.push(s)}const m=Math.min(n,s.max-s.passes);s.passes+=m;cb.passes+=m;n-=m;want.push([s,num(cb.lb+(31-Math.clz32(m)))])}}
   if(last===255&&!nb)q++;if(D[q]===255&&D[q+1]===0x92)q+=2;if(hd)hp=q;else dp=q;
   for(const [s,n] of want){if(dp+n>data.length){s.parts.push(data.subarray(dp));dp=data.length;done=bad=true;return}if(n)s.parts.push(data.subarray(dp,dp+n));dp+=n}};
  const poc=o.poc||main.poc||[[0,0,cod.layers,33,C.length,cod.prog]];
  // Giri a vuoto: ordini ripetuti e strati dichiarati senza dati hanno un tetto.
  const turn=()=>{if(++steps>5e7){bad=done=true}return steps&255||!pause?null:pause()};
  try{for(const [r0,c0,l1,r1,c1,pr] of poc){if(done)break;if(pause)await pause();steps+=precs.length;const set=precs.filter(P=>P.r>=r0&&P.r<r1&&P.c>=c0&&P.c<c1),lay=Math.min(l1,cod.layers);
   if(pr<2){set.sort(pr?(a,b)=>a.r-b.r:(a,b)=>a.r-b.r||a.c-b.c||a.p-b.p);const groups=[];if(pr)for(const P of set)(groups[P.r]=groups[P.r]||[]).push(P);else groups.push(set);for(const g of groups)if(g)for(let l=0;l<lay&&!done;l++)for(const P of g){const w=turn();if(w)await w;if(done)break;if(P.lay===l)packet(P)}}
   else{set.sort(by[pr]||by[2]);for(const P of set){while(P.lay<lay&&!done){packet(P);const w=turn();if(w)await w}if(done)break}}}}
  catch(e){if(e!==PDF_STOP)throw e;bad=true}
  if(precs.some(P=>P.lay<cod.layers)&&done)bad=true;
  // Blocchi di codice -> coefficienti, scritti già al loro posto fra le righe e le colonne della risoluzione.
  let n=0;for(const P of precs){if(!P.any)continue;for(const g of P.bands){if(!g.keep||!g.R.a)continue;const {B,R,k,roi}=g,A=R.a,w=R.x1-R.x0,low=P.r===0;
    for(const cb of g.list){if(!cb.passes)continue;const cw=cb.x1-cb.x0,ch=cb.y1-cb.y0,planes=B.planes+roi-cb.zero;if(planes<1||planes>30){if(planes>30)bad=true;continue}if(!(n++&7)&&pause)await pause();pdfJpxBlock(cb,cw,ch,B.o,planes,k.style,T);got++;const {m:M,s:S}=T,st=B.step/2,rs=2**roi*2;
     for(let y=0,i=0;y<ch;y++){const v=cb.y0+y;let o=low?(v-R.y0)*w+cb.x0-R.x0:(2*v+B.hy-R.y0)*w+2*cb.x0+B.hx-R.x0;const d=low?1:2;for(let x=0;x<cw;x++,i++,o+=d){let m=M[i];if(!m)continue;if(roi&&m>=rs)m=m/2**roi;if(k.rev){m=m>>1;A[o]=S[i]?-m:m}else A[o]=S[i]?-m*st:m*st}}cb.segs=null}}P.bands=null}
  for(let c=0;c<C.length;c++){const {res,k}=tc[c];let a=res[0].a;for(let r=1;r<res.length&&res.length-1-r>=cut;r++){if(pause)await pause();const R=res[r];if(!R.a)continue;const w=R.x1-R.x0,h=R.y1-R.y0,l=res[r-1];if(a){const lw=l.x1-l.x0,lh=l.y1-l.y0;for(let y=0;y<lh;y++)for(let x=0,i=y*lw,o=(2*(l.y0+y)-R.y0)*w+2*l.x0-R.x0;x<lw;x++,i++,o+=2)R.a[o]=a[i]}await pdfIdwt(R.a,w,h,R.x0,R.y0,k.rev,pause);a=R.a}tc[c].a=a}
  const same=tc.length>2&&tc[0].a&&tc[1].a&&tc[2].a&&tc[0].a.length===tc[1].a.length&&tc[1].a.length===tc[2].a.length;if(pause)await pause();
  if(cod.mct&&same){const [a,c,d]=tc.map(t=>t.a);const rev=tc[0].k.rev;for(let i=0;i<a.length;){const e=Math.min(a.length,i+1e6);if(pause)await pause();if(rev)for(;i<e;i++){const g=a[i]-(c[i]+d[i]>>2),r=d[i]+g;d[i]=c[i]+g;c[i]=g;a[i]=r}else for(;i<e;i++){const y=a[i],u=c[i],v=d[i];a[i]=y+1.402*v;c[i]=y-.344136286*u-.714136286*v;d[i]=y+1.772*u}}}
  for(let c=0;c<C.length;c++){const I=C[c],t=tc[c],a=t.a;if(!a)continue;const ax=ceil(t.X0,cut),ay=ceil(t.Y0,cut),w=ceil(t.X1,cut)-ax,h=ceil(t.Y1,cut)-ay,max=2**I.prec-1,mid=2**(I.prec-1),half=t.k.rev?0:.5;for(let y=0,i=0;y<h;y++){if(!(y&63)&&pause)await pause();let o=(ay+y-I.y0)*I.cw+ax-I.x0;for(let x=0;x<w;x++,i++,o++){const v=Math.floor(a[i]+mid+half);I.a[o]=v<0?0:v>max?max:v}}t.a=null;for(const R of t.res)R.a=null}}
 if(!got&&!bad&&[...tiles.values()].every(t=>!t.data.length))return null;if(bad||tiles.size<across*down)warn('immagine-incompleta');const f=C[0],w=Math.max(...C.map(c=>c.cw)),h=Math.max(...C.map(c=>c.ch));
 return {w,h,W:X-X0,H:Y-Y0,comps:C.map(c=>({a:c.a,prec:c.prec,cw:c.cw,ch:c.ch,dx:w/c.cw,dy:h/c.ch}))}}
