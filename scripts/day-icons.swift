// Draws the numbers of the "Today" launcher icon: 1 to 32 in three fonts, Nepali and Latin digits, turned
// into outlines with CoreText so they stay sharp at every density. Only needed to change a font.
// Run from the app root, then let the second script fit the numbers and build every look from them:
//   swift scripts/day-icons.swift && python3 scripts/day-looks.py <path to chrome>
// Writes drawable/ic_day*_foreground.xml.
import CoreGraphics
import CoreText
import Foundation

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let res = root.appendingPathComponent("android/app/src/main/res")
let fontURL = root.appendingPathComponent("android/app/src/main/assets/fonts/Baloo2.ttf")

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

func vector(_ data: String) -> String {
  """
  <vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#111111" android:fillType="evenOdd" android:pathData="\(data)"/>
  </vector>

  """
}

func write(_ text: String, _ url: URL) {
  try! FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  try! text.write(to: url, atomically: true, encoding: .utf8)
}

for st in styles {
  style = st
  let tag = st.id.isEmpty ? "" : "_\(st.id.lowercased())_"
  for n in 1...32 { write(vector(pathData(numeral(n))), res.appendingPathComponent("drawable/ic_day\(tag)\(n)_foreground.xml")) }
}
