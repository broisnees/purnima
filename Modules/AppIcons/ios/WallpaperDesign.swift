import CoreGraphics
import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// A soft light in the background mesh: centre and radius in canvas units (1000 wide), colour, strength 0-1.
struct Glow {
    let x: CGFloat, y: CGFloat, r: CGFloat, color: Int, alpha: CGFloat
}

/// Year-progress wallpapers. Each style is a base, a mesh of soft glows (the look of stock iOS and Pixel
/// wallpapers), the dot ink and today's accent. Charcoal and Paper stay monochrome. The Android live
/// wallpaper (android/app/src/main/java/app/purnima/calendar/YearWallpaper.kt) mirrors these values.
enum WallpaperDesign: String, CaseIterable {
    case charcoal, paper, midnight, orbit, bloom, tide

    static var selected: WallpaperDesign {
        get { WallpaperDesign(rawValue: UserDefaults.standard.string(forKey: "wallpaperStyle") ?? "") ?? .charcoal }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: "wallpaperStyle") }
    }

    var base: Int {
        switch self {
        case .charcoal: 0x050505
        case .paper: 0xf3f1ec
        case .midnight: 0x03050d
        case .orbit: 0x110913
        case .bloom: 0x020f0e
        case .tide: 0x0d0a1a
        }
    }

    var ink: Int {
        switch self {
        case .charcoal: 0xf2f2f2
        case .paper: 0x1a1a19
        case .midnight: 0xe6eeff
        case .orbit: 0xffe6d4
        case .bloom: 0xb0f3dd
        case .tide: 0xddd4ff
        }
    }

    var accent: Int {
        switch self {
        case .charcoal: 0xffffff
        case .paper: 0x000000
        case .midnight: 0xffc46b
        case .orbit: 0xff7a50
        case .bloom: 0xf4ff86
        case .tide: 0xffa3d2
        }
    }

    var light: Bool { self == .paper }

    var glows: [Glow] {
        switch self {
        case .charcoal: [Glow(x: 320, y: -900, r: 1100, color: 0x2a2a2c, alpha: 0.9),
                         Glow(x: -420, y: 900, r: 1000, color: 0x161618, alpha: 0.9)]
        case .paper: [Glow(x: -300, y: -900, r: 1200, color: 0xffffff, alpha: 1),
                      Glow(x: 420, y: 950, r: 1000, color: 0xe3ded3, alpha: 0.9)]
        case .midnight: [Glow(x: -320, y: -760, r: 1150, color: 0x1d3f9a, alpha: 0.85),
                         Glow(x: 420, y: 640, r: 1050, color: 0x3b1f80, alpha: 0.8),
                         Glow(x: 520, y: -180, r: 700, color: 0x0d5a78, alpha: 0.55)]
        case .orbit: [Glow(x: -420, y: 760, r: 1150, color: 0x7d2550, alpha: 0.85),
                      Glow(x: 420, y: 980, r: 900, color: 0xd9572c, alpha: 0.6),
                      Glow(x: 320, y: -760, r: 1050, color: 0x2c1a55, alpha: 0.85)]
        case .bloom: [Glow(x: -320, y: -680, r: 1100, color: 0x0f6656, alpha: 0.85),
                      Glow(x: 440, y: 320, r: 950, color: 0x1d7d5c, alpha: 0.6),
                      Glow(x: -240, y: 960, r: 950, color: 0x272c72, alpha: 0.75)]
        case .tide: [Glow(x: -360, y: -560, r: 1100, color: 0x4c369a, alpha: 0.85),
                     Glow(x: 460, y: 760, r: 950, color: 0xb04a8f, alpha: 0.6),
                     Glow(x: 420, y: -860, r: 850, color: 0x1d4c8f, alpha: 0.7)]
        }
    }

    // Coordinates in a 1000-unit wide portrait canvas.
    func point(_ i: Int, leap: Bool) -> CGPoint {
        let n = Double(i)
        switch self {
        case .charcoal, .paper, .midnight:
            var d = i, m = 0
            for length in [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] {
                if d < length { break }
                d -= length
                m += 1
            }
            return CGPoint(x: (m % 3 - 1) * 262 + (d % 7 - 3) * 30,
                           y: (m / 3) * 205 + (d / 7) * 30 - 330)
        case .tide:
            let x = Double(i % 19) - 9
            let y = Double(i / 19) - 9.5
            return CGPoint(x: x * 38, y: y * 38 + 56 * sin(x * 0.34 + y * 0.14))
        case .orbit:
            // Nine rings, each with six more days than the previous ring.
            var j = i, capacity = 17
            while j >= capacity { j -= capacity; capacity += 6 }
            let angle = 2 * Double.pi * Double(j) / Double(capacity)
            let radius = Double(capacity) * 5.9
            return CGPoint(x: radius * sin(angle), y: -radius * cos(angle))
        case .bloom:
            let angle = n * 2.39996323
            let radius = 20 * sqrt(n)
            return CGPoint(x: radius * cos(angle), y: radius * sin(angle))
        }
    }

    /// Draws the wallpaper into `ctx`, which spans `size` canvas units (1000 wide, top-left origin).
    /// `day` is 1-based; `count` is the length of the year.
    func draw(in ctx: CGContext, size: CGSize, day: Int, count: Int) {
        let space = CGColorSpace(name: CGColorSpace.sRGB)!
        ctx.setFillColor(Self.color(base))
        ctx.fill(CGRect(origin: .zero, size: size))
        ctx.saveGState()
        ctx.translateBy(x: size.width / 2, y: size.height * 0.537)
        for g in glows {
            let colors = [Self.color(g.color, g.alpha), Self.color(g.color, g.alpha * 0.45), Self.color(g.color, 0)]
            let gradient = CGGradient(colorsSpace: space, colors: colors as CFArray, locations: [0, 0.45, 1])!
            let c = CGPoint(x: g.x, y: g.y)
            ctx.drawRadialGradient(gradient, startCenter: c, startRadius: 0, endCenter: c, endRadius: g.r, options: [])
        }
        var today: CGPoint?
        for i in 0..<count {
            let p = point(i, leap: count == 366)
            if i == day - 1 { today = p; continue }
            let past = i < day - 1
            let r: CGFloat = past ? 8 : 7
            ctx.setFillColor(Self.color(ink, past ? 0.92 : (light ? 0.13 : 0.16)))
            ctx.fillEllipse(in: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r))
        }
        if let p = today {
            // Today: a soft halo, a solid dot and a thin ring.
            let halo = CGGradient(colorsSpace: space, colors: [Self.color(accent, 0.55), Self.color(accent, 0)] as CFArray,
                                  locations: [0, 1])!
            ctx.drawRadialGradient(halo, startCenter: p, startRadius: 0, endCenter: p, endRadius: 54, options: [])
            ctx.setFillColor(Self.color(accent))
            ctx.fillEllipse(in: CGRect(x: p.x - 9, y: p.y - 9, width: 18, height: 18))
            ctx.setStrokeColor(Self.color(accent))
            ctx.setLineWidth(3)
            ctx.strokeEllipse(in: CGRect(x: p.x - 16, y: p.y - 16, width: 32, height: 32))
        }
        ctx.restoreGState()
        // Fine grain over everything so the large soft gradients never band.
        ctx.draw(Self.grain(light: light), in: CGRect(x: 0, y: 0, width: 256, height: 256), byTiling: true)
    }

    static func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat(hex >> 16) / 255, green: CGFloat((hex >> 8) & 255) / 255,
                blue: CGFloat(hex & 255) / 255, alpha: alpha)
    }

    /// A 256 px tile of faint noise: white specks on dark styles, black on Paper.
    static func grain(light: Bool) -> CGImage {
        var seed: UInt64 = 7
        var bytes = [UInt8](repeating: 0, count: 256 * 256 * 4)
        let tone: UInt8 = light ? 0 : 255
        for i in stride(from: 0, to: bytes.count, by: 4) {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            let a = UInt8((seed >> 33) % (light ? 14 : 11))
            // Premultiplied alpha: the colour channels are tone scaled by alpha.
            let v = UInt8(Int(tone) * Int(a) / 255)
            bytes[i] = v; bytes[i + 1] = v; bytes[i + 2] = v; bytes[i + 3] = a
        }
        let provider = CGDataProvider(data: Data(bytes) as CFData)!
        return CGImage(width: 256, height: 256, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: 1024,
                       space: CGColorSpace(name: CGColorSpace.sRGB)!,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                       provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
    }

    #if canImport(UIKit)
    @MainActor
    func image() -> UIImage {
        let calendar = Calendar(identifier: .gregorian)
        let now = Date()
        let day = calendar.ordinality(of: .day, in: .year, for: now)!
        let count = calendar.range(of: .day, in: .year, for: now)!.count
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1.5
        format.opaque = true
        let size = CGSize(width: 1000, height: 2160)
        return UIGraphicsImageRenderer(size: size, format: format).image { renderer in
            draw(in: renderer.cgContext, size: size, day: day, count: count)
        }
    }
    #endif
}
