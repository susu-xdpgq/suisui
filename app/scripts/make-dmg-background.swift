import AppKit
import Foundation

// Usage (run in app/): swift scripts/make-dmg-background.swift
// Reads the window size, icon size and icon positions from build.dmg in package.json, so the drawing
// always matches the layout electron-builder applies. Writes resources/dmg-background.png (1x) and
// resources/dmg-background@2x.png; electron-builder merges the pair into a HiDPI background and sizes
// the window from it. Finder coordinates: top-left origin, icon x/y are icon centres.
func fail(_ message: String) -> Never {
    FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    exit(1)
}
guard let data = FileManager.default.contents(atPath: "package.json"),
      let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let dmg = (root["build"] as? [String: Any])?["dmg"] as? [String: Any],
      let window = dmg["window"] as? [String: Any],
      let width = window["width"] as? Double, let height = window["height"] as? Double,
      let iconSize = dmg["iconSize"] as? Double,
      let contents = dmg["contents"] as? [[String: Any]], contents.count == 2,
      let appX = contents[0]["x"] as? Double, let iconY = contents[0]["y"] as? Double,
      let appsX = contents[1]["x"] as? Double, (contents[1]["y"] as? Double) == iconY
else { fail("package.json 的 build.dmg 需要 window.width/height、iconSize 和两个同一高度的 contents（先岁岁，后应用程序）。请在 app/ 下运行。") }

func color(_ hex: UInt32) -> NSColor {
    NSColor(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
}
// Same tokens as the top of src/renderer/styles.css (see design/ui/desktop.md).
let paper = color(0xF7F6F2), ink = color(0x1D2621), secondary = color(0x4E5A53), accent = color(0x2E5B47)

func draw(scale: Double, name: String) throws {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(width * scale), pixelsHigh: Int(height * scale),
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    bitmap.size = NSSize(width: width, height: height)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    let y = { (top: Double) in height - top } // Finder top-left → AppKit bottom-left

    paper.setFill()
    NSRect(x: 0, y: 0, width: width, height: height).fill()

    // Arrow between the two icons, on the icons' centre line.
    let gap = 28.0
    let start = appX + iconSize / 2 + gap, end = appsX - iconSize / 2 - gap
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: start, y: y(iconY)))
    arrow.line(to: NSPoint(x: end, y: y(iconY)))
    arrow.move(to: NSPoint(x: end - 16, y: y(iconY) + 16))
    arrow.line(to: NSPoint(x: end, y: y(iconY)))
    arrow.line(to: NSPoint(x: end - 16, y: y(iconY) - 16))
    arrow.lineWidth = 5
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    accent.setStroke()
    arrow.stroke()

    // Two lines of instructions below the icon labels.
    let centered = NSMutableParagraphStyle()
    centered.alignment = .center
    func text(_ string: String, size: CGFloat, weight: NSFont.Weight, color: NSColor, top: Double) {
        let attributes: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color, .paragraphStyle: centered,
        ]
        let line = NSAttributedString(string: string, attributes: attributes)
        let lineHeight = line.size().height
        line.draw(in: NSRect(x: 0, y: y(top) - lineHeight, width: width, height: lineHeight))
    }
    let textTop = iconY + iconSize / 2 + 48
    text("把「岁岁」拖到右边的「应用程序」", size: 16, weight: .semibold, color: ink, top: textTop)
    text("装好后从「应用程序」里打开，不要在这个窗口里直接双击", size: 12, weight: .regular, color: secondary, top: textTop + 28)

    NSGraphicsContext.restoreGraphicsState()
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "resources/" + name))
}
try draw(scale: 1, name: "dmg-background.png")
try draw(scale: 2, name: "dmg-background@2x.png")
print("Generated resources/dmg-background.png and @2x (\(Int(width))×\(Int(height)))")
