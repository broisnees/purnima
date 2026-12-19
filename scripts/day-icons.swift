// Generates the "Today" launcher icon set: one adaptive icon per Bikram Sambat day (१ to ३२), drawn as
// vector paths so they stay sharp at every density. The day number is Baloo 2 ExtraBold (the bundled,
// OFL font in android/app/src/main/assets/fonts), turned into outlines with CoreText.
// Run from the app root: swift scripts/day-icons.swift [contact-sheet.png [style id]]
// Writes drawable/ic_dayN_foreground.xml, drawable/ic_dayN_monochrome.xml, mipmap-anydpi-v26/ic_dayN.xml,
// the picker thumbnail src/assets/launcher/Today.png and, when a path is given, a contact sheet of all 32.
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let res = root.appendingPathComponent("android/app/src/main/res")
let fontURL = root.appendingPathComponent("android/app/src/main/assets/fonts/Baloo2.ttf")

// Palette: the Ink icon's own colours and nothing else.
let ink0 = CGColor(srgbRed: 0x26 / 255, green: 0x26 / 255, blue: 0x26 / 255, alpha: 1)
let ink1 = CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)
let paper = CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1)
let accent = CGColor(srgbRed: 0xAA / 255, green: 0xAA / 255, blue: 0xAA / 255, alpha: 1)
func hex(_ c: CGColor) -> String {
  let p = c.components!
  return String(format: "#%02X%02X%02X", Int(round(p[0] * 255)), Int(round(p[1] * 255)), Int(round(p[2] * 255)))
}

func loadFont(_ url: URL, weight: Int? = nil) -> CTFont {
  let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as! [CTFontDescriptor]
  var d = descriptors[0]
  if let w = weight {
    d = CTFontDescriptorCreateCopyWithAttributes(d, [kCTFontVariationAttribute: [0x7767_6874: w]] as CFDictionary)
  }
  return CTFontCreateWithFontDescriptor(d, 100, nil)
}
let fonts = root.appendingPathComponent("src/assets/fonts")

/// One look of the Today icon: a font and a script for the digits. `id` is the alias and resource
/// suffix; the empty one is the original Nepali Round set, kept so a home screen shortcut survives.
struct Style { let id: String; let font: CTFont; let latin: Bool; let tighten: CGFloat }
// Round: Baloo 2 at weight 800 (ExtraBold), the same cut the status bar badge uses.
let roundFont = loadFont(fontURL, weight: 800)
let classic = loadFont(fonts.appendingPathComponent("RozhaOne-Regular.ttf"))
// Rozha One draws its Nepali digit code points as Latin numerals, so Classic Nepali takes Kadwa Bold.
let classicNe = loadFont(fonts.appendingPathComponent("Kadwa-Bold.ttf"))
let clean = loadFont(fonts.appendingPathComponent("Mukta-Bold.ttf"))
let styles = [
  Style(id: "", font: roundFont, latin: false, tighten: 4), Style(id: "L", font: roundFont, latin: true, tighten: 4),
  Style(id: "S", font: classicNe, latin: false, tighten: 2), Style(id: "SL", font: classic, latin: true, tighten: 2),
  Style(id: "M", font: clean, latin: false, tighten: 3), Style(id: "ML", font: clean, latin: true, tighten: 3),
]
var style = styles[0]
var font: CTFont { style.font }

func chars(_ n: Int) -> [UniChar] {
  String(n).unicodeScalars.map { style.latin ? UniChar($0.value) : UniChar(0x0966 + Int($0.value) - 48) }
}

