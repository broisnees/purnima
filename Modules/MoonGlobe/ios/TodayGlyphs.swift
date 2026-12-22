internal import Accelerate
internal import CoreGraphics
internal import CoreText
internal import Foundation
internal import UIKit

/// The two numbers as distance fields: each texel holds how far it is from the number's edge, negative
/// inside, in half sides of the box. Two fields can be blended, which is how one number melts into the other.
enum TodayGlyphs {
  static let size = 256
  private static let drawn = size * 2

  /// Pairs of half floats, first and second number.
  static func fields(font: String, first: String, second: String) -> [UInt16] {
    let a = field(font, first)
    let b = second.isEmpty ? a : field(font, second)
    var pairs = [Float](repeating: 0, count: size * size * 2)
    for i in a.indices {
      pairs[2 * i] = a[i]
      pairs[2 * i + 1] = b[i]
    }
    var half = [UInt16](repeating: 0, count: pairs.count)
    pairs.withUnsafeMutableBytes { from in
      half.withUnsafeMutableBytes { to in
        var source = vImage_Buffer(data: from.baseAddress, height: 1, width: vImagePixelCount(size * size * 2), rowBytes: from.count)
        var target = vImage_Buffer(data: to.baseAddress, height: 1, width: vImagePixelCount(size * size * 2), rowBytes: to.count)
        vImageConvert_PlanarFtoPlanar16F(&source, &target, 0)
      }
    }
    return half
  }

  private static func face(_ name: String, _ points: CGFloat) -> CTFont {
    guard !name.isEmpty, let data = NSDataAsset(name: name)?.data, let found = CTFontManagerCreateFontDescriptorFromData(data as CFData)
    else { return UIFont.systemFont(ofSize: points, weight: .semibold) as CTFont }
    return CTFontCreateWithFontDescriptor(found, points, nil)
  }

  private static func line(_ font: String, _ text: String, _ points: CGFloat) -> CTLine {
    CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [
      NSAttributedString.Key(kCTFontAttributeName as String): face(font, points),
      NSAttributedString.Key(kCTForegroundColorAttributeName as String): UIColor.white.cgColor,
    ]))
  }

  private static func field(_ font: String, _ text: String) -> [Float] {
    let side = CGFloat(drawn)
    var ink = [UInt8](repeating: 0, count: drawn * drawn)
    ink.withUnsafeMutableBytes { bytes in
      guard let context = CGContext(
        data: bytes.baseAddress, width: drawn, height: drawn, bitsPerComponent: 8, bytesPerRow: drawn,
        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
      else { return }
      // Two wide digits, or a tall face, shrink to stay inside the ring.
      let whole = CTLineGetImageBounds(line(font, text, side * 0.64), context)
      let fit = min(1, side * 0.74 / max(whole.width, 1), side * 0.52 / max(whole.height, 1))
      let drawnLine = line(font, text, side * 0.64 * fit)
      let box = CTLineGetImageBounds(drawnLine, context)
      context.textPosition = CGPoint(x: side / 2 - box.midX, y: side * 0.46 - box.midY)
      CTLineDraw(drawnLine, context)
    }
    let far: Float = 1e9
    var out = ink.map { $0 > 127 ? 0 : far }
    var into = ink.map { $0 > 127 ? far : 0 }
    spread(&out)
    spread(&into)
    // Each texel averages four drawn pixels, which smooths the steps out of the edge.
    return (0..<size * size).map { n in
      let at = n / size * 2 * drawn + n % size * 2
      var sum: Float = 0
      for k in [at, at + 1, at + drawn, at + drawn + 1] { sum += out[k].squareRoot() - into[k].squareRoot() }
      return sum / 4 / Float(drawn / 2)
    }
  }

  /// The exact squared distance to the nearest zero, rows then columns (Felzenszwalb and Huttenlocher).
  private static func spread(_ field: inout [Float]) {
    let count = drawn
    var line = [Float](repeating: 0, count: count)
    var seat = [Int](repeating: 0, count: count)
    var edge = [Float](repeating: 0, count: count + 1)
    field.withUnsafeMutableBufferPointer { field in
      func pass(_ start: Int, _ step: Int) {
        for i in 0..<count { line[i] = field[start + i * step] }
        var k = 0
        seat[0] = 0
        edge[0] = -.greatestFiniteMagnitude
        edge[1] = .greatestFiniteMagnitude
        for q in 1..<count {
          var meet: Float
          while true {
            let v = seat[k]
            meet = ((line[q] + Float(q * q)) - (line[v] + Float(v * v))) / Float(2 * q - 2 * v)
            if meet > edge[k] || k == 0 { break }
            k -= 1
          }
          if meet > edge[k] { k += 1 }
          seat[k] = q
          edge[k] = k == 0 ? -.greatestFiniteMagnitude : meet
          edge[k + 1] = .greatestFiniteMagnitude
        }
        k = 0
        for q in 0..<count {
          while edge[k + 1] < Float(q) { k += 1 }
          let away = Float(q - seat[k])
          field[start + q * step] = away * away + line[seat[k]]
        }
      }
      for x in 0..<count { pass(x, count) }
      for y in 0..<count { pass(y * count, 1) }
    }
  }
}
