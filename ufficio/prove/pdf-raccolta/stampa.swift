import AppKit
let a=CommandLine.arguments;let app=NSApplication.shared;_=app
let s=try! NSAttributedString(url:URL(fileURLWithPath:a[1]),options:[:],documentAttributes:nil)
let v=NSTextView(frame:NSRect(x:0,y:0,width:450,height:700));v.textStorage!.setAttributedString(s);v.sizeToFit()
let i=NSPrintInfo();i.jobDisposition = .save;i.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL]=URL(fileURLWithPath:a[2]);i.topMargin=72;i.leftMargin=72
let o=NSPrintOperation(view:v,printInfo:i);o.showsPrintPanel=false;o.showsProgressPanel=false;print(o.run())
