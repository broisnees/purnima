// Renders the 30 tithi moon phases from NASA's LRO colour map onto a lit sphere.
// Run: bun run moons. Writes src/assets/moon/moon-full.png (the lit disc) and shade-NN.png, one
// black mask per tithi that darkens the full moon to that phase, so the app ships one photo.
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
let root = args.count > 1 ? args[1] : FileManager.default.currentDirectoryPath
let size = 480
let tex = CGImageSourceCreateWithURL(URL(fileURLWithPath: "\(root)/scripts/assets/moon-lroc.jpg") as CFURL, nil)
  .flatMap { CGImageSourceCreateImageAtIndex($0, 0, nil) }!
let tw = tex.width, th = tex.height
var texels = [UInt8](repeating: 0, count: tw * th * 4)
let tctx = CGContext(data: &texels, width: tw, height: th, bitsPerComponent: 8, bytesPerRow: tw * 4,
                     space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
tctx.draw(tex, in: CGRect(x: 0, y: 0, width: tw, height: th))

func lin(_ v: Double) -> Double { let c = v / 255; return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
func srgb(_ v: Double) -> UInt8 { let c = max(0, min(1, v)); let s = c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1 / 2.4) - 0.055; return UInt8(s * 255 + 0.5) }
let lut = (0..<256).map { lin(Double($0)) }

/// Bilinear sample of the map in linear light, as grey (the moon is nearly neutral; the colour map's tint is kept faintly).
func sample(_ u: Double, _ v: Double) -> (Double, Double, Double) {
  let x = u * Double(tw) - 0.5, y = v * Double(th) - 0.5
  let x0 = Int(floor(x)), y0 = Int(floor(y)), fx = x - floor(x), fy = y - floor(y)
  var acc = (0.0, 0.0, 0.0)
  for (dx, dy, w) in [(0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)] {
    let xi = ((x0 + dx) % tw + tw) % tw, yi = max(0, min(th - 1, y0 + dy))
    let i = (yi * tw + xi) * 4
    acc.0 += lut[Int(texels[i])] * w; acc.1 += lut[Int(texels[i + 1])] * w; acc.2 += lut[Int(texels[i + 2])] * w
  }
  return acc
}

let ss = 3 // supersampling per axis for a clean limb and terminator

/// Lommel-Seeliger with a little Lambert: the flat-looking full moon, a soft terminator.
func shade(_ mu0: Double, _ z: Double) -> Double { mu0 > 0 ? 0.75 * 2 * mu0 / (mu0 + z) + 0.25 * mu0 : 0 }

func write(_ px: inout [UInt8], _ name: String) {
  let ctx = CGContext(data: &px, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: "\(root)/src/assets/moon/\(name).png") as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
  CGImageDestinationFinalize(dest)
}

/// Calls body(x, y, z, weight) for each supersample inside the disc of pixel (i, j).
func samples(_ i: Int, _ j: Int, _ body: (Double, Double, Double) -> Void) -> Double {
  var hit = 0
  for sj in 0..<ss {
    for si in 0..<ss {
      let x = ((Double(i) + (Double(si) + 0.5) / Double(ss)) / Double(size)) * 2 - 1
      let y = 1 - ((Double(j) + (Double(sj) + 0.5) / Double(ss)) / Double(size)) * 2
      let rr = x * x + y * y
      if rr > 1 { continue }
      body(x, y, sqrt(1 - rr)); hit += 1
    }
  }
  return Double(hit) / Double(ss * ss)
}

// The full moon: map colour times its full-phase brightness.
var full = [UInt8](repeating: 0, count: size * size * 4)
for j in 0..<size {
  for i in 0..<size {
    var r = 0.0, g = 0.0, b = 0.0, n = 0.0
    let cover = samples(i, j) { x, y, z in
      let (cr, cg, cb) = sample(0.5 + atan2(x, z) / (2 * .pi), 0.5 - asin(y) / .pi)
      let k = 1.9 * shade(z, z)
      let grey = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb
      r += (0.85 * grey + 0.15 * cr) * k; g += (0.85 * grey + 0.15 * cg) * k; b += (0.85 * grey + 0.15 * cb) * k; n += 1
    }
    if cover == 0 { continue }
    let o = (j * size + i) * 4
    full[o] = UInt8(Double(srgb(r / n)) * cover + 0.5); full[o + 1] = UInt8(Double(srgb(g / n)) * cover + 0.5)
    full[o + 2] = UInt8(Double(srgb(b / n)) * cover + 0.5); full[o + 3] = UInt8(cover * 255 + 0.5)
  }
}
write(&full, "moon-full")

// One mask per tithi: black whose opacity turns the full moon's brightness into that phase's.
for tithi in 0..<30 {
  // Elongation: 12 degrees per tithi, measured at the end of the tithi (Purnima = 180, Aunsi = 360).
  let e = Double(tithi + 1) * 12 * .pi / 180
  let L = (sin(e), 0.0, -cos(e))
  let earthshine = 0.16 * (1 + cos(e)) / 2 / 1.9 // Earth's light on the night side: strongest at new moon, gone at full
  var px = [UInt8](repeating: 0, count: size * size * 4)
  for j in 0..<size {
    for i in 0..<size {
      var ratio = 0.0, n = 0.0
      let cover = samples(i, j) { x, y, z in
        let mu0 = x * L.0 + y * L.1 + z * L.2
        // Work in display space so the black overlay reproduces the lit tone after sRGB encoding.
        let k = min(1, (shade(mu0, z) + earthshine) / shade(z, z))
        ratio += pow(k, 1 / 2.2); n += 1
      }
      if cover == 0 { continue }
      let alpha = (1 - ratio / n) * cover
      px[(j * size + i) * 4 + 3] = UInt8(alpha * 255 + 0.5)
    }
  }
  write(&px, String(format: "shade-%02d", tithi))
}
// Small finished phases for the phase picker: 96 px each, lit straight from the map.
let small = 96
for tithi in 0..<30 {
  let e = Double(tithi + 1) * 12 * .pi / 180
  let L = (sin(e), 0.0, -cos(e))
  let earthshine = 0.16 * (1 + cos(e)) / 2
  var px = [UInt8](repeating: 0, count: small * small * 4)
  for j in 0..<small {
    for i in 0..<small {
      var r = 0.0, g = 0.0, b = 0.0, n = 0.0, hit = 0
      for sj in 0..<4 {
        for si in 0..<4 {
          let x = ((Double(i) + (Double(si) + 0.5) / 4) / Double(small)) * 2 - 1
          let y = 1 - ((Double(j) + (Double(sj) + 0.5) / 4) / Double(small)) * 2
          let rr = x * x + y * y
          if rr > 1 { continue }
          let z = sqrt(1 - rr)
          let (cr, cg, cb) = sample(0.5 + atan2(x, z) / (2 * .pi), 0.5 - asin(y) / .pi)
          let mu0 = x * L.0 + y * L.1 + z * L.2
          let k = 1.9 * shade(mu0, z) + earthshine * 0.35
          let grey = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb
          r += (0.85 * grey + 0.15 * cr) * k; g += (0.85 * grey + 0.15 * cg) * k; b += (0.85 * grey + 0.15 * cb) * k; n += 1; hit += 1
        }
      }
      if hit == 0 { continue }
      let cover = Double(hit) / 16
      let o = (j * small + i) * 4
      px[o] = UInt8(Double(srgb(r / n)) * cover + 0.5); px[o + 1] = UInt8(Double(srgb(g / n)) * cover + 0.5)
      px[o + 2] = UInt8(Double(srgb(b / n)) * cover + 0.5); px[o + 3] = UInt8(cover * 255 + 0.5)
    }
  }
  let ctx = CGContext(data: &px, width: small, height: small, bitsPerComponent: 8, bytesPerRow: small * 4,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: String(format: "\(root)/src/assets/moon/phase-%02d.png", tithi)) as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
  CGImageDestinationFinalize(dest)
}
print("wrote moon-full, 30 shades and 30 small phases")
