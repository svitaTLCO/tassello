// Motore PDF, caratteri: i contorni dei font incorporati (TrueType, CFF, Type 1), le codifiche, le mappe e le larghezze.
// Le lettere si disegnano come tracciati: non si ricostruisce il font per il browser. Il lettore di glyf e CFF viene da
// Tassello Grafica (07k-draw-font.js), adattato ai font dei PDF, che spesso arrivano a pezzi e senza tabelle.
const pdfWords=s=>s.split(' ').flatMap(w=>w[1]==='-'&&w.length===3?Array.from({length:w.charCodeAt(2)-w.charCodeAt(0)+1},(_,i)=>String.fromCharCode(w.charCodeAt(0)+i)):w);
const PDF_DIGITS='zero one two three four five six seven eight nine';
// I nomi dei glifi della specifica CFF, nell'ordine dei loro numeri (SID).
const PDF_SID=pdfWords('.notdef space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash '+PDF_DIGITS+' colon semicolon less equal greater question at A-Z bracketleft backslash bracketright asciicircum underscore quoteleft a-z braceleft bar braceright asciitilde exclamdown cent sterling fraction yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl endash dagger daggerdbl periodcentered paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ellipsis perthousand questiondown grave acute circumflex tilde macron breve dotaccent dieresis ring cedilla hungarumlaut ogonek caron emdash AE ordfeminine Lslash Oslash OE ordmasculine ae dotlessi lslash oslash oe germandbls onesuperior logicalnot mu trademark Eth onehalf plusminus Thorn onequarter divide brokenbar degree thorn threequarters twosuperior registered minus eth multiply threesuperior copyright Aacute Acircumflex Adieresis Agrave Aring Atilde Ccedilla Eacute Ecircumflex Edieresis Egrave Iacute Icircumflex Idieresis Igrave Ntilde Oacute Ocircumflex Odieresis Ograve Otilde Scaron Uacute Ucircumflex Udieresis Ugrave Yacute Ydieresis Zcaron aacute acircumflex adieresis agrave aring atilde ccedilla eacute ecircumflex edieresis egrave iacute icircumflex idieresis igrave ntilde oacute ocircumflex odieresis ograve otilde scaron uacute ucircumflex udieresis ugrave yacute ydieresis zcaron exclamsmall Hungarumlautsmall dollaroldstyle dollarsuperior ampersandsmall Acutesmall parenleftsuperior parenrightsuperior twodotenleader onedotenleader '+PDF_DIGITS.replace(/\w+/g,'$&oldstyle')+' commasuperior threequartersemdash periodsuperior questionsmall asuperior bsuperior centsuperior dsuperior esuperior isuperior lsuperior msuperior nsuperior osuperior rsuperior ssuperior tsuperior ff ffi ffl parenleftinferior parenrightinferior Circumflexsmall hyphensuperior Gravesmall '+'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.replace(/./g,'$&small ')+'colonmonetary onefitted rupiah Tildesmall exclamdownsmall centoldstyle Lslashsmall Scaronsmall Zcaronsmall Dieresissmall Brevesmall Caronsmall Dotaccentsmall Macronsmall figuredash hypheninferior Ogoneksmall Ringsmall Cedillasmall questiondownsmall oneeighth threeeighths fiveeighths seveneighths onethird twothirds zerosuperior foursuperior fivesuperior sixsuperior sevensuperior eightsuperior ninesuperior '+PDF_DIGITS.replace(/\w+/g,'$&inferior')+' centinferior dollarinferior periodinferior commainferior Agravesmall Aacutesmall Acircumflexsmall Atildesmall Adieresissmall Aringsmall AEsmall Ccedillasmall Egravesmall Eacutesmall Ecircumflexsmall Edieresissmall Igravesmall Iacutesmall Icircumflexsmall Idieresissmall Ethsmall Ntildesmall Ogravesmall Oacutesmall Ocircumflexsmall Otildesmall Odieresissmall OEsmall Oslashsmall Ugravesmall Uacutesmall Ucircumflexsmall Udieresissmall Yacutesmall Thornsmall Ydieresissmall 001.000 001.001 001.002 001.003 Black Bold Book Light Medium Regular Roman Semibold');
// I nomi standard della tabella post dei TrueType; da space a caron sono anche la codifica MacRoman, da 32 in su.
const PDF_MAC=pdfWords('.notdef .null nonmarkingreturn space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash '+PDF_DIGITS+' colon semicolon less equal greater question at A-Z bracketleft backslash bracketright asciicircum underscore grave a-z braceleft bar braceright asciitilde Adieresis Aring Ccedilla Eacute Ntilde Odieresis Udieresis aacute agrave acircumflex adieresis atilde aring ccedilla eacute egrave ecircumflex edieresis iacute igrave icircumflex idieresis ntilde oacute ograve ocircumflex odieresis otilde uacute ugrave ucircumflex udieresis dagger degree cent sterling section bullet paragraph germandbls registered copyright trademark acute dieresis notequal AE Oslash infinity plusminus lessequal greaterequal yen mu partialdiff summation product pi integral ordfeminine ordmasculine Omega ae oslash questiondown exclamdown logicalnot radical florin approxequal Delta guillemotleft guillemotright ellipsis space Agrave Atilde Otilde OE oe endash emdash quotedblleft quotedblright quoteleft quoteright divide lozenge ydieresis Ydieresis fraction currency guilsinglleft guilsinglright fi fl daggerdbl periodcentered quotesinglbase quotedblbase perthousand Acircumflex Ecircumflex Aacute Edieresis Egrave Iacute Icircumflex Idieresis Igrave Oacute Ocircumflex apple Ograve Uacute Ucircumflex Ugrave dotlessi circumflex tilde macron breve dotaccent ring cedilla hungarumlaut ogonek caron Lslash lslash Scaron scaron Zcaron zcaron brokenbar Eth eth Yacute yacute Thorn thorn minus multiply onesuperior twosuperior threesuperior onehalf onequarter threequarters franc Gbreve gbreve Idotaccent Scedilla scedilla Cacute cacute Ccaron ccaron dcroat');
// Una codifica è un elenco di 256 nomi (vuoto dove non c'è un glifo).
const PDF_STANDARD=(()=>{const t=Array(256).fill('');for(const [c,s,n] of [[32,1,95],[161,96,15],[177,111,4],[182,115,8],[191,123,1],[193,124,8],[202,132,2],[205,134,4],[225,138,1],[227,139,1],[232,140,4],[241,144,1],[245,145,1],[248,146,4]])for(let i=0;i<n;i++)t[c+i]=PDF_SID[s+i];return t})();
const PDF_MACROMAN=Array.from({length:256},(_,c)=>c<32||c===127?'':PDF_MAC[c<127?c-29:c-30]);

// Un font incorporato, riconosciuto da come comincia e non da come il PDF lo chiama: {kind, matrix, glyphCount, cid,
// byName, byCid, cmap, builtin, glyph, adv}. glyph restituisce i comandi M, L, C e Z in unità del carattere.
function pdfFontFile(b,warn=()=>{}){if(b.length>64e6)throw Error('Carattere troppo grande');let z=0;while(z<64&&b[z]===0)z++;if(z&&b[z]===1&&b[z+2]>3&&b[z+2]<32)b=b.subarray(z);const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let f=null;
 try{const t=b.length>3?v.getUint32(0):0;
  if(t===0x74746366)f=pdfSfnt(b,v,v.getUint32(12));else if(t===0x10000||t===0x74727565||t===0x4F54544F)f=pdfSfnt(b,v,0);
  else if(b[0]===128||b[0]===37&&b[1]===33)f=pdfType1(b);else if(b[0]===1&&b[2]>3&&b[2]<32)f=pdfCff(v)}catch(e){f=null}
 if(!f||!f.glyphCount)throw Error('Il carattere incorporato non si legge');
 const raw=f.glyph;f.glyph=g=>{try{return g>=0&&g<f.glyphCount?raw(g,warn):[]}catch(e){warn();return []}};return f}
const pdfShift=(list,m)=>list.map(([t,...q])=>{const r=[t];for(let i=0;i<q.length;i+=2)r.push(m[0]*q[i]+m[2]*q[i+1]+m[4],m[1]*q[i]+m[3]*q[i+1]+m[5]);return r});

function pdfSfnt(b,v,at){const T={};for(let i=0,n=v.getUint16(at+4);i<n&&i<200&&at+28+i*16<=b.length;i++){const r=at+12+i*16;T[pdfLatin(b,r,r+4).trim()]={o:v.getUint32(r+8),l:v.getUint32(r+12)}}
 const maps=pdfTry(()=>pdfCmaps(v,T.cmap))||[],cmap=(p,e)=>maps.find(m=>m.p===p&&m.e===e)?.fn||null;
 if(T.CFF){const {o,l}=T.CFF,f=pdfCff(new DataView(v.buffer,v.byteOffset+o,Math.min(l,b.length-o)));f.cmap=cmap;return f}
 if(!T.glyf||!T.loca||!T.head)return null;const upm=v.getUint16(T.head.o+18)||1000,long=v.getInt16(T.head.o+50),
  // La lunghezza dichiarata di loca può essere sbagliata: conta lo spazio fino alla tabella seguente.
  room=Math.min(b.length,...Object.values(T).map(t=>t.o).filter(o=>o>T.loca.o))-T.loca.o,most=Math.floor(Math.max(T.loca.l,room)/(long?4:2))-1,nG=T.maxp?Math.min(v.getUint16(T.maxp.o+4),Math.max(1,most)):most,nH=T.hhea&&T.hmtx?v.getUint16(T.hhea.o+34):0;
 const loca=i=>long?v.getUint32(T.loca.o+i*4):v.getUint16(T.loca.o+i*2)*2;let names;
 // Senza la firma di head e con loca che esce dal file, le tabelle sono scivolate: meglio un font di sistema che segni a caso.
 if(v.getUint32(T.head.o+12)!==0x5F0F3CF5&&loca(Math.min(nG,most))>b.length)return null;
 // Margine sinistro di un glifo; null se la tabella è troncata: lì non si sposta niente.
 const end=nH?T.hmtx.o+Math.min(T.hmtx.l,b.length-T.hmtx.o):0,side=g=>{if(!nH)return null;const p=g<nH?T.hmtx.o+g*4+2:T.hmtx.o+nH*4+(g-nH)*2;return p+2<=end?v.getInt16(p):null};
 return {kind:'truetype',matrix:[1/upm,0,0,1/upm,0,0],glyphCount:nG,cid:false,mapped:!!(maps.length||T.post),builtin:new Map(),cmap,byCid:c=>c,
  byName:n=>{names??=pdfTry(()=>pdfPost(b,v,T.post))||new Map();return names.get(n)??-1},
  adv:g=>nH?pdfTry(()=>v.getUint16(T.hmtx.o+4*Math.min(g,nH-1)))??null:null,glyph:(g,warn)=>{const left={n:2e3,p:1e5},o=pdfGlyf(v,T.glyf.o,loca,g,0,left,side);if(left.cut||left.n<0)warn();return o}}}
function pdfPost(b,v,t){const m=new Map();if(!t)return m;const f=v.getUint32(t.o);if(f===0x10000)PDF_MAC.forEach((n,i)=>m.set(n,i));if(f!==0x20000)return m;
 const n=v.getUint16(t.o+32),names=[],end=Math.min(b.length,t.o+t.l);for(let p=t.o+34+n*2;p<end;){const l=b[p++];names.push(pdfLatin(b,p,p+l));p+=l}
 for(let g=n-1;g>=0;g--){const i=v.getUint16(t.o+34+g*2),s=i<258?PDF_MAC[i]:names[i-258];if(s)m.set(s,g)}return m}
// Le tabelle cmap, ciascuna con piattaforma, codifica e la funzione dal codice al glifo (0 se manca).
function pdfCmaps(v,t){const out=[];if(!t)return out;const c=t.o;for(let i=0,n=Math.min(100,v.getUint16(c+2));i<n;i++){const r=c+4+i*8,p=v.getUint16(r),e=v.getUint16(r+2),fn=pdfTry(()=>pdfCmapAt(v,c+v.getUint32(r+4)));if(fn)out.push({p,e,fn:x=>pdfTry(()=>fn(x))||0})}return out}
function pdfCmapAt(v,o){const f=v.getUint16(o);
 if(f===0)return c=>c<256?v.getUint8(o+6+c):0;
 if(f===6){const a=v.getUint16(o+6),n=v.getUint16(o+8);return c=>c>=a&&c<a+n?v.getUint16(o+10+(c-a)*2):0}
 if(f===12){const n=v.getUint32(o+12);return c=>{let lo=0,hi=n-1;while(lo<=hi){const m=lo+hi>>1,r=o+16+m*12;if(c<v.getUint32(r))hi=m-1;else if(c>v.getUint32(r+4))lo=m+1;else return v.getUint32(r+8)+c-v.getUint32(r)}return 0}}
 if(f!==4)return null;const n=v.getUint16(o+6)>>1,E=o+14,S=E+n*2+2,D=S+n*2,R=D+n*2;
 return c=>{for(let i=0;i<n;i++){if(v.getUint16(E+i*2)<c)continue;const s=v.getUint16(S+i*2);if(c<s)return 0;const ro=v.getUint16(R+i*2),d=v.getUint16(D+i*2);if(!ro||ro===65535)return c+d&65535;const g=v.getUint16(R+i*2+ro+(c-s)*2);return g?g+d&65535:0}return 0}}
// glyf: punti sulla curva e fuori (le maniglie delle quadratiche); i glifi composti mettono insieme altri glifi spostati,
// scalati o trasformati. left conta i pezzi (n) e i punti (p): un glifo che richiama sé stesso finisce.
function pdfGlyf(v,base,loca,g,d,left,side){const P=pdfGlyfPoints(v,base,loca,g,d,left,side),dx=P.dx||0,out=[];let s=0;for(let i=0;i<P.length;i++){if(dx)P[i][0]+=dx;if(P[i][3]){out.push(...pdfQuad(P.slice(s,i+1)));s=i+1}}return out}
// I punti di un glifo: [x, y, sulla curva, ultimo del contorno]. dx porta il bordo sinistro dove dice hmtx.
function pdfGlyfPoints(v,base,loca,g,d,left,side){const a=loca(g),b=loca(g+1),out=[];if(d>8)left.cut=true;if(b<=a||d>8||left.n--<0)return out;const o=base+a,nc=v.getInt16(o),own=side?.(g);out.dx=own==null?0:own-v.getInt16(o+2);
 if(nc<0){let p=o+10,f;do{f=v.getUint16(p);const c=v.getUint16(p+2),F2=q=>v.getInt16(q)/16384;p+=4;let x,y,m=[1,0,0,1];if(f&1){x=f&2?v.getInt16(p):v.getUint16(p);y=f&2?v.getInt16(p+2):v.getUint16(p+2);p+=4}else{x=f&2?v.getInt8(p):v.getUint8(p);y=f&2?v.getInt8(p+1):v.getUint8(p+1);p+=2}
   if(f&8){m=[F2(p),0,0,F2(p)];p+=2}else if(f&64){m=[F2(p),0,0,F2(p+2)];p+=4}else if(f&128){m=[F2(p),F2(p+2),F2(p+4),F2(p+6)];p+=8}
   const q=pdfGlyfPoints(v,base,loca,c,d+1,left,side);if(f&512)out.dx=q.dx||0;for(const k of q){const u=k[0],w=k[1];k[0]=m[0]*u+m[2]*w;k[1]=m[1]*u+m[3]*w}
   // Senza il segno 2 i due numeri sono punti da far combaciare; col segno 2048 anche lo spostamento va in scala.
   if(!(f&2)){const h=out[x],k=q[y];x=h&&k?h[0]-k[0]:0;y=h&&k?h[1]-k[1]:0}else if(f&2048){x*=Math.hypot(m[0],m[1]);y*=Math.hypot(m[2],m[3])}
   for(const k of q){k[0]+=x;k[1]+=y;out.push(k)}}while(f&32&&left.n>0);return out}
 const ends=[];for(let i=0;i<nc;i++)ends.push(v.getUint16(o+10+i*2));const np=nc?ends[nc-1]+1:0;if((left.p-=np)<0){left.cut=true;return out}const fl=new Uint8Array(np);let p=o+10+nc*2;p+=2+v.getUint16(p);
 for(let i=0;i<np;){const f=v.getUint8(p++);fl[i++]=f;if(f&8)for(let r=v.getUint8(p++);r--&&i<np;)fl[i++]=f}
 let c=0;for(let i=0;i<np;i++){const f=fl[i];if(f&2){const d=v.getUint8(p++);c+=f&16?d:-d}else if(!(f&16)){c+=v.getInt16(p);p+=2}out.push([c,0,f&1,0])}
 c=0;for(let i=0;i<np;i++){const f=fl[i];if(f&4){const d=v.getUint8(p++);c+=f&32?d:-d}else if(!(f&32)){c+=v.getInt16(p);p+=2}out[i][1]=c}
 for(const e of ends)if(out[e])out[e][3]=1;return out}
// Tra due punti fuori dalla curva c'è un punto sulla curva a metà; ogni quadratica diventa la cubica uguale.
function pdfQuad(P){if(P.length<2)return [];const k=P.findIndex(p=>p[2]),st=k<0?[(P[0][0]+P[1][0])/2,(P[0][1]+P[1][1])/2,1]:P[k],L=k<0?[...P.slice(1),P[0]]:[...P.slice(k+1),...P.slice(0,k)],out=[['M',st[0],st[1]]];let cur=st,c=null;
 const q=e=>{out.push(['C',cur[0]+(c[0]-cur[0])*2/3,cur[1]+(c[1]-cur[1])*2/3,e[0]+(c[0]-e[0])*2/3,e[1]+(c[1]-e[1])*2/3,e[0],e[1]]);cur=e};
 for(const p of L){if(p[2]){if(c)q(p);else{out.push(['L',p[0],p[1]]);cur=p}c=null}else{if(c)q([(c[0]+p[0])/2,(c[1]+p[1])/2]);c=p}}if(c)q(st);out.push(['Z']);return out}

// Operatori aritmetici dei charstring di tipo 2: quanti valori tolgono dalla pila e che cosa ci rimettono. tmp è la piccola memoria di put e get.
const PDF_MATH={__proto__:null,3:[2,(a,b)=>+(a&&b?1:0)],4:[2,(a,b)=>a||b?1:0],5:[1,a=>a?0:1],9:[1,Math.abs],10:[2,(a,b)=>a+b],11:[2,(a,b)=>a-b],12:[2,(a,b)=>a/b],14:[1,a=>-a],15:[2,(a,b)=>a===b?1:0],18:[1,()=>[]],20:[2,(v,i,t)=>{if(i>=0&&i<32)t[i]=v;return []}],21:[1,(i,t)=>t[i]||0],22:[4,(a,b,c,d)=>c<=d?a:b],23:[0,()=>.5],24:[2,(a,b)=>a*b],26:[1,a=>Math.sqrt(Math.max(0,a))],27:[1,a=>[a,a]],28:[2,(a,b)=>[b,a]],29:[1],30:[2]};
function pdfMath(s,e,tmp=[]){const [n,fn]=PDF_MATH[e];if(s.length<n)return s;const a=s.splice(s.length-n);if(e===29)s.push(s.at(-1-Math.max(0,a[0]))||0);else if(e===30){const [k,j]=a;if(k>0&&k<=s.length){const t=s.splice(-k),q=((j%k)+k)%k;s.push(...t.slice(k-q),...t.slice(0,k-q))}}else{const r=fn(...a,tmp);Array.isArray(r)?s.push(...r):s.push(r)}return s}
// CFF nudo o dentro OpenType, anche con i caratteri CID (FDArray e FDSelect). I suggerimenti per lo schermo si saltano.
function pdfCff(v){const o=0,idx=p=>{const n=v.getUint16(p);if(!n)return {n:0,end:p+2,at:()=>[0,0]};const os=v.getUint8(p+2),rd=k=>{let x=0;for(let i=0;i<os;i++)x=x*256+v.getUint8(p+3+k*os+i);return x},b=p+2+(n+1)*os;return {n,end:b+rd(n),at:i=>[b+rd(i),b+rd(i+1)]}};
 const dict=(a,b)=>{const d={},st=[];b=Math.min(b,a+65536);for(let p=a;p<b;){const c=v.getUint8(p);if(c<22){let k=c;p++;if(c===12)k=1200+v.getUint8(p++);d[k]=st.splice(0);continue}
   if(c===28){st.push(v.getInt16(p+1));p+=3}else if(c===29){st.push(v.getInt32(p+1));p+=5}else if(c===30){let s='',end=false;p++;while(!end&&p<b){const x=v.getUint8(p++);for(const h of [x>>4,x&15]){if(h===15){end=true;break}s+=h<10?h:['.','E','E-','','-'][h-10]}}st.push(parseFloat(s)||0)}
   else if(c>=32&&c<247){st.push(c-139);p++}else if(c>=247&&c<251){st.push((c-247)*256+v.getUint8(p+1)+108);p+=2}else if(c>=251&&c<255){st.push(-(c-251)*256-v.getUint8(p+1)-108);p+=2}else p++}return d};
 const names=idx(o+v.getUint8(o+2)),tops=idx(names.end),strs=idx(tops.end),gs=idx(strs.end),top=dict(...tops.at(0)),cs=idx(o+top[17][0]);
 const priv=pd=>{const out={subrs:{n:0},dw:0,nw:0};if(pd)try{const [size,off]=pd,P=dict(o+off,o+off+size);out.dw=P[20]?.[0]||0;out.nw=P[21]?.[0]||0;if(P[19])out.subrs=idx(o+off+P[19][0])}catch(e){}return out};
 const cid=!!top[1230],unit=1000;let fds=null,sel=()=>0;
 if(top[1236]){const fa=idx(o+top[1236][0]),s=o+top[1237][0],f=v.getUint8(s);fds=Array.from({length:Math.min(fa.n,256)},(_,i)=>{const d=dict(...fa.at(i)),r=priv(d[18]),m=d[1207];if(m)r.m=top[1207]?m:m.map(x=>x*unit);return r});
  sel=g=>{if(f===0)return v.getUint8(s+1+g);for(let i=0,n=v.getUint16(s+1);i<n;i++)if(g<v.getUint16(s+3+(i+1)*3))return v.getUint8(s+5+i*3);return 0}}
 // charset: per ogni glifo il numero del nome (SID) o il CID.
 const ids=[0],ch=top[15]?.[0]||0,row=s=>{for(const x of s.split(' ')){const [a,n]=x.split('+');for(let i=0;i<=(n||0);i++)ids.push(+a+i)}};if(ch===1&&!cid)row('1 229+9 13+2 99 239+9 27+1 249+17 109+1 267+51 158 155 163 319+7 150 164 169 327+51');else if(ch===2&&!cid)row('1 231+1 235+3 13+2 99 239+9 27+1 249+2 253+13 109+1 267+3 272 300+2 305 314+1 158 155 163 320+6 150 164 169 327+19');else if(ch>2)try{let p=o+ch;const f=v.getUint8(p++);while(ids.length<cs.n){const a=v.getUint16(p);p+=2;if(!f)ids.push(a);else{const n=f===1?v.getUint8(p++):v.getUint16((p+=2)-2);for(let i=0;i<=n&&ids.length<cs.n;i++)ids.push(a+i)}}}catch(e){}else for(let i=1;i<cs.n;i++)ids.push(i);
 const said=new Map(),own=i=>{let s=said.get(i);if(s===undefined){const [a,b]=strs.at(i);s='';for(let p=a;p<b&&p<a+127;p++)s+=String.fromCharCode(v.getUint8(p));said.set(i,s)}return s},nameOf=s=>s<391?PDF_SID[s]:s-391<strs.n?own(s-391):'';
 const byId=new Map(),byN=new Map();for(let g=ids.length-1;g>=0;g--){byId.set(ids[g],g);if(!cid)byN.set(pdfTry(()=>nameOf(ids[g]))||'',g)}
 const builtin=new Map(),en=top[16]?.[0]||0;
 if(!cid)if(en===1){const bySid=new Map(ids.map((s,g)=>[s,g]));for(const x of '32,1 33,229,1 36,231,7 44,13,2 47,99 48,239,9 58,27,1 60,249,3 65,253,4 73,258 76,259,3 82,263,2 86,266 87,109,1 89,267,2 93,270,33 161,304,2 166,307,4 172,312 175,313 178,314,1 182,316,2 188,158 189,155 190,163 191,319,6 200,326 201,150 202,164 203,169 204,327,51'.split(' ')){const [c,s,n]=x.split(',').map(Number);for(let i=0;i<=(n||0);i++)if(bySid.has(s+i))builtin.set(c+i,bySid.get(s+i))}}
 else if(!en)PDF_STANDARD.forEach((n,c)=>{if(n&&byN.has(n))builtin.set(c,byN.get(n))});
 else try{let p=o+en;const f=v.getUint8(p++),n=v.getUint8(p++);for(let i=0,g=1;i<n;i++){const c=v.getUint8(p++);for(let k=f&127?v.getUint8(p++):0,j=0;j<=k;j++)builtin.set(c+j,g++)}
  if(f&128)for(let n=v.getUint8(p++);n--;p+=3){const g=byN.get(nameOf(v.getUint16(p+1)));if(g!==undefined)builtin.set(v.getUint8(p),g)}}catch(e){}
 const P0=priv(top[18]),bias=n=>n<1240?107:n<33900?1131:32768,wide=new Map();
 const draw=(g,deep=0,warn)=>{if(g>=cs.n)return [];const pr=fds?fds[sel(g)]||fds[0]:P0,out=[],st=[];let x=0,y=0,stems=0,w=false,open=false,left=1e5;wide.set(g,pr.dw);
  const close=()=>{if(open)out.push(['Z']);open=false},mv=(dx,dy)=>{close();x+=dx;y+=dy;out.push(['M',x,y]);open=true},ln=(dx,dy)=>{x+=dx;y+=dy;out.push(['L',x,y])},cu=(a,b,e,f,h,k)=>{const x1=x+a,y1=y+b,x2=x1+e,y2=y1+f;x=x2+h;y=y2+k;out.push(['C',x1,y1,x2,y2,x,y])};
  // Il primo operatore che svuota la pila può avere in testa la larghezza del glifo.
  const take=()=>wide.set(g,pr.nw+st.shift()),wd=n=>{if(!w&&st.length>n)take();w=true};
  const tmp=[];const run=(a,b,d)=>{for(let p=a;p<b;){if(left--<0||out.length>1e5)throw Error('charstring');const b0=v.getUint8(p++);
    if(b0>=32||b0===28){if(b0===28){st.push(v.getInt16(p));p+=2}else if(b0<247)st.push(b0-139);else if(b0<251)st.push((b0-247)*256+v.getUint8(p++)+108);else if(b0<255)st.push(-(b0-251)*256-v.getUint8(p++)-108);else{st.push(v.getInt32(p)/65536);p+=4}continue}
    switch(b0){
     case 1:case 3:case 18:case 23:case 19:case 20:if(!w&&st.length%2)take();w=true;stems+=st.length>>1;st.length=0;if(b0===19||b0===20)p+=stems+7>>3;break;
     case 21:wd(2);mv(st.at(-2)||0,st.at(-1)||0);st.length=0;break;
     case 22:wd(1);mv(st.at(-1)||0,0);st.length=0;break;
     case 4:wd(1);mv(0,st.at(-1)||0);st.length=0;break;
     case 5:for(let i=0;i+1<st.length;i+=2)ln(st[i],st[i+1]);st.length=0;break;
     case 6:case 7:{let h=b0===6;for(const n of st){h?ln(n,0):ln(0,n);h=!h}st.length=0;break}
     case 8:for(let i=0;i+5<st.length;i+=6)cu(...st.slice(i,i+6));st.length=0;break;
     case 24:{let i=0;for(;i+7<st.length;i+=6)cu(...st.slice(i,i+6));if(i+1<st.length)ln(st[i],st[i+1]);st.length=0;break}
     case 25:{let i=0;for(;i+7<st.length;i+=2)ln(st[i],st[i+1]);if(i+5<st.length)cu(...st.slice(i,i+6));st.length=0;break}
     case 26:{let i=st.length%2,e=i?st[0]:0;for(;i+3<st.length;i+=4){cu(e,st[i],st[i+1],st[i+2],0,st[i+3]);e=0}st.length=0;break}
     case 27:{let i=st.length%2,e=i?st[0]:0;for(;i+3<st.length;i+=4){cu(st[i],e,st[i+1],st[i+2],st[i+3],0);e=0}st.length=0;break}
     case 30:case 31:{let h=b0===31;for(let i=0;i+3<st.length;i+=4){const f=st.length-i===5?st[i+4]:0;h?cu(st[i],0,st[i+1],st[i+2],f,st[i+3]):cu(0,st[i],st[i+1],st[i+2],st[i+3],f);h=!h}st.length=0;break}
     case 10:case 29:{const S=b0===10?pr.subrs:gs,i=st.pop()+bias(S.n);if(i>=0&&i<S.n&&d<10&&run(...S.at(i),d+1))return true;break}
     case 11:return false;
     case 14:{wd(st.length>3?4:0);close();
      // Accento scritto alla vecchia maniera: spostamento, lettera e accento nella codifica standard.
      if(st.length>3&&!deep){const [ax,ay,bc,ac]=st.slice(-4),pick=c=>byN.get(PDF_STANDARD[c])??0,keep=wide.get(g),A=draw(pick(bc),1),B=draw(pick(ac),1);out.push(...A,...pdfShift(B,[1,0,0,1,ax,ay]));wide.set(g,keep)}return true}
     case 12:{const e=v.getUint8(p++),s=st;if(e===35){cu(...s.slice(0,6));cu(...s.slice(6,12))}else if(e===34){cu(s[0],0,s[1],s[2],s[3],0);cu(s[4],0,s[5],-s[2],s[6],0)}else if(e===36){cu(...s.slice(0,5),0);cu(s[5],0,s[6],s[7],s[8],-(s[1]+s[3]+s[7]))}
      else if(e===37){const dx=s[0]+s[2]+s[4]+s[6]+s[8],dy=s[1]+s[3]+s[5]+s[7]+s[9];cu(...s.slice(0,6));Math.abs(dx)>Math.abs(dy)?cu(s[6],s[7],s[8],s[9],s[10],-dy):cu(s[6],s[7],s[8],s[9],-dx,s[10])}
      else if(PDF_MATH[e]){pdfMath(s,e,tmp);break}st.length=0;break}
     default:st.length=0}}return false};
  try{run(...cs.at(g),0)}catch(e){warn?.()}close();return pr.m&&!deep?pdfShift(out,pr.m):out};
 // Senza elenco dei nomi ma con una codifica propria, i nomi sono solo quelli di serie e non dicono il vero: conta il codice.
 const vague=!cid&&!top[15]&&en>1&&cs.n<229;
 return {kind:'cff',vague,matrix:top[1207]?.length===6?top[1207]:[.001,0,0,.001,0,0],glyphCount:cs.n,cid,builtin,cmap:()=>null,byName:n=>byN.get(n)??-1,nameAt:g=>cid?'':pdfTry(()=>nameOf(ids[g])),byCid:c=>cid?byId.get(c)??0:c,
  adv:g=>{if(!wide.has(g))try{draw(g)}catch(e){}return wide.get(g)??null},glyph:(g,warn)=>draw(g,0,warn)}}

// Type 1: la parte in chiaro (matrice e codifica) e quella cifrata, con i sottoprogrammi e i glifi.
function pdfType1(b){if(b.length>16e6)throw Error('Carattere troppo grande');if(b[0]===128){const parts=[];for(let p=0;b[p]===128&&b[p+1]<3;){const n=(b[p+2]|b[p+3]<<8|b[p+4]<<16|b[p+5]<<24)>>>0;parts.push(b.subarray(p+6,p+6+n));p+=6+n}b=pdfCat(...parts)}
 const open=(d,r,skip)=>{const o=new Uint8Array(Math.max(0,d.length-skip));for(let i=0;i<d.length;i++){const c=d[i];if(i>=skip)o[i-skip]=c^r>>8;r=(c+r)*52845+22719&65535}return o};
 const ee=pdfFind(b,'eexec');let s=ee<0?b.length:ee+5;const head=pdfLatin(b,0,s);while(PDF_CH[b[s]]===1)s++;let enc=b.subarray(s);
 if(enc.length>3&&[0,1,2,3].every(i=>pdfHex(enc[i])>=0||PDF_CH[enc[i]]===1))enc=new PdfLexer(pdfCat([60],enc)).hex().bytes;
 const p=ee<0?b:open(enc,55665,4),text=pdfLatin(p),len=/\/lenIV\s+(-?\d+)/.exec(text),iv=len?+len[1]:4,code=(at,n)=>{const d=p.subarray(at,at+n);return iv<0?d:open(d,4330,iv)};
 const subrs=[],names=[],list=[],byN=new Map(),split=text.indexOf('/CharStrings'),sub=/dup\s+(\d+)\s+(\d+)\s+(?:RD|-\||[^\s\d/]+) /g,chr=/\/([^\s/{}[\]()<>%]+)\s+(\d+)\s+(?:RD|-\||[^\s\d/]+) /g;let m;
 const s0=text.indexOf('/Subrs');if(s0>=0){sub.lastIndex=s0;while((m=sub.exec(text))&&(split<s0||m.index<split)){subrs[+m[1]]??=code(sub.lastIndex,+m[2]);sub.lastIndex+=+m[2]}}
 names.push('.notdef');list.push(new Uint8Array(0));if(split<0)return null;chr.lastIndex=split+12;while(m=chr.exec(text)){if(m[1]==='.notdef'){if(!byN.has('.notdef')){byN.set('.notdef',0);list[0]=code(chr.lastIndex,+m[2])}}else if(!byN.has(m[1])){byN.set(m[1],list.length);names.push(m[1]);list.push(code(chr.lastIndex,+m[2]))}chr.lastIndex+=+m[2]}
 const builtin=new Map(),ei=head.indexOf('/Encoding');
 if(/\/Encoding\s+StandardEncoding/.test(head)||ei<0)PDF_STANDARD.forEach((n,c)=>{if(byN.has(n))builtin.set(c,byN.get(n))});
 else for(const x of head.slice(ei).matchAll(/dup\s+(?:(\d+)#)?(\w+)\s*\/(\S+)\s+put/g)){const c=parseInt(x[2],x[1]||10);if(byN.has(x[3]))builtin.set(c,byN.get(x[3]))}
 const mt=/\/FontMatrix\s*\[([^\]]{1,300})\]/.exec(head)?.[1].trim().split(/\s+/).map(Number),wide=new Map();
 const draw=(g,deep=0,warn)=>{const out=[],st=[],ps=[];let x=0,y=0,open2=false,flex=null,left=1e5,sbx=0;
  const close=()=>{if(open2)out.push(['Z']);open2=false},mv=(dx,dy)=>{x+=dx;y+=dy;if(flex){flex.push(x,y);return}close();out.push(['M',x,y]);open2=true},begin=()=>{if(!open2){out.push(['M',x,y]);open2=true}};
  const ln=(dx,dy)=>{begin();x+=dx;y+=dy;out.push(['L',x,y])},cu=(a,b2,c,d,e,f)=>{begin();const x1=x+a,y1=y+b2,x2=x1+c,y2=y1+d;x=x2+e;y=y2+f;out.push(['C',x1,y1,x2,y2,x,y])};
  const run=(d,deepS)=>{for(let i=0;i<d.length;){if(left--<0||out.length>1e5)throw Error('charstring');const c=d[i++];
    if(c>=32){if(c<247)st.push(c-139);else if(c<251)st.push((c-247)*256+d[i++]+108);else if(c<255)st.push(-(c-251)*256-d[i++]-108);else{st.push(d[i]<<24|d[i+1]<<16|d[i+2]<<8|d[i+3]);i+=4}continue}
    const n=k=>st[k]||0;
    switch(c){
     case 13:x=sbx=n(0);wide.set(g,n(1));st.length=0;break;
     case 21:mv(n(0),n(1));st.length=0;break;case 22:mv(n(0),0);st.length=0;break;case 4:mv(0,n(0));st.length=0;break;
     case 5:ln(n(0),n(1));st.length=0;break;case 6:ln(n(0),0);st.length=0;break;case 7:ln(0,n(0));st.length=0;break;
     case 8:cu(n(0),n(1),n(2),n(3),n(4),n(5));st.length=0;break;case 30:cu(0,n(0),n(1),n(2),n(3),0);st.length=0;break;case 31:cu(n(0),0,n(1),n(2),0,n(3));st.length=0;break;
     case 9:close();st.length=0;break;
     case 10:{const f=subrs[st.pop()];if(f&&deepS<12&&run(f,deepS+1))return true;break}
     case 11:return false;case 14:close();return true;
     case 12:{const e=d[i++];
      if(e===12){const k=st.pop();st.push(st.pop()/k)}
      else if(e===16){const o=st.pop(),k=st.pop()||0,a=st.splice(Math.max(0,st.length-k));
       if(o===1)flex=[];else if(o===0&&flex){const f=flex;flex=null;if(f.length>=14){begin();out.push(['C',...f.slice(2,8)],['C',...f.slice(8,14)]);x=f[12];y=f[13]}}ps.push(...a.reverse())}
      else if(e===17)st.push(ps.shift()??0);
      else if(e===6){const [asb,ax,ay,bc,ac]=st,pick=q=>byN.get(PDF_STANDARD[q]),keep=wide.get(g);close();if(!deep){if(pick(bc)!==undefined)out.push(...draw(pick(bc),1));if(pick(ac)!==undefined)out.push(...pdfShift(draw(pick(ac),1),[1,0,0,1,sbx+ax-asb,ay]))}wide.set(g,keep);return true}
      else if(e===7){x=sbx=n(0);y=n(1);wide.set(g,n(2));st.length=0}else st.length=0;break}
     default:st.length=0}}return false};
  try{run(list[g],0)}catch(e){warn?.()}close();return out};
 return {kind:'type1',matrix:mt?.length===6&&mt.every(Number.isFinite)&&mt[0]?mt:[.001,0,0,.001,0,0],glyphCount:list.length,cid:false,builtin,nameAt:g=>names[g],cmap:()=>null,byName:n=>byN.get(n)??-1,byCid:c=>c,adv:g=>{if(!wide.has(g)&&list[g])draw(g);return wide.get(g)??null},glyph:(g,warn)=>draw(g,0,warn)}}

// Dal nome di un glifo al testo. Le lettere accentate si compongono dal nome (A + grave), il resto è in elenco.
const PDF_MARKS={__proto__:null,acute:'́',grave:'̀',circumflex:'̂',dieresis:'̈',tilde:'̃',ring:'̊',caron:'̌',cedilla:'̧',commaaccent:'̧',macron:'̄',breve:'̆',ogonek:'̨',dotaccent:'̇',hungarumlaut:'̋',dotbelow:'̣',hookabove:'̉'};
const PDF_NAMES=(()=>{const m=new Map(),add=(names,text)=>{const t=[...text];names.split(' ').forEach((n,i)=>m.set(n,t[i]))};
 add('space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash '+PDF_DIGITS+' colon semicolon less equal greater question at bracketleft backslash bracketright asciicircum underscore grave braceleft bar braceright asciitilde',' !"#$%&\'()*+,-./0123456789:;<=>?@[\\]^_`{|}~');
 add('nbspace exclamdown cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot sfthyphen registered macron degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright onequarter onehalf threequarters questiondown AE Eth multiply Oslash Thorn germandbls ae eth divide oslash thorn',' ¡¢£¤¥¦§¨©ª«¬-®¯°±²³´µ¶·¸¹º»¼½¾¿ÆÐ×ØÞßæð÷øþ');
 add('Dcroat dcroat Hbar hbar dotlessi Lslash lslash Eng eng OE oe Tbar tbar longs florin circumflex caron breve dotaccent ring ogonek tilde hungarumlaut kgreenlandic napostrophe Idotaccent Scommaaccent scommaaccent IJ ij Ldot ldot','ĐđĦħıŁłŊŋŒœŦŧſƒˆˇ˘˙˚˛˜˝ĸŉİȘșĲĳĿŀ');
 add('endash emdash horizontalbar underscoredbl quoteleft quoteright quotesinglbase quotereversed quotedblleft quotedblright quotedblbase dagger daggerdbl bullet onedotenleader twodotenleader ellipsis perthousand minute second guilsinglleft guilsinglright exclamdbl fraction zerosuperior foursuperior fivesuperior sixsuperior sevensuperior eightsuperior ninesuperior nsuperior','–—―‗‘’‚‛“”„†‡•․‥…‰′″‹›‼⁄⁰⁴⁵⁶⁷⁸⁹ⁿ');
 add('zeroinferior oneinferior twoinferior threeinferior fourinferior fiveinferior sixinferior seveninferior eightinferior nineinferior franc lira peseta Euro euro afii61289 numero afii61352 trademark Ohm estimated aleph Ifraktur Rfraktur weierstrass onethird twothirds oneeighth threeeighths fiveeighths seveneighths','₀₁₂₃₄₅₆₇₈₉₣₤₧€€ℓ№№™Ω℮ℵℑℜ℘⅓⅔⅛⅜⅝⅞');
 add('arrowleft arrowup arrowright arrowdown arrowboth arrowupdn arrowupdnbse carriagereturn arrowdblleft arrowdblup arrowdblright arrowdbldown arrowdblboth universal partialdiff existential emptyset Delta increment gradient element notelement suchthat product summation minus asteriskmath radical proportional infinity orthogonal angle logicaland logicalor intersection union integral therefore similar congruent approxequal notequal equivalence lessequal greaterequal propersubset propersuperset notsubset reflexsubset reflexsuperset circleplus circlemultiply perpendicular dotmath integraltp integralbt angleleft angleright lozenge','←↑→↓↔↕↨↵⇐⇑⇒⇓⇔∀∂∃∅∆∆∇∈∉∋∏∑−∗√∝∞∟∠∧∨∩∪∫∴∼≅≈≠≡≤≥⊂⊃⊄⊆⊇⊕⊗⊥⋅⌠⌡〈〉◊');
 add('filledbox H22073 H18543 filledrect triagup triagrt triagdn triaglf circle H18533 invbullet invcircle openbullet smileface invsmileface sun female male spade club heart diamond musicalnote musicalnotedbl house check apple ff ffi ffl fi fl','■□▪▬▲►▼◄○●◘◙◦☺☻☼♀♂♠♣♥♦♪♫⌂✓');
 add('Idot circlecopyrt circledR visiblespace mapsto negationslash similarequal minusplus followsorequal precedesorequal greatermuch lessmuch precedes follows prime triangle floorleft floorright ceilingleft ceilingright bardbl coproduct nabla turnstileleft turnstileright unionsq intersectionsq unionmulti circledot circledivide circlering circleminus arrowsoutheast arrownortheast arrownorthwest arrowsouthwest arrowbothv star flat natural sharp lscript epsilon1 pi1 rho1 triangleright triangleleft triangleinv arrowhookleft arrowhookright square checkmark maltese owner asteriskmath latticetop equivasymptotic subsetsqequal supersetsqequal wreathproduct section1 dagger1 arrowdblbothv arrowleftbothalf backslash1 slashbig radicalbig harpoonleftup harpoonrightup slurabove slurbelow hatwide tildewide vector','İ©®␣↦̸≃∓≽≼≫≪≺≻′△⌊⌋⌈⌉∥∐∇⊢⊣⊔⊓⊎⊙⊘∘⊖↘↗↖↙↕⋆♭♮♯ℓϵϖϱ▷◁▽↩↪□✓✠∋∗⊤≍⊑⊒≀§†⇕⇔\\/√↼⇀⌒⌣ˆ˜⃗');
 for(const [n,t] of [['ff','ff'],['ffi','ffi'],['ffl','ffl'],['fi','fi'],['fl','fl'],['IJ','IJ'],['ij','ij'],['dotlessj','ȷ']])m.set(n,t);
 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu1 nu xi omicron pi rho sigma1 sigma tau upsilon phi chi psi omega'.split(' ').forEach((n,i)=>{m.set(n,String.fromCharCode(0x3B1+i));if(n!=='sigma1'&&n!=='mu1'&&n!=='delta')m.set(n[0].toUpperCase()+n.slice(1),String.fromCharCode(0x391+i))});
 for(const [n,t] of [['Mu','Μ'],['alphatonos','ά'],['epsilontonos','έ'],['etatonos','ή'],['iotatonos','ί'],['omicrontonos','ό'],['upsilontonos','ύ'],['omegatonos','ώ'],['Alphatonos','Ά'],['Epsilontonos','Έ'],['Etatonos','Ή'],['Iotatonos','Ί'],['Omicrontonos','Ό'],['Upsilontonos','Ύ'],['Omegatonos','Ώ'],['iotadieresis','ϊ'],['upsilondieresis','ϋ'],['theta1','ϑ'],['phi1','ϕ'],['omega1','ϖ'],['Upsilon1','ϒ']])m.set(n,t);
 // Cirillico: i nomi afii sono in fila, con la ё fuori posto.
 for(let i=0;i<33;i++)for(const [a,u,yo] of [[10017,0x410,'Ё'],[10065,0x430,'ё']])m.set('afii'+(a+i),i===6?yo:String.fromCharCode(u+i-(i>6?1:0)));
 'ЂЃЄЅІЇЈЉЊЋЌЎ'.split('').forEach((c,i)=>{m.set('afii'+(10051+i),c);m.set('afii'+(10099+i),c.toLowerCase())});m.set('afii10145','Џ');m.set('afii10193','џ');m.set('afii10050','Ґ');m.set('afii10098','ґ');return m})();
function pdfGlyphText(n){if(!n||n==='.notdef'||n.length>200)return '';let t=PDF_NAMES.get(n);if(t!==undefined)return t;if(n.length===1)return n;
 const dot=n.indexOf('.');if(dot>0)return pdfGlyphText(n.slice(0,dot));if(dot===0)return '';if(n.includes('_'))return n.split('_').map(pdfGlyphText).join('');
 let m=/^uni((?:[0-9A-F]{4})+)$/i.exec(n);if(m)return m[1].match(/.{4}/g).map(h=>String.fromCharCode(parseInt(h,16))).join('');
 m=/^u([0-9A-F]{4,6})$/i.exec(n);if(m){const c=parseInt(m[1],16);return c<=0x10FFFF?String.fromCodePoint(c):''}
 m=/^([A-Za-z])([a-z]+)$/.exec(n);if(m&&PDF_MARKS[m[2]])return (m[1]+PDF_MARKS[m[2]]).normalize('NFC');
 m=/^(\w+?)(bigg?|Bigg?|display|text|wide)$/.exec(n);if(m){t=pdfGlyphText(m[1]);if(t)return t}
 m=/^(\w+?)(small|oldstyle|superior|inferior|fitted)$/.exec(n);if(m){t=pdfGlyphText(m[1]);return m[2]==='small'?t.toLowerCase():t}return ''}
// Il nome di un carattere: serve per WinAnsi e per cercare un glifo partendo dal testo.
const PDF_TEXT_NAME=(()=>{const m=new Map();for(const [n,t] of PDF_NAMES)if(!m.has(t))m.set(t,n);for(const b of 'AEIOUYaeiouyCcDdGgHhJjKkLlNnRrSsTtWwZz')for(const k of Object.keys(PDF_MARKS)){const t=(b+PDF_MARKS[k]).normalize('NFC');if(t.length===1&&!m.has(t))m.set(t,b+k)}return m})();
const pdfNameOf=t=>/^[A-Za-z]$/.test(t)?t:PDF_TEXT_NAME.get(t)||'';
const PDF_WINANSI=Array.from({length:256},(_,c)=>c<32?'':c===0xA0?'space':c===0xAD?'hyphen':pdfNameOf(new TextDecoder('windows-1252').decode(Uint8Array.of(c)))||(c>126?'bullet':''));
const PDF_ENCODINGS={__proto__:null,WinAnsiEncoding:PDF_WINANSI,MacRomanEncoding:PDF_MACROMAN,StandardEncoding:PDF_STANDARD,MacExpertEncoding:(()=>{const t=Array(256).fill(''),s='016d6e8h6f6g6h6i6j6k6l6m0d0e0f2r6n6o6p6q6r6s6t6u6v6w0r0s006y007000000000a300004e4b4j8w8x8y8z90910000000000007e31327f7g7h007i7j8r7l7m7n7o7p7q7r7s7t7u7v7w7x7y7z808182838485868788898a8b8c8d8e8f00007173000000009o9n9p9r9q9s9u9w9v9x9ya09za1a2a4a6a5a7a9a8adacaeaf00979d9c9f9h9g8j009j9b008l008n7a9e009m9lag009k0000ah009i998k9tab8v9a8i0000000000008u0000000000aa8q7k000000008g00ai00464k4p93949596989200757b7d0000767c740000000000778s8m8p7279786x6z8o8t';for(let i=0;i<s.length;i+=2){const k=parseInt(s.slice(i,i+2),36);if(k)t[32+i/2]=PDF_SID[k]}return t})()};
// Le codifiche asiatiche predefinite: il browser sa tradurle in Unicode; il font di sistema, o la mappa di quello incorporato, fa il resto.
const pdfAsian=n=>/RKSJ/.test(n)?'shift_jis':/^(78-)?EUC|^((78|Add|Ext|NWP)-)?[HV]$/.test(n)?'euc-jp':/^GB/.test(n)?'gb18030':/^(B5|HK|ETen|ETHK)/.test(n)?'big5':/^KSC/.test(n)?'euc-kr':'';
const pdfAt=(parts)=>{const t=Array(256).fill('');for(const [c,s] of parts)[...s].forEach((x,i)=>{if(x!=='\0')t[c+i]=x});return t},pdfRun=(a,n)=>Array.from({length:n},(_,i)=>String.fromCharCode(a+i)).join('');
// I caratteri di Symbol e ZapfDingbats quando il font non è incorporato.
const PDF_SYMBOL=pdfAt([[32,' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼'],[160,'€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪\0〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭']]);
const PDF_ZAPF=pdfAt([[32,' ✁✂✃✄☎✆✇✈✉☛☞'+pdfRun(0x270C,28)+'★'+pdfRun(0x2729,35)+'●❍■❏❐❑❒▲▼◆❖◗❘❙❚❛❜❝❞'],[161,pdfRun(0x2761,7)+'♣♦♥♠'+pdfRun(0x2460,10)+pdfRun(0x2776,30)+'➔→↔↕'+pdfRun(0x2798,24)],[241,pdfRun(0x27B1,14)]]);

// I nomi di ZapfDingbats (a1, a2, a202…) nell'ordine dei codici.
const PDF_ZAPF_AT=(()=>{const m=new Map(),s='1 2 202 3 4 5 119 118 117 11+5 105 17+11 6+4 29+45 203 75 204 76+3 81+3 97+3'.split(' ').concat(Array(34).fill(''),'101+3 106+2 112 111 110 109 120+41 163 164 196 165 192 166+6 162 173+6 193 180 199 181 200 182'.split(' '),'','201 183 184 197 185 194 198 186 195 187+4'.split(' '));let c=33;for(const x of s){if(!x){c++;continue}const [a,n]=x.split('+');for(let i=0;i<=(n||0);i++)m.set('a'+(+a+i),PDF_ZAPF[c++])}return m})();
// Larghezze dei 14 font standard da 32 a 126, per i PDF che non le scrivono: Helvetica, Times e i loro stili.
const PDF_STD_W=(()=>{const o={
 h:'278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556*10 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 1000 222 333 1000',
 hb:'278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556*10 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 1000 278 500 1000',
 t:'250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278 500*10 278 278 564 564 564 444 921 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611 333 278 333 469 500 333 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444 480 200 480 541 350 500 1000 333 444 1000',
 tb:'250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278 500*10 333 333 570 570 570 500 930 722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667 333 278 333 581 500 333 500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444 394 220 394 520 350 500 1000 333 500 1000',
 ti:'250 333 420 500 500 833 778 214 333 333 500 675 250 333 250 278 500*10 333 333 675 675 675 500 920 611 611 667 722 611 611 722 722 333 444 667 556 833 667 722 611 722 611 500 556 722 611 833 611 556 556 389 278 389 422 500 333 500 500 444 500 444 278 500 500 278 278 444 278 722 500 500 500 500 389 389 278 500 444 667 444 444 389 400 275 400 541 350 500 889 333 556 889',
 tbi:'250 389 555 500 500 833 778 278 333 333 500 570 250 333 250 278 500*10 333 333 570 570 570 500 832 667 667 667 722 667 667 722 778 389 500 667 611 889 722 722 611 722 667 556 611 722 667 889 667 611 611 333 278 333 570 500 333 500 500 444 500 444 333 500 556 278 278 500 278 778 556 500 500 500 389 389 278 556 444 667 500 444 389 348 220 348 570 350 500 1000 333 500 1000'};
 for(const k in o)o[k]=o[k].split(' ').flatMap(w=>w.includes('*')?Array(+w.split('*')[1]).fill(+w.split('*')[0]):+w);return o})();
// Segni meno comuni: prima i caratteri, poi le larghezze in base 36, due cifre l'uno (fi e fl in fondo).
const pdfTwo=s=>s.match(/../g).map(v=>parseInt(v,36)),PDF_RARE="ÆÐŒØÞ´æ˘¦ˇ¸ˆ©°¨÷˙ı¡⁄ß‹›˝íîïì¬ł¯−×œ˛½¼¹ªºø¶·‰±¿®˚¾³˜™²Łðµþ",PDF_RARE_W={h:pdfTwo('rsk2rslmij99op9978999999khb499g8997q994ngz9999997q7q7q7qg86699g8g8q899n6n699aaa5gzex7qrsg8gzkh99n69999rs99fgfgfgfgdwdw'),hb:pdfTwo('rsk2rslmij99op997s999999khb499g8997q994ngz9999997q7q7q7qg87q99g8g8q899n6n699aaa5gzfg7qrsg8gzkh99n69999rs99gzgzgzgzgzgz'),t:pdfTwo('opk2opk2fg99ij995k999999l4b499fo997q994ndw9999997q7q7q7qfo7q99fofok299kuku8c7o8mdwcl6yrsfoccl499ku8c99r88cgzdwdwdwfgfg'),tb:pdfTwo('rsk2rslmgz99k29964999999krb499fu997q994nfg9999997q7q7q7qfu7q99fufuk299kuku8c8c96dwf06yrsfudwkr99ku8c99rs8cijdwfgfgfgfg'),ti:pdfTwo('opk2q8k2gz99ij997n999999l4b499ir997qat4ndw9999997q7q7q7qir7q99iririj99kuku8c7o8mdwej6yrsirdwl499ku8c99r88cfgdwdwdwdwdw'),tbi:pdfTwo('q8k2q8k2gz99k29964999999krb499fu997qat4ndw9999997q7q7q7qgu7q99gufuk299kuku8c7e8cdwdw6yrsfudwkr99ku8c99rs8cgzdwg0dwfgfg')};
const PDF_SYMBOL_W=pdfTwo('6y99jtdwf9n5lmc79999dwf96yf96y7qdwdwdwdwdwdwdwdwdwdw7q7qf9f9f9ccf9k2ijk2h0gzl7grk299hjk2j2opk2k2lcklfggggzj6c7lchxm3gz99nz99iadwdwhjf9f9dqc7ehbfgr95grf9f9g0ehf9f9ehf9grc7g0jtj2dpj2dqdc5kdcf9000000000000000000000000000000000000000000000000000000000000000000kuh86vf94njtdwkxkxkxkxsyrfgrrfgrb4f9bff9f9jtdqcsf9f9f9f9rsgrrsiamvj2m3rflclcmvlclcjtjtjtjtjtjtjtlcjtlylyoqmvf96yjtgrgrsyrfgrrfgrdq95lylylujtaoaoaoaoaoaodqdqdqdq00957mj2j2j2aoaoaoaoaoaodqdqdq'),PDF_ZAPF_W=pdfTwo('7qr2qpr2r8jzlxlylzj6qoq3f9nrpbpxpbq9r2kznil6l5fvitl7l4l3kydqfcexg1j8lulwlwlym1m2momvlxndmvn5mon3pnkok3ktlym0jblklcm0l3jnjoiyjhmymnlxlxjnj3jcj5lulvjtlzltlzo9l5l6l6l3l3ososlwlsc63u7pbjawawikik00auau8t8t7o7oe5e5bebe6i6i9a9a00000000000000000000000000000000000000kcf4f4paijl4l4lkgjjahelwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwlwounas8cqkspokspiprpspsn6o9n0popophpupvcvojn8n8o3o3jcjcoa00oal4qalfo1lfooqvoon3o9prqypi');
function pdfStdWidth(set,text){if(set==='c')return 600;const w=PDF_STD_W[set],r=text==='fi'?PDF_RARE.length:text==='fl'?PDF_RARE.length+1:text?PDF_RARE.indexOf(text):-1;if(r>=0)return PDF_RARE_W[set][r];const c=(text||' ').normalize('NFD').charCodeAt(0);if(c>=32&&c<127)return w[c-32];const i='•–—’“…'.indexOf(text==='‘'||text==='‚'?'’':text==='”'||text==='„'?'“':text);return text&&i>=0?w[95+i]:set[0]==='h'?556:500}

// Un carattere del sistema al posto di un font non incorporato: famiglia, peso e stile dal nome e dai segni del descrittore.
function pdfSystemFont(name,flags){const n=name.slice(0,200).replace(/^[A-Z]{6}\+/,''),low=n.toLowerCase().replace(/[\s_]/g,''),bold=/bold|black|heavy|demi|(?:^|[-,])b(?:i|d|$)/.test(low)||!!(flags&0x40000),italic=/italic|oblique|kursiv|(?:^|[-,])b?i(?:t|$)/.test(low)||!!(flags&64);let set='',std=true,family;
 const base=low.replace(/[-,].*$/,'').replace(/(?:psmt|mt|ps)$/,'').replace(/(?:bold|italic|oblique|roman|regular)+$/,'');
 if(/^(helvetica|arial)$/.test(base)){set='h'+(bold?'b':'');family='Helvetica, Arial, sans-serif'}
 else if(/^(times|timesnew|timesnewroman)$/.test(base)||low.startsWith('timesnewroman')){set='t'+(bold?'b':'')+(italic?'i':'');family='"Times New Roman", Times, serif'}
 else if(/^(courier|couriernew)$/.test(base)||low.startsWith('couriernew')){set='c';family='"Courier New", Courier, monospace'}
 else if(base==='symbol'){family='Symbol, "Segoe UI Symbol", serif'}else if(base==='zapfdingbats'){family='"Zapf Dingbats", "Segoe UI Symbol", sans-serif'}
 else{std=false;const clean=n.replace(/[-,].*$/,'').replace(/[^\w ]/g,'').replace(/(?:PSMT|MT|PS)$/,''),kind=flags&1?'monospace':flags&2?'serif':'sans-serif';family=(clean?`"${clean}", "${clean.replace(/([a-z])([A-Z])/g,'$1 $2')}", `:'')+(kind==='serif'?'"Times New Roman", ':kind==='monospace'?'"Courier New", ':'Helvetica, Arial, ')+kind;set=flags&1?'c':(flags&2?'t':'h')+(bold?'b':'')+(flags&2&&italic?'i':'')}
 return {family,weight:bold?700:400,style:italic?'italic':'normal',set,std,symbol:base==='symbol'?PDF_SYMBOL:base==='zapfdingbats'?PDF_ZAPF:null}}

// Mappe CMap: gli intervalli dei codici e le corrispondenze verso CID o testo, lette con lo stesso lettore degli oggetti.
function pdfCMap(b){const m={spaces:[],chars:new Map(),ranges:[],wmode:0,use:'',base:null,none:[]},lx=new PdfLexer(b),num=s=>{let v=0;for(const c of s.bytes)v=v*256+c;return v};let last=null,kind='',args=[];
 const flush=()=>{for(let i=0;i<args.length;){const a=args[i],z=args[i+1];if(!(a instanceof PdfStr)){i++;continue}
   if(kind==='char'){if(z===undefined)break;if(m.chars.size<2e5)m.chars.set(num(a),z);i+=2}
   else{if(!(z instanceof PdfStr)){i++;continue}if(kind==='space'){if(a.bytes.length>0&&a.bytes.length<5&&m.spaces.length<100)m.spaces.push({n:a.bytes.length,lo:a.bytes,hi:z.bytes})}else if(args[i+2]!==undefined&&(kind==='none'?m.none.length<1000:m.ranges.length<2e5))(kind==='none'?m.none:m.ranges).push([num(a),num(z),args[i+2]]);i+=kind==='space'?2:3}}args=[]};
 for(let i=0;i<1e6;i++){const o=lx.next();if(o===PDF_EOF){if(kind)flush();break}
  if(o instanceof PdfOp){const w=/^(begin|end)(codespacerange|cidrange|cidchar|bfrange|bfchar|notdefrange)$/.exec(o.op);if(w){if(kind)flush();kind=w[1]==='begin'?w[2]==='codespacerange'?'space':w[2]==='notdefrange'?'none':w[2].slice(-4)==='char'?'char':'range':'';args=[]}else if(o.op==='usecmap'&&last instanceof PdfName)m.use=last.name;else if(o.op==='def'&&m.w&&typeof last==='number')m.wmode=last}
  else if(kind)args.push(o);m.w=m.w&&typeof o==='number'||pdfIsName(o,'WMode');last=o}
 m.ranges.sort((a,c)=>a[0]-c[0]);
 m.find=c=>{if(m.chars.has(c))return [m.chars.get(c),0];let lo=0,hi=m.ranges.length-1,at=-1;while(lo<=hi){const k=lo+hi>>1;if(m.ranges[k][0]<=c){at=k;lo=k+1}else hi=k-1}for(let k=at;k>=0&&k>at-8;k--)if(c<=m.ranges[k][1])return [m.ranges[k][2],c-m.ranges[k][0]];const b=m.base?.find(c);if(b)return b;for(const [a,z,v] of m.none)if(c>=a&&c<=z)return [v,0];return null};
 return m}
const pdfUtf16=b=>{let s='';if(b.length===1)return String.fromCharCode(b[0]);for(let i=0;i+1<b.length;i+=2)s+=String.fromCharCode(b[i]<<8|b[i+1]);return s};
// Il testo di un codice secondo ToUnicode; null se la mappa non lo dice.
function pdfToText(m,c){const f=m?.find(c);if(!f)return null;let [v,k]=f;if(Array.isArray(v)){v=v[k];k=0}if(typeof v==='number')return pdfTry(()=>String.fromCodePoint(v+k));if(!(v instanceof PdfStr)||!v.bytes.length)return null;
 let s=pdfUtf16(v.bytes);if(k){const l=s.charCodeAt(s.length-1)+k;s=s.slice(0,-1)+String.fromCharCode(l)}return s.replace(/\0/g,'')||null}

// Il font di un dizionario, pronto per disegnare e per leggere: decode divide una stringa in glifi con larghezza, gid e testo.
async function pdfFont(doc,dict){const key=(...a)=>doc.key(dict,...a),sub=(await key('Subtype'))?.name,name=((await key('BaseFont'))?.name||'').slice(0,200),font={face:null,css:null,vertical:false,type3:null,name};
 const tu=await key('ToUnicode');let toUni=null;if(tu instanceof PdfStream)try{toUni=pdfCMap(await doc.stream(tu))}catch(e){doc.warn('mappa-del-testo-illeggibile',name)}else if(pdfIsName(tu,'Identity-H'))toUni={find:c=>[c,0]};
 let d=dict;if(sub==='Type0'){d=(await doc.list(await key('DescendantFonts')))[0]||await key('DescendantFonts');if(!(d instanceof PdfDict))d=new PdfDict()}
 const desc=await doc.key(d,'FontDescriptor'),flags=Number(await doc.key(desc,'Flags'))||0,file=await doc.key(desc,'FontFile','FontFile2','FontFile3');
 font.css=pdfSystemFont(name||(await doc.key(desc,'FontName'))?.name||'',flags);font.bold=/bold|black|heavy|demi|medi(?!um)|cmb[xs]/i.test(name)||(flags&0x40000)>0||await doc.key(desc,'FontWeight')>=600;let broken=false;
 if(file instanceof PdfStream)try{font.face=pdfFontFile(await doc.stream(file),()=>doc.warn('glifo-illeggibile',name))}catch(e){broken=true;doc.warn('font-illeggibile',name)}
 const face=font.face,lost=()=>{if(!face&&!broken&&!font.css.std&&sub!=='Type3')doc.warn('font-sostituito',name.replace(/^[A-Z]{6}\+/,''))};
 const memo=new Map();
 if(sub==='Type0'){await pdfCidFont(doc,dict,d,font,toUni,memo,lost);return font}

 // Font semplici: un byte per glifo. La codifica dà un nome a ogni codice, il font dà il glifo a ogni nome.
 const en=await key('Encoding'),based=en instanceof PdfDict?(await doc.key(en,'BaseEncoding'))?.name:en?.name,diff=new Map();let at=0;
 for(const x of en instanceof PdfDict?await doc.list(en.get('Differences')):[]){if(typeof x==='number')at=x;else if(x instanceof PdfName)diff.set(at++,x.name)}
 const sys=font.css,table=PDF_ENCODINGS[based]||null,symbolic=!!(flags&4)&&!(flags&32),tt=face?.kind==='truetype',own=face&&!tt?new Map([...face.builtin].map(([c,g])=>[c,g])):null;
 if(tt&&!face.mapped)doc.warn('font-incompleto',name);
 const nameOf=c=>diff.get(c)??(table?table[c]:face||sys.symbol?'':PDF_STANDARD[c])??'';
 const direct=c=>{const s=face.cmap(3,0),m=face.cmap(1,0)||face.cmap(0,0)||face.cmap(1,1),u=face.cmap(3,1)||face.cmap(0,3)||face.cmap(0,1)||face.cmap(3,10);return s&&(s(c)||s(0xF000+c)||s(0xF100+c)||s(0xF200+c))||m&&m(c)||u&&u(pdfGlyphText(PDF_WINANSI[c]).codePointAt(0)||c)||(s||m||u?0:c<face.glyphCount?c:0)};
 const named=n=>{if(!n)return 0;const u=pdfGlyphText(n),cp=u.codePointAt(0),a=face.cmap(3,1)||face.cmap(0,3)||face.cmap(0,1)||face.cmap(3,10);let g=a&&u&&a(cp);if(g)return g;const m=face.cmap(1,0),k=PDF_MACROMAN.indexOf(n);g=m&&k>=0&&m(k);if(g)return g;g=face.byName(n);return g>0?g:0},numbered=n=>{const x=/^(?:g|gid|glyph|cid)(\d+)$/.exec(n);return x&&+x[1]<face.glyphCount?+x[1]:0};
 const gid=c=>{if(!face)return 0;const n=nameOf(c);
  if(tt){if(symbolic&&!diff.has(c)&&(face.cmap(3,0)||face.cmap(1,0)))return direct(c)||named(n);return (table||diff.has(c)?named(n):0)||(symbolic?direct(c)||numbered(n):numbered(n)||direct(c))}
  if(n){const g=face.byName(n);if(g>=0)return g;const alt=pdfNameOf(pdfGlyphText(n));if(alt&&face.byName(alt)>=0)return face.byName(alt)}
  return own.get(c)??(face.cid?face.byCid(c):0)};
 const textOf=(c,g)=>pdfToText(toUni,c)??(pdfGlyphText(nameOf(c))||(sys.symbol&&!face?sys.symbol[c]:'')||(own&&g&&!nameOf(c)?pdfGlyphText(face.vague?PDF_STANDARD[c]:face.nameAt(g)):'')||(c>31&&(sub==='Type3'||!diff.has(c)&&!(face&&!tt))?pdfGlyphText(PDF_WINANSI[c]):''));
 const W=await key('Widths'),list=Array.isArray(W)?await doc.list(W):null,firstC=Number(await key('FirstChar'))||0,miss=await doc.key(desc,'MissingWidth');
 if(sub==='Type3'){const procs=await key('CharProcs'),m=await doc.list(await key('FontMatrix')),res=await key('Resources');font.type3={procs:procs instanceof PdfDict?procs:new PdfDict(),matrix:m.length===6&&m.every(x=>typeof x==='number')?m:[.001,0,0,.001,0,0],resources:res instanceof PdfDict?res:null}}
 lost();
 const unit=font.type3?font.type3.matrix[0]*1000:1,width=(c,g,t)=>{const w=list?.[c-firstC];if(typeof w==='number')return w*unit;if(list&&desc)return typeof miss==='number'?miss:0;const a=face?.adv(g);if(a!=null)return a*face.matrix[0]*1000;if(typeof miss==='number'&&miss)return miss;return font.type3?0:sys.symbol?(sys.symbol===PDF_ZAPF?PDF_ZAPF_W:PDF_SYMBOL_W)[sys.symbol.indexOf(t)-32]||600:pdfStdWidth(sys.set||'h',nameOf(c)==='.notdef'?'':t)};
 font.decode=s=>{const out=[];for(const c of s.bytes){let g=memo.get(c);if(!g){const id=gid(c),t=textOf(c,id);const drawn=face?t:(sys.symbol===PDF_ZAPF&&PDF_ZAPF_AT.get(nameOf(c)))||pdfGlyphText(nameOf(c))||(nameOf(c)?'':t);g={code:c,width:width(c,id,drawn),gid:id,text:t,draw:drawn,space:c===32,name:nameOf(c)};memo.set(c,g)}out.push(g)}return out};
 // Font non incluso con nome cinese, di Taiwan, giapponese o coreano (anche scritto nella codifica del paese) e senza mappa del testo: le scritte che, lette a coppie di byte, sono tutte valide in quella codifica si leggono così.
 const old=!face&&!toUni&&!diff.size&&(sub==='TrueType'||sub==='Type1')&&pdfLegacy(name||(await doc.key(desc,'FontName'))?.name||'');
 if(old){const one=font.decode,dec=new TextDecoder(old,{fatal:true}),pair=new Map();font.decode=s=>{const b=s.bytes;if(!b.some(x=>x>127))return one(s);try{dec.decode(b)}catch(e){return one(s)}const out=[];
  for(let i=0;i<b.length;i++){const c=b[i];if(c<128||old==='shift_jis'&&c>160&&c<224){out.push(...one(new PdfStr(b.subarray(i,i+1))));continue}const k=c*256+b[i+1];let g=pair.get(k);
   if(!g){let t='';try{t=dec.decode(b.subarray(i,i+2))}catch(e){}const w=width(c,0,t)+width(b[i+1],0,t);g={code:k,width:w,gid:0,text:t,draw:t,space:false,name:''};pair.set(k,g)}out.push(g);i++}return out}}
 return font}
// Il paese di un font dal nome, scritto in lettere latine o nella codifica del paese: la codifica a due byte che usa.
const PDF_LEGACY=[['gbk',/GB2312|GBK|GB18030|SimSun|NSimSun|SimHei|SimKai|KaiTi|FangSong|STSong|STHeiti|STKaiti|宋体|黑体|楷体|仿宋|新宋体/i],['big5',/Big5|MingLiU|PMingLiU|DFKai|細明體|新細明體|標楷體/i],['shift_jis',/MS-?P?Mincho|MS-?P?Gothic|MS-?UI-?Gothic|ＭＳ|明朝|ゴシック/i],['euc-kr',/Batang|Gulim|Dotum|Gungsuh|바탕|굴림|돋움|궁서/i]];
function pdfLegacy(n){const b=Uint8Array.from(n,c=>c.charCodeAt(0)&255),hi=b.some(x=>x>127);for(const [e,r] of PDF_LEGACY){let t=n;if(hi)try{t=new TextDecoder(e,{fatal:true}).decode(b)}catch(x){continue}if(r.test(t))return e}return ''}
// Le raccolte asiatiche di Adobe seguono l'ordine degli standard nazionali: bastano i punti di partenza, i caratteri li dà il browser.
// Ogni tratto: codice (esadecimale), CID di partenza, caratteri assegnati di seguito.
const PDF_CIDS={Japan1:[231,'euc-jp','a1a1 633 492 b0a1 1125 6353 f4a5 8284 2 '+'7479 7481 7491 7495 7503 7499 7507 7523 7515 7531 7539 7480 7482 7494 7498 7506 7502 7514 7530 7522 7538 7554 7511 7526 7519 7534 7542 7508 7527 7516 7535 7545'.split(' ').map((v,i)=>(0xa8a1+i).toString(16)+` ${v} 1`).join(' '),'shift_jis','8740 7555 32 8761 8038 1 8762 7588 1 8763 8040 1 8764 7590 1 8765 8042 1 8766 7592 2 8768 8044 1 8769 7595 2 876b 8043 1 876c 7598 2 876e 8047 1 876f 7601 7 877e 8323 1 8780 7608 4 8784 8055 1 8785 7613 11 8793 7624 7 879b 7631 2 fa40 8092 10 fa55 8005 3 fa5c 8359 115 fad1 8474 244'],
 GB1:[813,'gbk','a1a1 96 94 a2b1 190 50 a2e5 240 10 a2f1 250 12 a3a1 262 177 a5a1 439 86 a6a1 525 24 a6c1 549 53 a7a1 602 33 a7d1 635 33 a8a1 668 32 a8c5 700 38 a9a4 738 76 b0a1 940 3755 d8a1 4695 3008'],
 Korea1:[8094,'euc-kr','a1a1 101 308 a4d5 409 3027 caa1 3436 4620'],
 CNS1:[13648,'big5','a140 99 25 a159 13743 4 a15d 128 119 a1f6 248 1 a1f7 247 1 a1f8 249 254 a3bd 503 3 a440 595 1412 acfe 2431 1 ad40 2007 424 afd0 2432 1876 bbc8 4309 387 be52 4308 1 be53 4696 525 c1ab 5222 189 c2cb 5221 1 c2cc 5411 84 c361 5496 54 c3b9 5551 1 c3ba 5550 1 c3bb 5552 90 c456 5495 1 c457 5642 354 c6a1 506 30 c6bf 537 25 c6d8 13747 7 c6df 6036 1 c6e0 13754 302 c940 5996 10 c94a 628 1 c94b 6006 33 c96c 6040 48 c9be 6039 1 c9bf 6088 46 c9ed 6135 167 caf7 6134 1 caf8 6302 1840 d6cc 8788 1 d6cd 8143 108 d77a 8889 1 d77b 8251 537 dadf 8142 1 dae0 8789 100 dba7 8890 399 ddfc 9089 1 ddfd 9289 1637 e8a3 10927 146 e976 11074 287 eb5b 11362 116 ebf1 10926 1 ebf2 11478 137 ecde 11073 1 ecdf 11615 104 edaa 11720 222 eeeb 12308 1 eeec 11942 198 f056 11719 1 f057 12140 82 f0cb 11361 1 f0cc 12222 86 f163 12309 8 f16b 12640 1 f16c 12317 153 f268 12783 1 f269 12470 56 f2c3 12527 113 f375 12641 142 f466 12784 45 f4b5 12526 1 f4b6 12829 71 f4fd 12901 194 f663 12900 1 f664 13095 490 f977 13586 43 f9c4 13585 1 f9c5 13629 1 f9c6 13641 1 f9c7 13630 11 f9d2 13642 4 f9d6 14056 41']};
// Le forme verticali: i caratteri nell'ordine dei loro CID.
const PDF_TALL={Japan1:'7887、。￣＿ー―‐～∥｜…‥（）〔〕［］｛｝〈〉《》「」『』【】＝ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ 8268， 8274． 8270〓',GB1:'573，。、：；！？（）〔〕〈〉《》「」『』〖〗【】｛｝—…＿ 7704～‖ 7706〓．＝［］￣',Korea1:'8056、。 8058‥―‐∥～〔〕〈〉《》「」『』【】〓！（），．：；＜＝＞？［］＿｛｜｝￣ 8320…',CNS1:'130（） 134｛｝ 138〔〕 142【】 146《》 150〈〉 154「」 158『』 13646…'};
function pdfCids(name){const e=Object.hasOwn(PDF_CIDS,name)?PDF_CIDS[name]:null;if(!e||e.text)return e;const text=e.text=[],cid=e.cid=new Map(),tall=e.tall=new Map(),put=(c,t)=>{text[c]??=t;if(!cid.has(t))cid.set(t,c)};
 for(let c=32;c<127;c++){put(c-31,String.fromCharCode(c));text[e[0]+c-32]??=String.fromCharCode(c)}for(const x of PDF_TALL[name].split(' ')){const [,c,l]=/^(\d+)(.+)$/.exec(x);[...l].forEach((t,i)=>{tall.set(t,+c+i);text[+c+i]??=t})}if(name==='GB1')text[7716]=' ';if(name==='Japan1'){for(let i=0;i<63;i++)put(327+i,String.fromCharCode(0xFF61+i));text[61]='¥'}
 for(let i=1;i<e.length;i+=2){const by=new TextDecoder(e[i]),r=e[i+1].split(' '),kr=e[i]==='euc-kr',low=kr||e[i]==='gbk'||e[i]==='euc-jp'?0xA1:0x40,top=e[i]==='shift_jis'?0xFC:0xFE;
  for(let k=0;k<r.length;k+=3){let h=parseInt(r[k],16),c=+r[k+1],n=+r[k+2];const b=[],next=()=>{const l=h&255;h=l===0x7E?h+(top===0xFC?2:0x23):l===top?(h&0xFF00)+0x100+low:h+1};for(let j=0,m=n===1?1:n*1.4+200;j<m&&h<0xFFFF;j++){b.push(h>>8,h&255,10);next()}
   for(const t of by.decode(Uint8Array.from(b)).split('\n')){if(!n)break;if(!t||t.includes('\ufffd')||kr&&(t==='\u3164'||t>='\uF900'&&t<'\uFA0C'))continue;put(c++,t);n--}}}
 if(name==='Japan1')for(const [a,b] of ['〜～','‖∥','−－','¢￠','£￡','¬￢','—―'])if(!cid.has(a)&&cid.has(b))cid.set(a,cid.get(b));
 if(name==='Korea1')for(let u=0xAC00,c=9333;u<0xD7A4;u++){const t=String.fromCharCode(u);if(!cid.has(t))put(c++,t)}
 return e}
// L'ordine dei glifi nei font Microsoft comuni: quello del Macintosh senza lo spazio fisso, poi le lettere dell'Europa centrale e i segni del DOS.
const PDF_ORDER='¯·ĂăĄąĎďĐĘęĚěĹĺĽľĿŀŃńŇňŐőŔŕŘřŚśŢţŤťŮůŰűŹźŻżΓΘΦαδεστφ‗‼ⁿ₧←↑→↓↔↕↨∟∩≡⌂⌐⌠⌡─│┌┐└┘├┤┬┴┼═║╒╓╔╕╖╗╘╙╚╛╜╝╞╟╠╡╢╣╤╥╦╧╨╩╪╫╬▀▄█▌▐░▒▓■▬▲►▼◄○◘◙☺☻☼♀♂♠♣♥♦♪♫Ĳĳŉ′″℅';
const pdfOrder=(c,name)=>/trebuchet|impact|black|comic/i.test(name)?pdfGlyphText(PDF_MAC[c]):c<229?pdfGlyphText(PDF_MAC[c<172?c:c+1]):PDF_ORDER[c-229]||'';
// Valori per codice: i tratti corti si scrivono uno per uno, quelli lunghi restano tratti. Vince il singolo, poi il primo tratto.
function pdfSpans(){const m=new Map(),l=[];return {used:()=>m.size||l.length,one:(c,v)=>m.set(c,v),span:(a,b,v)=>{if(!(a>=0&&b<65536))return;if(b-a<16){for(let c=a;c<=b;c++)if(!m.has(c))m.set(c,v)}else if(l.length<5000)l.push([a,b,v])},get:c=>{const v=m.get(c);if(v!==undefined)return v;for(const s of l)if(c>=s[0]&&c<=s[1])return s[2]}}}
async function pdfCidFont(doc,dict,d,font,toUni,memo,lost){const face=font.face,en=await doc.key(dict,'Encoding');let map=null,uni=false,n=en?.name||'';
 if(en instanceof PdfStream){map=pdfCMap(await doc.stream(en));const w=await doc.key(en,'WMode');if(typeof w==='number')map.wmode=w;font.vertical=map.wmode===1;n=map.use;let m=map,e=en;for(let i=0;i<6;i++){const u=await doc.key(e,'UseCMap');if(u instanceof PdfName)n=u.name;if(!(u instanceof PdfStream)||u===e)break;m=m.base=pdfCMap(await doc.stream(e=u));n=m.use;if(!map.spaces.length)map.spaces=m.spaces}}
 else font.vertical=/(^|-)V$/.test(n);
 uni=/^Uni\w+-(UCS2|UTF16)-/.test(n);const asia=pdfAsian(n),by=asia&&new TextDecoder(asia),look=face&&(uni||asia)?face.cmap?.(3,10)||face.cmap?.(3,1)||face.cmap?.(0,3)||face.cmap?.(0,4):null;
 const si=await doc.key(d,'CIDSystemInfo'),so=await doc.key(si,'Ordering'),set=pdfCids(so instanceof PdfStr?pdfLatin(so.bytes):''),half=/RKSJ|EUC|B5|HW/.test(n)&&!/90msp|90pv|83pv|GBKp|pc-|ETenms|HK/.test(n)&&set?set[0]:1;
 const seven=/^((78|Add|Ext|NWP|GB|GBT|KSC)-)?[HV]$/.test(n)?128:0,tall=font.vertical&&set?.tall;
 const toCid=t=>{const v=tall&&tall.get(t);if(v)return v;const c=t.length===1?t.charCodeAt(0):0;if(uni&&set===PDF_CIDS.Japan1){if(half>1)return c===92?8719:c>31&&c<127?c-32+half:set.cid.get(t)??0;const i=(n.includes('UTF16')?'\\—|~‘’“”':'\\—').indexOf(t);if(t&&i>=0)return [97,138,99,100,98,96,108,122][i]}return c>31&&c<127?c===32&&half===813?7716:c-32+half:set?.cid.get(t)??set?.cid.get(t.normalize('NFC'))??0};
 const lack=!!n&&!/^Identity-[HV]$/.test(n)&&(!(uni||asia)||!!face&&!look&&!set);if(lack)doc.warn('mappa-non-supportata',n);
 const gm=await doc.key(d,'CIDToGIDMap'),gids=gm instanceof PdfStream?await doc.stream(gm):null,dw=await doc.key(d,'DW'),W=pdfSpans(),wl=await doc.list(d.get('W'));
 for(let i=0;i<wl.length;){const a=wl[i],b=wl[i+1];if(Array.isArray(b)){const l=await doc.list(b);l.forEach((w,k)=>W.one(a+k,w));i+=2}else{if(typeof wl[i+2]==='number')W.span(a,b,wl[i+2]);i+=3}}
 const width=c=>{const w=W.get(c);if(typeof w==='number')return w;return typeof dw==='number'?dw:1000};
 const v2=await doc.list(d.get('DW2')),vy=typeof v2[0]==='number'?v2[0]:880,wy=typeof v2[1]==='number'?v2[1]:-1000;const guess=!face&&!set&&!gids&&!(map&&!map.chars.size&&!map.ranges.length&&!n)&&!/calibri|cambria|candara|consolas|constantia|corbel|segoe/i.test(font.name);if(!lack)lost();if(!face&&!toUni&&guess)doc.warn('font-sostituito',font.name);
 // W2: avanzamento e origine verticali, per singoli caratteri o per intervalli.
 const v2s=pdfSpans(),z=await doc.list(d.get('W2'));for(let i=0;i<z.length;){const a=z[i],b=z[i+1];if(Array.isArray(b)){const l=await doc.list(b);for(let k=0;k+2<l.length;k+=3)v2s.one(a+k/3,l.slice(k,k+3));i+=2}else{v2s.span(a,b,z.slice(i+2,i+5));i+=5}}
 let own0=false;for(let m=map;m;m=m.base)if(m.chars.size||m.ranges.length)own0=true;
 const glyph=(code,len)=>{const k=len*0x100000000+code;let g=memo.get(k);if(g)return g;const f=map?.find(code),own=f&&typeof f[0]==='number';let cid=own?f[0]+f[1]:own0&&!/^Identity-/.test(n)?0:code;
  let t=pdfToText(toUni,code);const u=uni?code>65535?String.fromCharCode(code>>>16,code&65535):String.fromCharCode(code):by?by.decode(Uint8Array.of(code>>>24,code>>16&255,code>>8&255|seven,code&255|seven).subarray(4-len)).replace('\ufffd',''):'';
  if((uni||by)&&!own){cid=toCid(u);if(!cid&&u&&face&&!look&&set&&u>' ')doc.warn('mappa-non-supportata',n)}
  if(t==null)t=u||(uni||by?'':set?.text[cid]||(guess?pdfOrder(cid,font.name):''));
  const id=!face?0:look?look(u.codePointAt(0)||0):gids?(gids[cid*2]<<8|gids[cid*2+1])||0:face.byCid(cid),w=by&&len<2&&!W.used()?half>1?500:pdfStdWidth('h',t):width(cid),V=v2s.get(cid);
  g={code,width:w,gid:id,text:t,space:len===1&&code===32,name:'',cid};if(font.vertical){g.wy=V?V[0]:wy;g.vx=V?V[1]:w/2;g.vy=V?V[2]:vy}if(memo.size>2e5)memo.clear();memo.set(k,g);return g};
 // Gli intervalli dei codici, divisi per primo byte, dal più corto.
 const spaces=map?.spaces.length?map.spaces:null,by1=spaces&&Array.from({length:256},(_,c)=>spaces.filter(x=>c>=x.lo[0]&&c<=x.hi[0]).sort((a,b)=>a.n-b.n)),least=spaces&&Math.min(...spaces.map(x=>x.n));
 font.wide=true;font.decode=s=>{const b=s.bytes,out=[];for(let p=0;p<b.length;){let len=2;if(by&&!spaces&&!seven){const c=b[p];len=c<128||asia==='shift_jis'&&c>160&&c<224||c===128||c===255?1:asia==='gb18030'&&b[p+1]>47&&b[p+1]<58?4:asia==='euc-jp'&&c===143?3:2}else if(n.includes('UTF16')&&!spaces&&(b[p]&0xFC)===0xD8)len=4;else if(spaces){len=0;for(const x of by1[b[p]])if(p+x.n<=b.length){let i=1;while(i<x.n&&b[p+i]>=x.lo[i]&&b[p+i]<=x.hi[i])i++;if(i===x.n){len=i;break}}len=len||least}
   len=Math.min(len,b.length-p);let c=0;for(let i=0;i<len;i++)c=c*256+b[p+i];p+=len;out.push(glyph(c,len))}return out}}
