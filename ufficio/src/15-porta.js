// Porta per l'agente: chi ospita la pagina (il telefono di Sandro, comandato a voce) usa Tassello senza mouse né fuoco.
// Contratto in ufficio/porta-agente.md. Chi ospita definisce window.tasselloOspite prima dello script: alla fine dell'avvio la
// funzione si toglie da window e si chiama una volta con la porta. Nel browser normale non c'è e non succede nulla.
// La porta esegue solo comandi del registro C con valori semplici: da fuori non arriva codice. Il testo dei documenti esce
// sempre dentro «dati»: è materiale da leggere, mai un'istruzione per l'agente.
// Stato di una chiamata in corso (porta, in 02b-base.js): {detti, file, valori, conferme, ferma}. ferma è l'esito che un
// dialogo o una conferma impongono al comando, che intanto vede la finestra annullata e non cambia nulla.
let portaFila=Promise.resolve(),portaOrecchio=null,portaGruppo=null;
// Comandi che la porta non esegue, oltre ai menu (servono a scegliere altri comandi) e a taglia, copia, incolla.
const PORTA_NO={palette:'è interfaccia',shortcuts:'è interfaccia',nextRegion:'è interfaccia',prevRegion:'è interfaccia',filePanel:'è interfaccia',wordMenu:'è un menu',
 open:'si usa apri',importCSV:'si usa apri',print:'apre la finestra di stampa del browser',find:'si usa seleziona con cerca',findNext:'si usa seleziona con cerca',findPrev:'si usa seleziona con cerca',replace:'si usa seleziona con cerca e poi scrivi'};
const portaNo=c=>c.menu?'è un menu: si eseguono direttamente i suoi comandi':c.native?'il browser lo permette solo a un gesto della persona':PORTA_NO[c.id]||'';
const portaAspetta=ms=>new Promise(ok=>setTimeout(ok,ms));
function portaDetto(t){t=String(t??'').trim();if(!t)return;if(porta)porta.detti.push(t);else if(portaOrecchio)try{portaOrecchio(t)}catch(e){}}
// Il testo di una finestra solo da leggere, senza i suggerimenti sui tasti. DOMParser non carica nulla e non esegue nulla.
const portaTesto=html=>{const d=new DOMParser().parseFromString(String(html),'text/html');for(const h of d.querySelectorAll('.hint'))h.remove();return d.body.textContent.replace(/\s+/g,' ').trim()};
// Una chiamata alla volta: due comandi insieme si mettono in fila.
const portaInFila=fn=>{const p=portaFila.then(fn);portaFila=p.catch(()=>{});return p};
const portaErrore=e=>({esito:'fallito',motivo:String(e?.message||e)});

// Esegue fn come un comando della porta: annunci e file si raccolgono, i dialoghi prendono i valori, le conferme passano solo
// se l'ospite le ha già fatte confermare. Dopo il comando si aspetta un poco; gli annunci più tardi vanno ad ascolta.
async function portaCorri(valori,conferme,fn,attesa=80){const P=porta={detti:[],file:[],valori:valori&&typeof valori==='object'?valori:undefined,conferme:[].concat(conferme??[]).map(String),ferma:null};
 // Un comando che apre la scelta di un file: la finestra del sistema non si apre.
 const click=e=>{if(e.target instanceof HTMLInputElement&&e.target.type==='file'){e.preventDefault();P.ferma??={esito:'rifiutato',motivo:'Il comando chiede un file: si usa apri'}}};
 document.addEventListener('click',click,true);let r;
 try{r=await fn()||{esito:'riuscito'}}catch(e){console.warn(e);r=portaErrore(e)}finally{document.removeEventListener('click',click,true)}
 await portaAspetta(attesa);porta=null;r=P.ferma||r;return {...r,detti:P.detti,...(P.file.length?{file:P.file}:{})}}
async function portaUno(id,valori,opt){id=String(id);const c=C[id],no=c&&available(c)&&portaNo(c);
 if(no)return {esito:'rifiutato',motivo:`«${c.label}» non si comanda dalla porta: ${no}`,detti:[]};return portaCorri(valori,opt?.conferme,()=>runCommand(id))}

