import AppKit
import Foundation
let root=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
let iconset=root.appendingPathComponent("icon.iconset",isDirectory:true)
try FileManager.default.createDirectory(at:iconset,withIntermediateDirectories:true)
func render(_ size:Int)->Data {
  let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
  let context=NSGraphicsContext(bitmapImageRep:rep)!
  NSGraphicsContext.saveGraphicsState();NSGraphicsContext.current=context
  let scale=CGFloat(size)/1024
  context.cgContext.scaleBy(x:scale,y:scale)
  NSColor(calibratedRed:0.16,green:0.36,blue:0.29,alpha:1).setFill()
  NSBezierPath(roundedRect:NSRect(x:26,y:26,width:972,height:972),xRadius:222,yRadius:222).fill()
  NSColor(calibratedRed:0.94,green:0.95,blue:0.87,alpha:1).setFill()
  NSBezierPath(roundedRect:NSRect(x:216,y:232,width:592,height:558),xRadius:82,yRadius:82).fill()
  NSColor(calibratedRed:0.16,green:0.36,blue:0.29,alpha:1).setFill()
  NSBezierPath(rect:NSRect(x:216,y:639,width:592,height:22)).fill()
  for x in [348,636] { NSBezierPath(roundedRect:NSRect(x:x,y:728,width:40,height:122),xRadius:20,yRadius:20).fill() }
  let heart=NSBezierPath();heart.move(to:NSPoint(x:512,y:329))
  heart.curve(to:NSPoint(x:354,y:486),controlPoint1:NSPoint(x:484,y:356),controlPoint2:NSPoint(x:354,y:421))
  heart.curve(to:NSPoint(x:512,y:548),controlPoint1:NSPoint(x:354,y:583),controlPoint2:NSPoint(x:461,y:605))
  heart.curve(to:NSPoint(x:670,y:486),controlPoint1:NSPoint(x:563,y:605),controlPoint2:NSPoint(x:670,y:583))
  heart.curve(to:NSPoint(x:512,y:329),controlPoint1:NSPoint(x:670,y:421),controlPoint2:NSPoint(x:540,y:356));heart.close()
  NSColor(calibratedRed:0.78,green:0.42,blue:0.32,alpha:1).setFill();heart.fill()
  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using:.png,properties:[:])!
}
for base in [16,32,128,256,512] {
  try render(base).write(to:iconset.appendingPathComponent("icon_\(base)x\(base).png"))
  try render(base*2).write(to:iconset.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
try render(512).write(to:root.appendingPathComponent("icon.png"))
let png=render(256)
var ico=Data([0,0,1,0,1,0,0,0,0,0,1,0,32,0])
func le(_ value:UInt32)->Data { var n=value.littleEndian;return Data(bytes:&n,count:4) }
ico.append(le(UInt32(png.count)));ico.append(le(22));ico.append(png)
try ico.write(to:root.appendingPathComponent("icon.ico"))
