// Renders the wallpaper picker thumbnails from Modules/AppIcons/ios/WallpaperDesign.swift.
// Run: bun run wallpapers (compiles this as main.swift next to the design file and writes the PNGs).
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let width = 360, height = 778
let units = CGSize(width: 1000, height: 1000 * CGFloat(height) / CGFloat(width))
let calendar = Calendar(identifier: .gregorian)
let now = Date()
let day = calendar.ordinality(of: .day, in: .year, for: now)!
let count = calendar.range(of: .day, in: .year, for: now)!.count

for design in WallpaperDesign.allCases {
    let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpace(name: CGColorSpace.sRGB)!,
                        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    // Top-left origin in canvas units, like UIKit.
    ctx.translateBy(x: 0, y: CGFloat(height))
    ctx.scaleBy(x: CGFloat(width) / 1000, y: -CGFloat(width) / 1000)
    design.draw(in: ctx, size: units, day: day, count: count)
    let image = ctx.makeImage()!
    for dir in CommandLine.arguments.dropFirst() {
        let url = URL(fileURLWithPath: "\(dir)/\(design.rawValue).png")
        let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
        CGImageDestinationAddImage(dest, image, nil)
        CGImageDestinationFinalize(dest)
    }
}
