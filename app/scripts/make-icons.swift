// Builds every app/tray icon from the pixel sprites in design/assets/app-icon.
// Usage (from app/): swift scripts/make-icons.swift resources ../design/assets/app-icon
import AppKit
import Foundation

let resources = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let assets = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
let iconset = resources.appendingPathComponent("icon.iconset", isDirectory: true)
try FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: true)

struct Sprite { let width: Int; let height: Int; let pixels: [UInt8] }  // RGBA, top row first

func loadSprite(_ name: String) -> Sprite {
  let image = NSImage(contentsOf: assets.appendingPathComponent(name))!
  var rect = CGRect(origin: .zero, size: image.size)
  let cg = image.cgImage(forProposedRect: &rect, context: nil, hints: nil)!
  let w = cg.width, h = cg.height
  var pixels = [UInt8](repeating: 0, count: w * h * 4)
  let ctx = CGContext(data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
  return Sprite(width: w, height: h, pixels: pixels)
}

let large = loadSprite("sprite-large.png")
let small = loadSprite("sprite-16.png")
let tray = loadSprite("tray-template-16.png")
let navy = CGColor(srgbRed: 1 / 255, green: 15 / 255, blue: 82 / 255, alpha: 1)

func canvas(_ size: Int) -> (NSBitmapImageRep, CGContext) {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
                             hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  let ctx = NSGraphicsContext(bitmapImageRep: rep)!.cgContext
  ctx.clear(CGRect(x: 0, y: 0, width: size, height: size))
  return (rep, ctx)
}

/// Draws the sprite with whole-pixel cells, centred on its visible pixels. Antialiasing is off so edges stay hard.
func drawSprite(_ s: Sprite, in ctx: CGContext, size: Int, cell: Int, ink: CGColor? = nil) {
  var minX = s.width, maxX = -1, minY = s.height, maxY = -1
  for y in 0..<s.height { for x in 0..<s.width where s.pixels[(y * s.width + x) * 4 + 3] > 0 {
    minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
  } }
  let ox = (size - (maxX - minX + 1) * cell) / 2 - minX * cell
  let oy = (size - (maxY - minY + 1) * cell) / 2 - minY * cell
  ctx.setShouldAntialias(false)
  for y in 0..<s.height { for x in 0..<s.width {
    let i = (y * s.width + x) * 4
    guard s.pixels[i + 3] > 0 else { continue }
    let color = ink ?? CGColor(srgbRed: CGFloat(s.pixels[i]) / 255, green: CGFloat(s.pixels[i + 1]) / 255, blue: CGFloat(s.pixels[i + 2]) / 255, alpha: 1)
    ctx.setFillColor(color)
    ctx.fill(CGRect(x: ox + x * cell, y: size - (oy + (y + 1) * cell), width: cell, height: cell))
  } }
  ctx.setShouldAntialias(true)
}

/// Apple icon grid: 824/1024 body, corner radius 185/1024.
func tilePath(_ size: Int) -> CGPath {
  let s = CGFloat(size), inset = s * 100 / 1024, side = s * 824 / 1024, radius = s * 185 / 1024
  return CGPath(roundedRect: CGRect(x: inset, y: inset, width: side, height: side), cornerWidth: radius, cornerHeight: radius, transform: nil)
}

func png(_ rep: NSBitmapImageRep) -> Data { rep.representation(using: .png, properties: [:])! }

func downscale(_ data: Data, to size: Int) -> Data {
  let source = NSBitmapImageRep(data: data)!
  let (rep, ctx) = canvas(size)
  ctx.interpolationQuality = .high
  ctx.draw(source.cgImage!, in: CGRect(x: 0, y: 0, width: size, height: size))
  return png(rep)
}

/// App icon: navy tile + sprite. Big sizes use the large sprite at size/64 px per cell; small sizes use the 16px sprite.
func appIcon(_ size: Int) -> Data {
  if size < 24 { return downscale(appIcon(32), to: size) }
  let (rep, ctx) = canvas(size)
  ctx.addPath(tilePath(size)); ctx.setFillColor(navy); ctx.fillPath()
  if size >= 64 { drawSprite(large, in: ctx, size: size, cell: size / 64) }
  else { drawSprite(small, in: ctx, size: size, cell: size >= 44 ? 2 : 1) }
  return png(rep)
}

func trayImage(_ size: Int, template: Bool) -> Data {
  let (rep, ctx) = canvas(size)
  if template { drawSprite(tray, in: ctx, size: size, cell: size / 16, ink: CGColor(gray: 0, alpha: 1)) }
  else { drawSprite(small, in: ctx, size: size, cell: max(1, size / 16)) }
  return png(rep)
}

/// ICO with one PNG frame per size (supported by Windows Vista and later).
func ico(_ frames: [(Int, Data)]) -> Data {
  func le16(_ v: Int) -> Data { var n = UInt16(v).littleEndian; return Data(bytes: &n, count: 2) }
  func le32(_ v: Int) -> Data { var n = UInt32(v).littleEndian; return Data(bytes: &n, count: 4) }
  var out = le16(0) + le16(1) + le16(frames.count)
  var offset = 6 + 16 * frames.count
  for (size, data) in frames {
    out += Data([UInt8(size >= 256 ? 0 : size), UInt8(size >= 256 ? 0 : size), 0, 0]) + le16(1) + le16(32) + le32(data.count) + le32(offset)
    offset += data.count
  }
  for (_, data) in frames { out += data }
  return out
}

for base in [16, 32, 128, 256, 512] {
  try appIcon(base).write(to: iconset.appendingPathComponent("icon_\(base)x\(base).png"))
  try appIcon(base * 2).write(to: iconset.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
try appIcon(512).write(to: resources.appendingPathComponent("icon.png"))
try ico([16, 20, 24, 32, 40, 48, 64, 128, 256].map { ($0, appIcon($0)) }).write(to: resources.appendingPathComponent("icon.ico"))
try trayImage(16, template: true).write(to: resources.appendingPathComponent("trayTemplate.png"))
try trayImage(32, template: true).write(to: resources.appendingPathComponent("trayTemplate@2x.png"))
try ico([16, 20, 24, 32].map { ($0, trayImage($0, template: false)) }).write(to: resources.appendingPathComponent("tray.ico"))

let iconutil = Process()
iconutil.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
iconutil.arguments = ["-c", "icns", iconset.path, "-o", resources.appendingPathComponent("icon.icns").path]
try iconutil.run(); iconutil.waitUntilExit()
guard iconutil.terminationStatus == 0 else { fatalError("iconutil failed") }
print("icons written to \(resources.path)")