/// The number's outline at font size 100, y down, origin at the baseline's left end, overlaps removed.
func numeral(_ n: Int) -> CGPath {
  let chars = chars(n)
  var glyphs = [CGGlyph](repeating: 0, count: chars.count)
  CTFontGetGlyphsForCharacters(font, chars, &glyphs, chars.count)
  var advances = [CGSize](repeating: .zero, count: glyphs.count)
  CTFontGetAdvancesForGlyphs(font, .horizontal, glyphs, &advances, glyphs.count)
  let path = CGMutablePath()
  var x: CGFloat = 0
  for (glyph, advance) in zip(glyphs, advances) {
    var t = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: x, ty: 0)
    if let g = CTFontCreatePathForGlyph(font, glyph, &t) { path.addPath(g) }
    // Pull the pair together a little: the font's spacing is set for running text.
    x += advance.width - style.tighten
  }
  return path.normalized()
}

// Geometry in the 108-unit adaptive icon space. The safe zone is the circle of radius 33 at the centre.
// A 54-unit page with 14-unit corners still sits inside it (corner reach 13·√2 + 14 ≈ 32.4).
let page = CGRect(x: 27, y: 27, width: 54, height: 54)
let pageRadius: CGFloat = 14
let header: CGFloat = 11 // height of the grey band at the top of the page
let holeRadius: CGFloat = 2, holeGap: CGFloat = 24

/// The page: a white sheet under a grey band, with the band punched by two binding holes.
func pageShape() -> (sheet: CGPath, band: CGPath, holes: CGPath) {
  let sheet = CGPath(roundedRect: page, cornerWidth: pageRadius, cornerHeight: pageRadius, transform: nil)
  let band = CGPath(rect: CGRect(x: page.minX, y: page.minY, width: page.width, height: header), transform: nil)
  let holes = CGMutablePath()
  for dx in [-holeGap / 2, holeGap / 2] {
    holes.addEllipse(in: CGRect(x: 54 + dx - holeRadius, y: page.minY + header / 2 - holeRadius,
                                width: holeRadius * 2, height: holeRadius * 2))
  }
  return (sheet, band, holes)
}

/// Digit ink height and the widest any number may get, both in icon units. All 32 share one size so
/// the number does not jump between days; only the widest pairs narrow to fit the page.
let digitHeight: CGFloat = 21
let maxWidth: CGFloat = 38

var digits: CGRect { (0...9).map { numeral($0).boundingBoxOfPath }.reduce(CGRect.null) { $0.union($1) } }

func placedNumeral(_ n: Int) -> CGPath {
  let raw = numeral(n)
  // Scale from the digit zero's ink height so every number shares the same size.
  let zero = numeral(0).boundingBoxOfPath
  let s = digitHeight / zero.height
  var b = raw.boundingBoxOfPath
  let sx = min(s, maxWidth / b.width)
  // Centre on the writing area below the band. The vertical reference spans every digit, so the tails
  // of ३ and ६ clear the page edge and all numbers share one baseline.
  let area = CGRect(x: page.minX, y: page.minY + header, width: page.width, height: page.height - header)
  var t = CGAffineTransform(scaleX: sx, y: s)
  b = raw.boundingBoxOfPath.applying(t)
  let span = digits.applying(t)
  t = t.concatenating(CGAffineTransform(translationX: area.midX - b.midX, y: area.midY - span.midY))
  return raw.copy(using: &t)!
}

struct Layer { let path: CGPath; let color: CGColor }

func foreground(_ n: Int) -> [Layer] {
  let (sheet, band, holes) = pageShape()
  return [
    Layer(path: sheet.intersection(band).subtracting(holes), color: accent),
    Layer(path: sheet.subtracting(band), color: paper),
    Layer(path: placedNumeral(n), color: ink1),
  ]
}

/// Themed icons tint one shape, so the monochrome layer is the page with the number, the binding holes
/// and the band's seam cut out of it.
func monochrome(_ n: Int) -> CGPath {
  let (sheet, _, holes) = pageShape()
  let seam = CGPath(rect: CGRect(x: page.minX, y: page.minY + header - 0.8, width: page.width, height: 1.6), transform: nil)
  return sheet.subtracting(seam).subtracting(holes).subtracting(placedNumeral(n))
}

// MARK: Vector drawable output

