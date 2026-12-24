import AppKit
import CoreImage

let canvas = NSImage(size: NSSize(width: 1024, height: 480))
canvas.lockFocus()
NSColor.white.setFill()
NSRect(x: 0, y: 0, width: 1024, height: 480).fill()
("Clasp Notebook 742" as NSString).draw(at: NSPoint(x: 80, y: 355),
    withAttributes: [.font: NSFont.systemFont(ofSize: 64), .foregroundColor: NSColor.black])
let code = CIFilter(name: "CIQRCodeGenerator", parameters: [
    "inputMessage": Data("https://example.org/clasp".utf8)
])!.outputImage!.transformed(by: CGAffineTransform(scaleX: 9, y: 9))
NSImage(cgImage: CIContext().createCGImage(code, from: code.extent)!, size: code.extent.size)
    .draw(at: NSPoint(x: 360, y: 40), from: .zero, operation: .copy, fraction: 1)
canvas.unlockFocus()
let png = NSBitmapImageRep(data: canvas.tiffRepresentation!)!.representation(using: .png, properties: [:])!
FileHandle.standardOutput.write(png)
