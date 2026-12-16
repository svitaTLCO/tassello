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
function pdfFontFile(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let f=null;
 try{const t=b.length>3?v.getUint32(0):0;
  if(t===0x74746366)f=pdfSfnt(b,v,v.getUint32(12));else if(t===0x10000||t===0x74727565||t===0x4F54544F)f=pdfSfnt(b,v,0);
  else if(b[0]===128||b[0]===37&&b[1]===33)f=pdfType1(b);else if(b[0]===1&&b[2]>3&&b[2]<32)f=pdfCff(v)}catch(e){f=null}
 if(!f||!f.glyphCount)throw Error('Il carattere incorporato non si legge');
 const memo=new Map(),raw=f.glyph;f.glyph=g=>{let o=memo.get(g);if(!o){try{o=g>=0&&g<f.glyphCount?raw(g):[]}catch(e){o=[]}memo.set(g,o)}return o};return f}
const pdfShift=(list,m)=>list.map(([t,...q])=>{const r=[t];for(let i=0;i<q.length;i+=2)r.push(m[0]*q[i]+m[2]*q[i+1]+m[4],m[1]*q[i]+m[3]*q[i+1]+m[5]);return r});

function pdfSfnt(b,v,at){const T={};for(let i=0,n=v.getUint16(at+4);i<n&&at+28+i*16<=b.length;i++){const r=at+12+i*16;T[pdfLatin(b,r,r+4).trim()]={o:v.getUint32(r+8),l:v.getUint32(r+12)}}
 const maps=pdfTry(()=>pdfCmaps(v,T.cmap))||[],cmap=(p,e)=>maps.find(m=>m.p===p&&m.e===e)?.fn||null;
 if(T.CFF){const {o,l}=T.CFF,f=pdfCff(new DataView(v.buffer,v.byteOffset+o,Math.min(l,b.length-o)));f.cmap=cmap;return f}
 if(!T.glyf||!T.loca||!T.head)return null;const upm=v.getUint16(T.head.o+18)||1000,long=v.getInt16(T.head.o+50),most=long?T.loca.l/4-1:T.loca.l/2-1,nG=T.maxp?Math.min(v.getUint16(T.maxp.o+4),Math.max(1,most)):most,nH=T.hhea&&T.hmtx?v.getUint16(T.hhea.o+34):0;
 const loca=i=>long?v.getUint32(T.loca.o+i*4):v.getUint16(T.loca.o+i*2)*2;let names;
 return {kind:'truetype',matrix:[1/upm,0,0,1/upm,0,0],glyphCount:nG,cid:false,builtin:new Map(),cmap,byCid:c=>c,
  byName:n=>{names??=pdfTry(()=>pdfPost(b,v,T.post))||new Map();return names.get(n)??-1},
  adv:g=>nH?pdfTry(()=>v.getUint16(T.hmtx.o+4*Math.min(g,nH-1)))??null:null,glyph:g=>pdfGlyf(v,T.glyf.o,loca,g,0,{n:2e3})}}
function pdfPost(b,v,t){const m=new Map();if(!t)return m;const f=v.getUint32(t.o);if(f===0x10000)PDF_MAC.forEach((n,i)=>m.set(n,i));if(f!==0x20000)return m;
 const n=v.getUint16(t.o+32),names=[],end=Math.min(b.length,t.o+t.l);for(let p=t.o+34+n*2;p<end;){const l=b[p++];names.push(pdfLatin(b,p,p+l));p+=l}
 for(let g=n-1;g>=0;g--){const i=v.getUint16(t.o+34+g*2),s=i<258?PDF_MAC[i]:names[i-258];if(s)m.set(s,g)}return m}
