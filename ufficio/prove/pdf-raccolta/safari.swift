// Il motore nel WebKit di macOS, lo stesso di Safari: swiftc -O safari.swift -o X; X pdf-prova.html SCALA CARTELLA…
// Non apre Safari e non tocca le sue impostazioni. Scrive CARTELLA/_esito/NOME-1.safari (larghezza, altezza, RGBA) e una riga per PDF.
import Cocoa
import WebKit
let a=CommandLine.arguments,html=URL(fileURLWithPath:a[1]),scale=a[2],fm=FileManager.default
let files=a[3...].flatMap{d->[String] in d.hasSuffix(".pdf") ? [d] : ((try? fm.contentsOfDirectory(atPath:d)) ?? []).filter{$0.hasSuffix(".pdf")}.sorted().map{d+"/"+$0}}
let app=NSApplication.shared;app.setActivationPolicy(.accessory)
@MainActor final class Run:NSObject,WKNavigationDelegate{
  var view:WKWebView!,win:NSWindow!,ready:CheckedContinuation<Void,Never>?
  func open() async{let c=WKWebViewConfiguration();c.websiteDataStore = .nonPersistent();view=WKWebView(frame:NSRect(x:0,y:0,width:1200,height:900),configuration:c);win=NSWindow(contentRect:view.frame,styleMask:[.borderless],backing:.buffered,defer:false);win.contentView=view;win.setFrameOrigin(NSPoint(x:-5000,y:-5000));win.orderBack(nil);view.navigationDelegate=self
    await withCheckedContinuation{ready=$0;view.loadFileURL(html,allowingReadAccessTo:html.deletingLastPathComponent())}}
  nonisolated func webView(_ w:WKWebView,didFinish n:WKNavigation!){Task{@MainActor in self.ready?.resume();self.ready=nil}}
  func one(_ f:String) async{let name=(f as NSString).lastPathComponent;guard let d=fm.contents(atPath:f) else{return}
    let js="""
    $('file').onchange=null;$('scala').value=scale;$('massimo').value=1;$('password').value='prova';const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);
    const t=new DataTransfer();t.items.add(new File([u],'x.pdf'));$('file').files=t.files;const r=await Promise.race([prova(),new Promise(r=>setTimeout(()=>r({errore:'TEMPO',avvisi:[],tempi:[]}),45000))]),c=document.querySelector('canvas');let px='';
    if(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<d.length;i+=32768)px+=String.fromCharCode.apply(null,d.subarray(i,i+32768));px=btoa(px)}
    return {testo:(r.errore||(r.tempi[0]+'ms'))+' blocco '+r.blocco+' '+(r.csp&&r.csp.length?'CSP! ':'')+[...new Set(r.avvisi.map(x=>x.split(' ')[0]))].sort().join(','),px,w:c?c.width:0,h:c?c.height:0}
    """
    do{let r=try await view.callAsyncJavaScript(js,arguments:["b64":d.base64EncodedString(),"scale":scale],contentWorld:.page) as? [String:Any] ?? [:]
      if let p=r["px"] as? String,let q=Data(base64Encoded:p),let w=r["w"] as? Int,let h=r["h"] as? Int,w>0{let o=(f as NSString).deletingLastPathComponent+"/_esito";try? fm.createDirectory(atPath:o,withIntermediateDirectories:true);var b=Data();for v in [UInt32(w),UInt32(h)]{withUnsafeBytes(of:v.littleEndian){b.append(contentsOf:$0)}};b.append(q);fm.createFile(atPath:"\(o)/\(name)-1.safari",contents:b)}
      print(name,"|",r["testo"] ?? "?")}catch{print(name,"| GUASTO",error.localizedDescription);await open()};fflush(stdout)}
}
Task{@MainActor in let r=Run();await r.open();for f in files{await r.one(f)};exit(0)}
app.run()