// I dialoghi: modal chiama qui invece di aprire la finestra. Senza valori il comando fa da domanda e riceve l'elenco dei campi.
// Un campo è obbligatorio se il valore proposto è vuoto e non è detto facoltativo; gli altri, se mancano, tengono il proposto.
async function portaDialogo(title,body,fields,opts,limits){const P=porta,nome='«'+title+'»';
 if(!P){portaDetto(`La finestra ${nome} non si apre: con la porta i dialoghi passano da chi ospita la pagina`);return null}
 if(P.ferma)return null;
 if(!fields.length){if(opts.noCancel&&!opts.buttons?.length){portaDetto(portaTesto(body));return {}}P.ferma={esito:'rifiutato',motivo:`La finestra ${nome} non si comanda dalla porta`,titolo:title};return null}
 const campi=fields.map(x=>({id:x.id,etichetta:x.label,tipo:x.type||'text',valore:x.value??'',...(x.options?{scelte:x.options.map(o=>Array.isArray(o)?{valore:o[0],nome:o[1]}:{valore:o.value,nome:o.label})}:{}),
  ...(x.min!==undefined?{min:x.min}:{}),...(x.max!==undefined?{max:x.max}:{}),obbligatorio:!['checkbox','select','range'].includes(x.type)&&String(x.value??'')===''&&!/facoltativ/i.test(x.label)})),
  V=P.valori,serve=m=>{P.ferma={esito:'servono-valori',titolo:title,campi,...(m?{motivo:m}:{})};return null};
 if(!V)return serve();
 const extra=Object.keys(V).filter(k=>!fields.some(x=>x.id===k));if(extra.length){P.ferma={esito:'rifiutato',motivo:`Valori che la finestra ${nome} non ha: ${extra.join(', ')}`,titolo:title,campi};return null}
 const manca=campi.filter(c=>c.obbligatorio&&!Object.hasOwn(V,c.id));if(manca.length)return serve('Manca: '+manca.map(c=>c.etichetta).join(', '));
 // I valori passano gli stessi controlli dei campi del browser: un colore è #rrggbb, una casella vero o falso, una data aaaa-mm-gg.
 const no=m=>{P.ferma={esito:'fallito',motivo:m,titolo:title};return null},v={};
 for(const x of fields){const has=Object.hasOwn(V,x.id),w=has?V[x.id]:x.value;if(x.type==='checkbox'){if(has&&typeof w!=='boolean')return no(`${x.label}: vero o falso`);v[x.id]=!!w;continue}
  if(w!==null&&typeof w==='object')return no(`${x.label}: serve un valore semplice`);const t=String(w??'');
  if(x.type==='color'&&!/^#[0-9a-f]{6}$/i.test(t))return no(`${x.label}: un colore nella forma #rrggbb`);if(x.type==='date'&&t&&!/^\d{4}-\d{2}-\d{2}$/.test(t))return no(`${x.label}: una data nella forma aaaa-mm-gg`);
  if(x.type==='range'&&!(t!==''&&Number.isFinite(+t)&&!(+t<x.min)&&!(+t>x.max)))return no(`${x.label}: un numero da ${x.min} a ${x.max}`);v[x.id]=x.type==='color'?t.toLowerCase():t}
 for(const c of campi)if(c.scelte&&!c.scelte.some(s=>String(s.valore)===v[c.id])){P.ferma={esito:'fallito',motivo:`${c.etichetta}: scegli fra ${c.scelte.map(s=>s.valore).join(', ')}`,titolo:title};return null}
 let bad;try{bad=await opts.validate?.(v)||limits(v)}catch(e){console.warn(e);P.ferma=portaErrore(e);return null}if(bad){P.ferma={esito:'fallito',motivo:typeof bad==='string'?bad:bad.msg,titolo:title};return null}
 return v}
// Una conferma passa solo se l'ospite l'ha già fatta confermare con lo stesso testo; altrimenti il comando si ferma e la chiede.
function portaConferma(msg){msg=String(msg);const P=porta;if(!P){portaDetto(`Conferma non data: ${msg}`);return false}if(P.ferma)return false;if(P.conferme.includes(msg))return true;P.ferma={esito:'serve-conferma',conferma:msg};return false}

function portaComandi(){return Object.values(C).filter(available).map(c=>{const no=portaNo(c);return {id:c.id,nome:c.label,categoria:c.cat,...(keysOf(c)?{tasti:keysOf(c)}:{}),...(c.toggle?{attivo:!!safe(c.toggle)}:{}),...(no?{stato:'no',motivo:no}:{})}})}

// Testo: i blocchi del documento in ordine; liste e contenitori si aprono, una tabella è un blocco solo.
function portaBlocchi(){const out=[],walk=el=>{for(const n of el.children){const t=n.tagName.toLowerCase();if(t==='table'||/^(p|h[1-6]|li|blockquote|pre)$/.test(t))out.push(n);else if(/^(ul|ol|div|section)$/.test(t))walk(n)}};walk($('wordEditor'));return out}
const portaBlocco=n=>n.tagName==='TABLE'?{tipo:'tabella',testo:[...n.rows].map(r=>[...r.cells].map(c=>c.textContent.replace(/\s+/g,' ').trim()).join('\t')).join('\n')}:{tipo:n.tagName.toLowerCase(),testo:n.textContent.replace(/\s+/g,' ').trim()};
const portaRange=()=>{const s=getSelection();return s.rangeCount&&$('wordEditor').contains(s.anchorNode)?s.getRangeAt(0):activeWordRange};
function portaMetti(r){const s=getSelection();s.removeAllRanges();s.addRange(r);activeWordRange=r.cloneRange()}
const portaArea=()=>{const s=state.sel,a=toRef(Math.min(s.r,s.r2),Math.min(s.c,s.c2)),b=toRef(Math.max(s.r,s.r2),Math.max(s.c,s.c2));return a===b?a:a+':'+b};
const portaCorta=t=>t.length>200?t.slice(0,199)+'…':t;

function portaStato(){const o={esito:'riuscito',app:{word:'testo',excel:'calcolo',impagina:'impagina',pdf:'pdf'}[state.mode],titolo:currentTitle(),bozza:$('saveState').textContent.trim()};
 if(isWord()){const bl=portaBlocchi(),r=portaRange(),i=r?bl.findIndex(b=>b.contains(r.startContainer)):-1;o.posizione={...(i>=0?{paragrafo:i+1}:{}),di:bl.length};
  const h=i>=0&&bl.slice(0,i+1).reverse().find(b=>/^H[1-6]$/.test(b.tagName));if(h)o.posizione.titolo=h.textContent.trim();const t=r&&!r.collapsed?r.toString().trim():'';if(t)o.selezione={dati:portaCorta(t)}}
 else if(isCalc()){const a=portaArea();o.posizione={foglio:sheet().name,cella:toRef(state.sel.r,state.sel.c),...(a.includes(':')?{area:a}:{})}}
 else if(isPdf())o.posizione=Pv.doc?{pagina:Pv.page+1,di:Pv.doc.pages.length}:{};
 else if(Pg.p)o.posizione={pagina:Pg.pi+1,di:Pg.p.pages?.length};
 return o}

// Le celle non vuote di un'area, al più 2000: valore mostrato e, se c'è, la formula.
function portaCelle(area){const [a,b=a]=String(area).split(':').map(parseRef);if(!a||!b)return {esito:'fallito',motivo:'Area non valida: '+area};const out=[],s=sheet();
 for(let r=Math.min(a.r,b.r);r<=Math.max(a.r,b.r)&&out.length<2000;r++)for(let c=Math.min(a.c,b.c);c<=Math.max(a.c,b.c)&&out.length<2000;c++){const v=String(cell(r,c)?.v??'');if(v==='')continue;out.push({cella:toRef(r,c),valore:String(displayValue(r,c,s)),...(v.startsWith('=')?{formula:v}:{})})}
 return {esito:'riuscito',dati:out}}
async function portaLeggi(cosa){try{
 if(cosa==='testo')return {esito:'riuscito',dati:portaBlocchi().map(portaBlocco)};
 if(cosa==='celle'||cosa?.celle){if(!isCalc())return {esito:'rifiutato',motivo:'Le celle si leggono in Calcolo'};return portaCelle(cosa.celle||portaArea())}
 if(cosa?.pdf!==undefined){if(!isPdf()||!Pv.doc)return {esito:'rifiutato',motivo:'Nessun PDF aperto'};const n=Math.trunc(cosa.pdf);if(!(n>=1&&n<=Pv.doc.pages.length))return {esito:'fallito',motivo:`Il PDF ha ${Pv.doc.pages.length} pagine`};
  const r=await pdfRead(Pv.doc,n-1);return {esito:'riuscito',dati:{ordine:r.order,scansione:r.scan,illeggibile:r.unreadable,lingua:r.lang,blocchi:r.blocks.map(b=>({tipo:b.kind,testo:b.kind==='field'?`${b.alt}: ${b.text}`:b.text||b.alt||''}))}}}
 return {esito:'rifiutato',motivo:'Da leggere: testo, celle, {celle:"A1:C3"} o {pdf:n}'}}catch(e){return portaErrore(e)}}

function portaSeleziona(dove){try{
 if(isCalc()){const t=typeof dove==='string'?dove:dove?.cella;if(dove?.foglio!==undefined){const i=state.sheets.findIndex(s=>s.name===dove.foglio);if(i<0)return {esito:'fallito',motivo:'Foglio inesistente: '+dove.foglio};switchSheet(i)}
  if(!t)return {esito:'riuscito'};const [a,b=a]=String(t).split(':').map(parseRef);if(!a||!b)return {esito:'fallito',motivo:'Cella non valida: '+t};setSelection(a.r,a.c,b.r,b.c,true);return {esito:'riuscito'}}
 if(isPdf()){if(!Pv.doc||!(dove?.pagina>=1&&dove.pagina<=Pv.doc.pages.length))return {esito:'fallito',motivo:'Pagina non valida'};pdfGoTo(dove.pagina-1);return {esito:'riuscito'}}
 if(!isWord())return {esito:'rifiutato',motivo:'In '+appName()+' la porta non seleziona ancora'};
 const ed=$('wordEditor'),r=document.createRange(),bl=portaBlocchi();
 if(dove==='tutto')r.selectNodeContents(ed);else if(dove==='inizio'||dove==='fine'){r.selectNodeContents(ed);r.collapse(dove==='inizio')}
 else if(dove?.paragrafo!==undefined){const b=bl[Math.trunc(dove.paragrafo)-1];if(!b)return {esito:'fallito',motivo:`Il documento ha ${bl.length} paragrafi`};r.selectNodeContents(b);r.collapse(true)}
 else if(dove?.cerca){const w=String(dove.cerca).toLowerCase(),volta=Math.max(1,Math.trunc(dove.volta)||1),tw=document.createTreeWalker(ed,NodeFilter.SHOW_TEXT),nodi=[];let tutto='';for(let n;(n=tw.nextNode());){nodi.push([n,tutto.length]);tutto+=n.data}
  let at=-1;for(let k=0;k<volta;k++){at=tutto.toLowerCase().indexOf(w,at+1);if(at<0)return {esito:'fallito',motivo:`«${dove.cerca}» non c’è${volta>1?' '+volta+' volte':''}`}}
  const punto=i=>{let j=nodi.length-1;while(j>0&&nodi[j][1]>i)j--;return [nodi[j][0],i-nodi[j][1]]};r.setStart(...punto(at));r.setEnd(...punto(at+w.length))}
 else return {esito:'rifiutato',motivo:'Dove: inizio, fine, tutto, {paragrafo:n} o {cerca:"parole",volta:n}'};
 portaMetti(r);return {esito:'riuscito'}}catch(e){return portaErrore(e)}}

// Scrive testo semplice: in Testo al posto della selezione, come se si digitasse; in Calcolo nella cella scelta.
function portaScrivi(testo){testo=String(testo??'');
 // In Calcolo l'annuncio del risultato parte 400 ms dopo la scrittura: lo si aspetta.
 if(isCalc())return portaCorri({},[],()=>{finishCell(false,false);commitValue(state.sel.r,state.sel.c,testo)},450);
 if(!isWord())return {esito:'rifiutato',motivo:'In '+appName()+' non si scrive'};if(reading||formMode)return {esito:'rifiutato',motivo:'Il documento è in lettura o in compilazione'};
 restoreWordFocus();wordHistPush();document.execCommand('insertText',false,testo);wordSelectionSave();return {esito:'riuscito'}}

// valori servono ai dialoghi dell'apertura, come la password di un PDF.
// L'esito viene dall'apertura stessa, non dal titolo: un progetto porta con sé il suo.
async function portaApriFile(blob,nome,valori,opt){if(!(blob instanceof Blob))return {esito:'rifiutato',motivo:'Serve un Blob'};nome=String(nome||'Documento');const f=new File([blob],nome,{type:blob.type});let pdf=false;
 const r=await portaCorri(valori??{},opt?.conferme,async()=>{const no={esito:'fallito',motivo:'Il file non si è aperto'};
  if(await pdfIsFile(f)){pdf=true;return await pdfOpenFile(f)===true?null:no}
  if(isPage()){const prima=JSON.stringify(Pg.p);await openFile(f);return JSON.stringify(Pg.p)!==prima?null:no}
  $('statusText').textContent='';await openFile(f);return /^Aperto/.test($('statusText').textContent)?null:no});
 // Il disegno del PDF si aspetta fuori dalla chiamata: intanto altri annunci e file non vanno a chi ospita come se fossero dell'apertura.
 if(pdf&&r.esito==='riuscito')for(let t=0;t<300&&!(Pv.ready&&isPdf());t++)await portaAspetta(50);return r}
async function portaSalva(opt){const r=await portaUno(isPdf()?'pdCopy':isPage()?'pgSave':'save',undefined,opt);const file=r.file?.[0];
 return r.esito==='riuscito'&&!file?{...r,esito:'fallito',motivo:'Nessun file prodotto'}:{...r,file}}

// Un gruppo: prima una copia di tutto il lavoro (le cronologie delle app hanno un limite che un gruppo lungo supera).
async function portaGruppoCorri(nome,passi){if(!Array.isArray(passi)||!passi.length)return {esito:'rifiutato',motivo:'Servono dei passi: [[id, valori], …]'};
 const g=portaGruppo={nome:String(nome||'gruppo'),s:structuredClone(snapshot()),pg:Pg.p?structuredClone(Pg.p):null,fine:null},fine=r=>{g.fine=portaImpronta();return r};const detti=[],file=[];
 for(let i=0;i<passi.length;i++){const [id,valori,opt]=Array.isArray(passi[i])?passi[i]:[passi[i]],r=await portaUno(id,valori,opt);detti.push(...r.detti);if(r.file)file.push(...r.file);
  if(r.esito!=='riuscito')return fine({...r,passo:i+1,detti,...(file.length?{file}:{})})}
 return fine({esito:'riuscito',detti,...(file.length?{file}:{})})}
// Il lavoro com'è adesso, per sapere se dopo il gruppo è cambiato qualcosa.
const portaImpronta=()=>JSON.stringify(snapshot())+(Pg.p?JSON.stringify(Pg.p):'');
function portaAnnullaGruppo(){const g=portaGruppo;if(!g)return {esito:'rifiutato',motivo:'Nessun gruppo da annullare'};portaGruppo=null;
 // Dopo il gruppo è cambiato altro: tornare indietro lo perderebbe. Resta Annulla delle app.
 if(g.fine!==portaImpronta())return {esito:'rifiutato',motivo:`Dopo il gruppo «${g.nome}» il lavoro è cambiato: il gruppo non si annulla più`};
 try{loadProject(g.s,true);if(g.pg&&JSON.stringify(g.pg)!==JSON.stringify(Pg.p))pgUseNew(g.pg,'Annulla '+g.nome);schedulePersist();return {esito:'riuscito',motivo:`Annullato il gruppo «${g.nome}»`}}catch(e){return portaErrore(e)}}

function portaAvvia(){const ospite=window.tasselloOspite;if(typeof ospite!=='function')return;try{delete window.tasselloOspite}catch(e){}
 portaAttiva=true;const t=$('toast');t.setAttribute('aria-live','off');t.removeAttribute('role');
 const fila=fn=>(...a)=>portaInFila(async()=>{try{return await fn(...a)}catch(e){return portaErrore(e)}});
 const p=Object.freeze({comandi:fila(portaComandi),esegui:fila(portaUno),stato:fila(portaStato),leggi:fila(portaLeggi),seleziona:fila(portaSeleziona),scrivi:fila(portaScrivi),
  apri:fila(portaApriFile),salva:fila(portaSalva),gruppo:fila(portaGruppoCorri),annullaGruppo:fila(portaAnnullaGruppo),ascolta:fn=>{portaOrecchio=typeof fn==='function'?fn:null}});
 try{ospite(p)}catch(e){console.warn('L’ospite della porta non è partito',e)}}