// Le tabelle cmap, ciascuna con piattaforma, codifica e la funzione dal codice al glifo (0 se manca).
function pdfCmaps(v,t){const out=[];if(!t)return out;const c=t.o;for(let i=0,n=v.getUint16(c+2);i<n;i++){const r=c+4+i*8,p=v.getUint16(r),e=v.getUint16(r+2),fn=pdfTry(()=>pdfCmapAt(v,c+v.getUint32(r+4)));if(fn)out.push({p,e,fn:x=>pdfTry(()=>fn(x))||0})}return out}
function pdfCmapAt(v,o){const f=v.getUint16(o);
 if(f===0)return c=>c<256?v.getUint8(o+6+c):0;
 if(f===6){const a=v.getUint16(o+6),n=v.getUint16(o+8);return c=>c>=a&&c<a+n?v.getUint16(o+10+(c-a)*2):0}
 if(f===12){const n=v.getUint32(o+12);return c=>{let lo=0,hi=n-1;while(lo<=hi){const m=lo+hi>>1,r=o+16+m*12;if(c<v.getUint32(r))hi=m-1;else if(c>v.getUint32(r+4))lo=m+1;else return v.getUint32(r+8)+c-v.getUint32(r)}return 0}}
 if(f!==4)return null;const n=v.getUint16(o+6)>>1,E=o+14,S=E+n*2+2,D=S+n*2,R=D+n*2;
 return c=>{for(let i=0;i<n;i++){if(v.getUint16(E+i*2)<c)continue;const s=v.getUint16(S+i*2);if(c<s)return 0;const ro=v.getUint16(R+i*2),d=v.getUint16(D+i*2);if(!ro||ro===65535)return c+d&65535;const g=v.getUint16(R+i*2+ro+(c-s)*2);return g?g+d&65535:0}return 0}}
// glyf: punti sulla curva e fuori (le maniglie delle quadratiche); i glifi composti mettono insieme altri glifi spostati,
// scalati o trasformati. left conta i pezzi: un glifo che richiama sé stesso finisce.
function pdfGlyf(v,base,loca,g,d,left){const a=loca(g),b=loca(g+1);if(b<=a||d>8||left.n--<0)return [];const o=base+a,nc=v.getInt16(o);
 if(nc<0){const out=[];let p=o+10,f;do{f=v.getUint16(p);const c=v.getUint16(p+2),F2=q=>v.getInt16(q)/16384;p+=4;let dx,dy,m=[1,0,0,1];if(f&1){dx=v.getInt16(p);dy=v.getInt16(p+2);p+=4}else{dx=v.getInt8(p);dy=v.getInt8(p+1);p+=2}if(!(f&2))dx=dy=0;
   if(f&8){m=[F2(p),0,0,F2(p)];p+=2}else if(f&64){m=[F2(p),0,0,F2(p+2)];p+=4}else if(f&128){m=[F2(p),F2(p+2),F2(p+4),F2(p+6)];p+=8}
   out.push(...pdfShift(pdfGlyf(v,base,loca,c,d+1,left),[...m,dx,dy]))}while(f&32&&left.n>0);return out}
 const ends=[];for(let i=0;i<nc;i++)ends.push(v.getUint16(o+10+i*2));const np=nc?ends[nc-1]+1:0,fl=new Uint8Array(np);let p=o+10+nc*2;p+=2+v.getUint16(p);
 for(let i=0;i<np;){const f=v.getUint8(p++);fl[i++]=f;if(f&8)for(let r=v.getUint8(p++);r--&&i<np;)fl[i++]=f}
 const co=(sh,same)=>{const a=new Array(np);let c=0;for(let i=0;i<np;i++){const f=fl[i];if(f&sh){const d=v.getUint8(p++);c+=f&same?d:-d}else if(!(f&same)){c+=v.getInt16(p);p+=2}a[i]=c}return a};
 const X=co(2,16),Y=co(4,32);let s=0;return ends.flatMap(e=>{const pts=[];for(let i=s;i<=e;i++)pts.push([X[i],Y[i],fl[i]&1]);s=e+1;return pdfQuad(pts)})}
