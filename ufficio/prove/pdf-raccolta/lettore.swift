// ref in.pdf outprefix scala [pagine max]: scrive outprefix-N.rgba (4 byte di larghezza, 4 di altezza, poi i punti) con il lettore di macOS
import Foundation
import CoreGraphics
let a=CommandLine.arguments; guard let doc=CGPDFDocument(URL(fileURLWithPath:a[1]) as CFURL) else { print("illeggibile"); exit(2) }
let s=CGFloat(Double(a[3])!), maxp = a.count>4 ? Int(a[4])! : 1
if doc.isEncrypted { _=doc.unlockWithPassword("prova") }
print("pagine",doc.numberOfPages)
if doc.numberOfPages<1 { exit(3) }
for n in 1...min(maxp,max(1,doc.numberOfPages)) { guard let p=doc.page(at:n) else { continue }
 let b=p.getBoxRect(.cropBox).intersection(p.getBoxRect(.mediaBox)), r=((p.rotationAngle%360)+360)%360, W=Int(ceil((r%180==0 ? b.width : b.height)*s)), H=Int(ceil((r%180==0 ? b.height : b.width)*s))
 let c=CGContext(data:nil,width:W,height:H,bitsPerComponent:8,bytesPerRow:W*4,space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
 c.setFillColor(CGColor(red:1,green:1,blue:1,alpha:1)); c.fill(CGRect(x:0,y:0,width:W,height:H)); c.interpolationQuality = .high
 let w=b.width*s,h=b.height*s
 switch r { case 90: c.translateBy(x:0,y:w); c.rotate(by:-.pi/2); case 180: c.translateBy(x:w,y:h); c.rotate(by:.pi); case 270: c.translateBy(x:h,y:0); c.rotate(by:.pi/2); default: break }
 c.scaleBy(x:s,y:s); c.translateBy(x:-b.minX,y:-b.minY); c.drawPDFPage(p)
 var o=Data(); for v in [W,H] { withUnsafeBytes(of:UInt32(v).littleEndian){o.append(contentsOf:$0)} }; o.append(Data(bytes:c.data!,count:W*H*4)); try! o.write(to:URL(fileURLWithPath:"\(a[2])-\(n).rgba")) }