func pathData(_ path: CGPath) -> String {
  var out = ""
  func f(_ v: CGFloat) -> String {
    var s = String(format: "%.2f", v)
    while s.hasSuffix("0") { s.removeLast() }
    if s.hasSuffix(".") { s.removeLast() }
    return s == "-0" ? "0" : s
  }
  func p(_ pt: CGPoint) -> String { "\(f(pt.x)) \(f(pt.y))" }
  path.applyWithBlock { e in
    let pts = e.pointee.points
    switch e.pointee.type {
    case .moveToPoint: out += "M\(p(pts[0]))"
    case .addLineToPoint: out += "L\(p(pts[0]))"
    case .addQuadCurveToPoint: out += "Q\(p(pts[0])) \(p(pts[1]))"
    case .addCurveToPoint: out += "C\(p(pts[0])) \(p(pts[1])) \(p(pts[2]))"
    case .closeSubpath: out += "Z"
    @unknown default: break
    }
  }
  return out
}

func vector(_ layers: [(String, CGColor)]) -> String {
  var xml = "<vector xmlns:android=\"http://schemas.android.com/apk/res/android\" android:width=\"108dp\" android:height=\"108dp\" android:viewportWidth=\"108\" android:viewportHeight=\"108\">\n"
  for (data, color) in layers {
    xml += "  <path android:fillColor=\"\(hex(color))\" android:fillType=\"evenOdd\" android:pathData=\"\(data)\"/>\n"
  }
  return xml + "</vector>\n"
}

func write(_ text: String, _ url: URL) {
  try! FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  try! text.write(to: url, atomically: true, encoding: .utf8)
}

for st in styles {
  style = st
  let tag = st.id.isEmpty ? "" : "_\(st.id.lowercased())_"
  for n in 1...32 {
    let name = "ic_day\(tag)\(n)"
    write(vector(foreground(n).map { (pathData($0.path), $0.color) }),
          res.appendingPathComponent("drawable/\(name)_foreground.xml"))
    write(vector([(pathData(monochrome(n)), ink1)]), res.appendingPathComponent("drawable/\(name)_monochrome.xml"))
    write("""
    <adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
      <background android:drawable="@drawable/ic_launcher_background" />
      <foreground android:drawable="@drawable/\(name)_foreground" />
      <monochrome android:drawable="@drawable/\(name)_monochrome" />
    </adaptive-icon>

    """, res.appendingPathComponent("mipmap-anydpi-v26/\(name).xml"))
  }
}

// MARK: Previews

/// A superellipse like the picker's other thumbnails, in the 108-unit space, covering the 72-unit view.
func squircle(_ rect: CGRect) -> CGPath {
  let path = CGMutablePath()
  let steps = 256
  for i in 0..<steps {
    let a = CGFloat(i) / CGFloat(steps) * 2 * .pi
    let c = cos(a), s = sin(a)
    let x = rect.midX + rect.width / 2 * copysign(pow(abs(c), 2 / 5), c)
    let y = rect.midY + rect.height / 2 * copysign(pow(abs(s), 2 / 5), s)
    i == 0 ? path.move(to: CGPoint(x: x, y: y)) : path.addLine(to: CGPoint(x: x, y: y))
  }
  path.closeSubpath()
  return path
}

enum Mask { case squircle, circle, themed }