// Tra due punti fuori dalla curva c'è un punto sulla curva a metà; ogni quadratica diventa la cubica uguale.
function pdfQuad(P){if(P.length<2)return [];const k=P.findIndex(p=>p[2]),st=k<0?[(P[0][0]+P[1][0])/2,(P[0][1]+P[1][1])/2,1]:P[k],L=k<0?[...P.slice(1),P[0]]:[...P.slice(k+1),...P.slice(0,k)],out=[['M',st[0],st[1]]];let cur=st,c=null;
 const q=e=>{out.push(['C',cur[0]+(c[0]-cur[0])*2/3,cur[1]+(c[1]-cur[1])*2/3,e[0]+(c[0]-e[0])*2/3,e[1]+(c[1]-e[1])*2/3,e[0],e[1]]);cur=e};
 for(const p of L){if(p[2]){if(c)q(p);else{out.push(['L',p[0],p[1]]);cur=p}c=null}else{if(c)q([(c[0]+p[0])/2,(c[1]+p[1])/2]);c=p}}if(c)q(st);out.push(['Z']);return out}

// CFF nudo o dentro OpenType, anche con i caratteri CID (FDArray e FDSelect). I suggerimenti per lo schermo si saltano.
function pdfCff(v){const o=0,idx=p=>{const n=v.getUint16(p);if(!n)return {n:0,end:p+2,at:()=>[0,0]};const os=v.getUint8(p+2),rd=k=>{let x=0;for(let i=0;i<os;i++)x=x*256+v.getUint8(p+3+k*os+i);return x},b=p+2+(n+1)*os;return {n,end:b+rd(n),at:i=>[b+rd(i),b+rd(i+1)]}};
 const dict=(a,b)=>{const d={},st=[];for(let p=a;p<b;){const c=v.getUint8(p);if(c<22){let k=c;p++;if(c===12)k=1200+v.getUint8(p++);d[k]=st.splice(0);continue}
   if(c===28){st.push(v.getInt16(p+1));p+=3}else if(c===29){st.push(v.getInt32(p+1));p+=5}else if(c===30){let s='',end=false;p++;while(!end){const x=v.getUint8(p++);for(const h of [x>>4,x&15]){if(h===15){end=true;break}s+=h<10?h:['.','E','E-','','-'][h-10]}}st.push(parseFloat(s)||0)}
   else if(c>=32&&c<247){st.push(c-139);p++}else if(c>=247&&c<251){st.push((c-247)*256+v.getUint8(p+1)+108);p+=2}else if(c>=251&&c<255){st.push(-(c-251)*256-v.getUint8(p+1)-108);p+=2}else p++}return d};
 const names=idx(o+v.getUint8(o+2)),tops=idx(names.end),strs=idx(tops.end),gs=idx(strs.end),top=dict(...tops.at(0)),cs=idx(o+top[17][0]);
 const priv=pd=>{const out={subrs:{n:0},dw:0,nw:0};if(pd)try{const [size,off]=pd,P=dict(o+off,o+off+size);out.dw=P[20]?.[0]||0;out.nw=P[21]?.[0]||0;if(P[19])out.subrs=idx(o+off+P[19][0])}catch(e){}return out};
 const cid=!!top[1230],unit=1000;let fds=null,sel=()=>0;
 if(top[1236]){const fa=idx(o+top[1236][0]),s=o+top[1237][0],f=v.getUint8(s);fds=Array.from({length:fa.n},(_,i)=>{const d=dict(...fa.at(i)),r=priv(d[18]),m=d[1207];if(m)r.m=top[1207]?m:m.map(x=>x*unit);return r});
  sel=g=>{if(f===0)return v.getUint8(s+1+g);for(let i=0,n=v.getUint16(s+1);i<n;i++)if(g<v.getUint16(s+3+(i+1)*3))return v.getUint8(s+5+i*3);return 0}}
 // charset: per ogni glifo il numero del nome (SID) o il CID.
 const ids=[0],ch=top[15]?.[0]||0;if(ch>2)try{let p=o+ch;const f=v.getUint8(p++);while(ids.length<cs.n){const a=v.getUint16(p);p+=2;if(!f)ids.push(a);else{const n=f===1?v.getUint8(p++):v.getUint16((p+=2)-2);for(let i=0;i<=n&&ids.length<cs.n;i++)ids.push(a+i)}}}catch(e){}else for(let i=1;i<cs.n;i++)ids.push(i);
 const own=i=>{const [a,b]=strs.at(i);let s='';for(let p=a;p<b;p++)s+=String.fromCharCode(v.getUint8(p));return s},nameOf=s=>s<391?PDF_SID[s]:s-391<strs.n?own(s-391):'';
 const byId=new Map(),byN=new Map();for(let g=ids.length-1;g>=0;g--){byId.set(ids[g],g);if(!cid)byN.set(pdfTry(()=>nameOf(ids[g]))||'',g)}
 const builtin=new Map(),en=top[16]?.[0]||0;
 if(!cid)if(en<2)PDF_STANDARD.forEach((n,c)=>{if(n&&byN.has(n))builtin.set(c,byN.get(n))});
 else try{let p=o+en;const f=v.getUint8(p++),n=v.getUint8(p++);for(let i=0,g=1;i<n;i++){const c=v.getUint8(p++);for(let k=f&127?v.getUint8(p++):0,j=0;j<=k;j++)builtin.set(c+j,g++)}
  if(f&128)for(let n=v.getUint8(p++);n--;p+=3){const g=byN.get(nameOf(v.getUint16(p+1)));if(g!==undefined)builtin.set(v.getUint8(p),g)}}catch(e){}
 const P0=priv(top[18]),bias=n=>n<1240?107:n<33900?1131:32768,wide=new Map();
 const draw=(g,deep=0)=>{if(g>=cs.n)return [];const pr=fds?fds[sel(g)]||fds[0]:P0,out=[],st=[];let x=0,y=0,stems=0,w=false,open=false,left=1e5;wide.set(g,pr.dw);
  const close=()=>{if(open)out.push(['Z']);open=false},mv=(dx,dy)=>{close();x+=dx;y+=dy;out.push(['M',x,y]);open=true},ln=(dx,dy)=>{x+=dx;y+=dy;out.push(['L',x,y])},cu=(a,b,e,f,h,k)=>{const x1=x+a,y1=y+b,x2=x1+e,y2=y1+f;x=x2+h;y=y2+k;out.push(['C',x1,y1,x2,y2,x,y])};
  // Il primo operatore che svuota la pila può avere in testa la larghezza del glifo.
  const take=()=>wide.set(g,pr.nw+st.shift()),wd=n=>{if(!w&&st.length>n)take();w=true};
  const run=(a,b,d)=>{for(let p=a;p<b;){if(left--<0)throw Error('charstring');const b0=v.getUint8(p++);
    if(b0>=32||b0===28){if(b0===28){st.push(v.getInt16(p));p+=2}else if(b0<247)st.push(b0-139);else if(b0<251)st.push((b0-247)*256+v.getUint8(p++)+108);else if(b0<255)st.push(-(b0-251)*256-v.getUint8(p++)-108);else{st.push(v.getInt32(p)/65536);p+=4}continue}
    switch(b0){
     case 1:case 3:case 18:case 23:case 19:case 20:if(!w&&st.length%2)take();w=true;stems+=st.length>>1;st.length=0;if(b0===19||b0===20)p+=stems+7>>3;break;
     case 21:wd(2);mv(st[0]||0,st[1]||0);st.length=0;break;
     case 22:wd(1);mv(st[0]||0,0);st.length=0;break;
     case 4:wd(1);mv(0,st[0]||0);st.length=0;break;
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
      else if(e===12&&s.length>1){const k=s.pop();s.push(s.pop()/k);break}st.length=0;break}
     default:st.length=0}}return false};
  try{run(...cs.at(g),0)}catch(e){}close();return pr.m&&!deep?pdfShift(out,pr.m):out};
 return {kind:'cff',matrix:top[1207]?.length===6?top[1207]:[.001,0,0,.001,0,0],glyphCount:cs.n,cid,builtin,cmap:()=>null,byName:n=>byN.get(n)??-1,byCid:c=>cid?byId.get(c)??0:c,
  adv:g=>{if(!wide.has(g))try{draw(g)}catch(e){}return wide.get(g)??null},glyph:g=>draw(g)}}