func draw(_ n: Int, in ctx: CGContext, at origin: CGPoint, size: CGFloat, mask: Mask) {
  ctx.saveGState()
  // Show the 72-unit visible part of the 108-unit icon.
  ctx.translateBy(x: origin.x, y: origin.y)
  ctx.scaleBy(x: size / 72, y: size / 72)
  ctx.translateBy(x: -18, y: -18)
  let view = CGRect(x: 18, y: 18, width: 72, height: 72)
  ctx.addPath(mask == .squircle ? squircle(view) : CGPath(ellipseIn: view, transform: nil))
  ctx.clip()
  if mask == .themed {
    // Material You style: a tonal ground with the monochrome layer tinted on top.
    ctx.setFillColor(CGColor(srgbRed: 0.16, green: 0.17, blue: 0.2, alpha: 1))
    ctx.fill(view)
    ctx.setFillColor(CGColor(srgbRed: 0.8, green: 0.84, blue: 0.95, alpha: 1))
    ctx.addPath(monochrome(n))
    ctx.fillPath(using: .evenOdd)
  } else {
    let gradient = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: [ink0, ink1] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(gradient, start: CGPoint(x: 54, y: 20), end: CGPoint(x: 54, y: 88), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    for layer in foreground(n) {
      ctx.setFillColor(layer.color)
      ctx.addPath(layer.path)
      ctx.fillPath(using: .evenOdd)
    }
  }
  ctx.restoreGState()
}

func png(_ width: Int, _ height: Int, _ url: URL, _ body: (CGContext) -> Void) {
  let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  // Top-left origin, y down, like the vector space.
  ctx.translateBy(x: 0, y: CGFloat(height))
  ctx.scaleBy(x: 1, y: -1)
  body(ctx)
  let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
  CGImageDestinationFinalize(dest)
}

// The picker thumbnail, same size and shape as the other choices.
// The picker's thumbnails: per style, all 32 days in one sprite (8 by 4 cells of 124 px), so the
// picker shows today's real day. TodaySprite.png for the original, TodaySprite-L.png and so on.
for st in styles {
  style = st
  let cell: CGFloat = 124
  png(Int(cell * 8), Int(cell * 4), root.appendingPathComponent("src/assets/launcher/TodaySprite\(st.id.isEmpty ? "" : "-" + st.id).png")) { ctx in
    for n in 1...32 {
      draw(n, in: ctx, at: CGPoint(x: CGFloat((n - 1) % 8) * cell, y: CGFloat((n - 1) / 8) * cell), size: cell, mask: .squircle)
    }
  }
}

if CommandLine.arguments.count > 1 {
  // 32 icons in rows of 8, then a row at launcher size, then circle and themed masks.
  let cell: CGFloat = 132, icon: CGFloat = 108, pad: CGFloat = 12
  let cols = 8
  let width = Int(cell * CGFloat(cols) + pad)
  let height = Int(cell * 7 + pad)
  style = styles.first { $0.id == (CommandLine.arguments.count > 2 ? CommandLine.arguments[2] : "") } ?? styles[0]
  png(width, height, URL(fileURLWithPath: CommandLine.arguments[1])) { ctx in
    ctx.setFillColor(CGColor(srgbRed: 0.93, green: 0.93, blue: 0.94, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
    for n in 1...32 {
      let i = n - 1
      draw(n, in: ctx, at: CGPoint(x: pad + CGFloat(i % cols) * cell, y: pad + CGFloat(i / cols) * cell), size: icon, mask: .squircle)
    }
    // Real launcher size (about 54 px at this scale) on a dark wallpaper strip.
    ctx.setFillColor(CGColor(srgbRed: 0.1, green: 0.11, blue: 0.13, alpha: 1))
    ctx.fill(CGRect(x: 0, y: pad + 4 * cell - 6, width: CGFloat(width), height: cell))
    for (i, n) in [1, 9, 14, 18, 23, 27, 30, 32].enumerated() {
      draw(n, in: ctx, at: CGPoint(x: pad + 30 + CGFloat(i) * cell, y: pad + 4 * cell + 24), size: 54, mask: .squircle)
    }
    for (i, n) in [3, 11, 16, 20, 25, 28, 31, 32].enumerated() {
      draw(n, in: ctx, at: CGPoint(x: pad + CGFloat(i) * cell, y: pad + 5 * cell), size: icon, mask: .circle)
      draw(n, in: ctx, at: CGPoint(x: pad + CGFloat(i) * cell, y: pad + 6 * cell), size: icon, mask: .themed)
    }
  }
}