// Type 1: la parte in chiaro (matrice e codifica) e quella cifrata, con i sottoprogrammi e i glifi.
function pdfType1(b){if(b[0]===128){const parts=[];for(let p=0;b[p]===128&&b[p+1]<3;){const n=b[p+2]|b[p+3]<<8|b[p+4]<<16|b[p+5]<<24;parts.push(b.subarray(p+6,p+6+n));p+=6+n}b=pdfCat(...parts)}
 const open=(d,r,skip)=>{const o=new Uint8Array(Math.max(0,d.length-skip));for(let i=0;i<d.length;i++){const c=d[i];if(i>=skip)o[i-skip]=c^r>>8;r=(c+r)*52845+22719&65535}return o};
 const ee=pdfFind(b,'eexec');let s=ee<0?b.length:ee+5;const head=pdfLatin(b,0,s);while(PDF_CH[b[s]]===1)s++;let enc=b.subarray(s);
 if(enc.length>3&&[0,1,2,3].every(i=>pdfHex(enc[i])>=0||PDF_CH[enc[i]]===1))enc=pdfAsciiHex(enc);
 const p=ee<0?b:open(enc,55665,4),text=pdfLatin(p),len=/\/lenIV\s+(-?\d+)/.exec(text),iv=len?+len[1]:4,code=(at,n)=>{const d=p.subarray(at,at+n);return iv<0?d:open(d,4330,iv)};
 const subrs=[],names=[],list=[],byN=new Map(),split=text.indexOf('/CharStrings'),sub=/dup\s+(\d+)\s+(\d+)\s+(?:RD|-\||[^\s\d/]+) /g,chr=/\/([^\s/{}[\]()<>%]+)\s+(\d+)\s+(?:RD|-\||[^\s\d/]+) /g;let m;
 const s0=text.indexOf('/Subrs');if(s0>=0){sub.lastIndex=s0;while((m=sub.exec(text))&&(split<s0||m.index<split)){subrs[+m[1]]=code(sub.lastIndex,+m[2]);sub.lastIndex+=+m[2]}}
 if(split<0)return null;chr.lastIndex=split+12;while(m=chr.exec(text)){if(!byN.has(m[1])){byN.set(m[1],list.length);names.push(m[1]);list.push(code(chr.lastIndex,+m[2]))}chr.lastIndex+=+m[2]}
 const builtin=new Map(),ei=head.indexOf('/Encoding');
 if(/\/Encoding\s+StandardEncoding/.test(head)||ei<0)PDF_STANDARD.forEach((n,c)=>{if(byN.has(n))builtin.set(c,byN.get(n))});
 else for(const x of head.slice(ei).matchAll(/dup\s+(?:(\d+)#)?(\w+)\s*\/(\S+)\s+put/g)){const c=parseInt(x[2],x[1]||10);if(byN.has(x[3]))builtin.set(c,byN.get(x[3]))}
 const mt=/\/FontMatrix\s*\[([^\]]+)\]/.exec(head)?.[1].trim().split(/\s+/).map(Number),wide=new Map();
 const draw=(g,deep=0)=>{const out=[],st=[],ps=[];let x=0,y=0,open2=false,flex=null,left=1e5,sbx=0;
  const close=()=>{if(open2)out.push(['Z']);open2=false},mv=(dx,dy)=>{x+=dx;y+=dy;if(flex){flex.push(x,y);return}close();out.push(['M',x,y]);open2=true},begin=()=>{if(!open2){out.push(['M',x,y]);open2=true}};
  const ln=(dx,dy)=>{begin();x+=dx;y+=dy;out.push(['L',x,y])},cu=(a,b2,c,d,e,f)=>{begin();const x1=x+a,y1=y+b2,x2=x1+c,y2=y1+d;x=x2+e;y=y2+f;out.push(['C',x1,y1,x2,y2,x,y])};
  const run=(d,deepS)=>{for(let i=0;i<d.length;){if(left--<0)throw Error('charstring');const c=d[i++];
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
  try{run(list[g],0)}catch(e){}close();return out};
 return {kind:'type1',matrix:mt?.length===6&&mt.every(Number.isFinite)&&mt[0]?mt:[.001,0,0,.001,0,0],glyphCount:list.length,cid:false,builtin,names,cmap:()=>null,byName:n=>byN.get(n)??-1,byCid:c=>c,adv:g=>{if(!wide.has(g)&&list[g])draw(g);return wide.get(g)??null},glyph:g=>draw(g)}}
