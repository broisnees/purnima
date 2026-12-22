internal import Foundation
internal import Metal
internal import MetalKit
internal import QuartzCore
internal import UIKit

/// What to draw. `scene` and `look` are the shader's numbers for them; `tint` is 0xRRGGBB.
struct TodayStyle: Equatable {
  var scene: Float
  var look: Float
  var tint: Int
  var font: String
  var first: String
  var second: String

  var colour: SIMD3<Float> { SIMD3(Float(tint >> 16 & 255), Float(tint >> 8 & 255), Float(tint & 255)) / 255 }
  var numbers: String { "\(font)|\(first)|\(second)" }
}

/// Today's number and the light behind it, drawn by one fragment shader: at 0.7 of the screen's pixels, 30
/// times a second, and only while it is in a window. With Reduce Motion on it draws one still frame.
/// TodayLightTextureView.kt has the same shader and timing.
final class TodayLightView: MTKView, MTKViewDelegate {
  private struct Uniforms {
    var shape: SIMD4<Float>
    var ring: SIMD4<Float>
    var state: SIMD4<Float>
    var color: SIMD4<Float>
    var size: SIMD2<Float>
  }

  var onTurn: ((Bool) -> Void)?
  var style: TodayStyle? {
    didSet {
      guard let style, style != oldValue else { return }
      if oldValue == nil || still {
        scene = style.scene
        look = style.look
        tint = style.colour
      }
      if style.numbers != oldValue?.numbers { write(style) }
      if still { setNeedsDisplay() }
    }
  }

  private let queue: (any MTLCommandQueue)?
  private var pipeline: (any MTLRenderPipelineState)?
  private var glyphs: (any MTLTexture)?
  private let still = UIAccessibility.isReduceMotionEnabled
  private var seconds = 0.0
  private var last: CFTimeInterval = 0
  /// The scene and look on screen; a new one waits for the light to dip.
  private var scene: Float = 0
  private var look: Float = 0
  private var dip: Float = 1
  private var tint = SIMD3<Float>(repeating: 0)
  private var turned = false

  init() {
    let gpu = MTLCreateSystemDefaultDevice()
    queue = gpu?.makeCommandQueue()
    super.init(frame: .zero, device: gpu)
    backgroundColor = UIColor(red: 0.043, green: 0.043, blue: 0.047, alpha: 1)
    isUserInteractionEnabled = false
    colorPixelFormat = .bgra8Unorm
    autoResizeDrawable = false
    preferredFramesPerSecond = 30
    isPaused = true
    enableSetNeedsDisplay = still
    delegate = self
    guard let gpu else { return }
    do {
      let library = try gpu.makeLibrary(source: TodayLightView.shader, options: nil)
      let description = MTLRenderPipelineDescriptor()
      description.vertexFunction = library.makeFunction(name: "todayCorner")
      description.fragmentFunction = library.makeFunction(name: "todayLight")
      description.colorAttachments[0].pixelFormat = colorPixelFormat
      pipeline = try gpu.makeRenderPipelineState(descriptor: description)
    } catch {
      NSLog("TodayLight: %@", String(describing: error))
    }
  }

  @available(*, unavailable)
  required init(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  /// Measures the numbers off the main thread; the light waits for the first ones.
  private func write(_ style: TodayStyle) {
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let fields = TodayGlyphs.fields(font: style.font, first: style.first, second: style.second)
      DispatchQueue.main.async {
        guard let self, self.style?.numbers == style.numbers, let device = self.device else { return }
        let side = TodayGlyphs.size
        let description = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rg16Float, width: side, height: side, mipmapped: false)
        guard let texture = device.makeTexture(descriptor: description) else { return }
        fields.withUnsafeBytes {
          texture.replace(region: MTLRegionMake2D(0, 0, side, side), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: side * 4)
        }
        self.glyphs = texture
        if self.still { self.setNeedsDisplay() }
      }
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    last = 0
    isPaused = still || window == nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let scale = (window?.screen.scale ?? 2) * 0.7
    drawableSize = CGSize(width: max(1, bounds.width * scale), height: max(1, bounds.height * scale))
    if still { setNeedsDisplay() }
  }

  func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

  func draw(in view: MTKView) {
    guard let style, let glyphs, let pipeline, let pass = currentRenderPassDescriptor, let drawable = currentDrawable,
      let commands = queue?.makeCommandBuffer(), let encoder = commands.makeRenderCommandEncoder(descriptor: pass)
    else { return }
    let clock = CACurrentMediaTime()
    // A pause (another app, the lock screen) never makes the light jump.
    let step = last == 0 ? 0 : min(clock - last, 0.1)
    last = clock
    seconds += step
    // Another scene or look comes in through the dark; a colour flows into the next one.
    if scene != style.scene || look != style.look {
      dip = max(dip - Float(step) * 4, 0)
      if dip == 0 {
        scene = style.scene
        look = style.look
      }
    } else {
      dip = min(dip + Float(step) * 2, 1)
    }
    tint += (style.colour - tint) * min(1, Float(step) * 5)

    var uniforms = moment(at: still ? 4 : seconds, melts: !style.second.isEmpty && !still)
    if (uniforms.color.w > 0.5) != turned {
      turned.toggle()
      onTurn?(turned)
    }
    encoder.setRenderPipelineState(pipeline)
    encoder.setFragmentTexture(glyphs, index: 0)
    encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Uniforms>.stride, index: 0)
    encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
    encoder.endEncoding()
    commands.present(drawable)
    commands.commit()
  }

  /// Where everything is at a moment, in short sides of the view. TodayScreen.tsx places its words with the same numbers.
  private func moment(at seconds: Double, melts: Bool) -> Uniforms {
    let width = drawableSize.width
    let height = drawableSize.height
    let side = min(width, height)
    let wide = width > height
    let ringRadius = height / side * (wide ? 0.30 : 0.173)
    let ringY = height / side * (wide ? 0.40 : 0.315)
    let arcRadius = width / side * 0.95
    let top = height / side * (wide ? 0.76 : 0.558)
    // It starts as a spark behind the date, grows into the ring and opens into the arc. From then on it
    // closes and opens again every 36 seconds, and the number changes while it does.
    let grow = 1 - pow(1 - min(seconds / 1.2, 1), 3)
    let beat = max(0, seconds - 3.8).truncatingRemainder(dividingBy: 36)
    let closed: Double =
      seconds < 1.2 ? 1
      : seconds < 3.8 ? 1 - ease((seconds - 1.2) / 2.6)
      : beat < 16 ? 0
      : beat < 20 ? ease((beat - 16) / 4)
      : beat < 32 ? 1
      : 1 - ease((beat - 32) / 4)
    let turn: Double =
      !melts || beat < 16.6 ? 0
      : beat < 19.4 ? ease((beat - 16.6) / 2.8)
      : beat < 32.6 ? 1
      : 1 - ease(min((beat - 32.6) / 2.8, 1))
    let radius = 1 / (1 / arcRadius + (1 / ringRadius - 1 / arcRadius) * closed)
    let y = seconds < 1.2 ? ringY : top + (ringY - ringRadius - top) * closed + radius
    let arrived = Float(ease(min(max((seconds - 0.3) / 1.6, 0), 1)))
    let light = Float(min(seconds / 0.8, 1))
    return Uniforms(
      shape: SIMD4(Float(y), Float(max(radius * grow, 0.01)), Float(closed), Float(top)),
      ring: SIMD4(Float(width / side / 2), Float(ringY), Float(ringRadius), arrived * dip),
      state: SIMD4(Float(self.seconds.truncatingRemainder(dividingBy: 3600)), scene, look, light * dip),
      color: SIMD4(tint, Float(turn)),
      size: SIMD2(Float(width), Float(height)))
  }

  private func ease(_ t: Double) -> Double {
    t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
  }

  private static let shader = """
#include <metal_stdlib>
using namespace metal;

struct TodayUniforms { float4 shape; float4 ring; float4 state; float4 color; float2 size; };

vertex float4 todayCorner(uint id [[vertex_id]]) {
  return float4(id == 1 ? 3.0 : -1.0, id == 2 ? 3.0 : -1.0, 0.0, 1.0);
}

static float hash(float3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
static float noise(float3 p) {
  float3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + float3(1.0, 0.0, 0.0)), f.x), mix(hash(i + float3(0.0, 1.0, 0.0)), hash(i + float3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + float3(0.0, 0.0, 1.0)), hash(i + float3(1.0, 0.0, 1.0)), f.x), mix(hash(i + float3(0.0, 1.0, 1.0)), hash(i + float3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// Light around an edge `d` away: wide outside, short inside. `s` scales it, `q` is a place along the edge.
static float3 halo(float d, float2 q, float s, float t, float3 tint) {
  float charge = noise(float3(q * 1.5, t * 0.32 + 9.0));
  float glow = d > 0.0 ? exp(-pow(d / (0.125 * s), 1.35)) : exp(-pow(-d / (0.060 * s), 1.7));
  return tint * (mix(0.42, 0.62, glow) * glow * (0.55 + 1.1 * charge * charge) + 0.09 * exp(-abs(d) / (0.26 * s)));
}
// Three electric threads that crawl along the edge, flicker and come and go.
static float3 threads(float d, float2 q, float s, float f, float t, float3 tint) {
  float3 sum = float3(0.0);
  if (abs(d) > 0.10 * s) return sum;
  for (int n = 0; n < 3; n++) {
    float i = float(n);
    float bend = (noise(float3(q * f * (4.5 + 2.5 * i), t * (0.55 + 0.3 * i) + i * 17.0)) - 0.5) * 0.085
               + (noise(float3(q * f * (17.0 + 8.0 * i), t * (2.2 + i) + i * 5.0)) - 0.5) * 0.020;
    float gap = abs(d - bend * s);
    float live = smoothstep(0.42, 0.80, noise(float3(q * f * 2.2 + i * 9.0, t * 0.7 + i * 3.0)));
    float flicker = 0.75 + 0.25 * noise(float3(i, 0.0, t * 14.0));
    sum += mix(tint, float3(1.0), smoothstep(0.006, 0.0, gap) * 0.85) * pow(0.0018 / (gap + 0.0018), 1.25) * live * flicker * 1.15;
  }
  return sum;
}
static float melt(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
// The light behind the date. 0 arc and ring, 1 strings, 2 aurora, 3 drops, 4 calm.
static float3 scenery(float scene, float2 p, float2 full, float4 shape, float4 ring, float t, float3 tint) {
  float horizon = shape.w;
  if (scene < 0.5) {
    float2 v = p - float2(full.x * 0.5, shape.x);
    float len = max(length(v), 0.0001);
    // A place on the circle, so everything that runs along it joins up when the arc closes into a ring.
    float2 q = v / len * shape.y + 40.0;
    float s = mix(1.0, 0.5, shape.z);
    float d = len - shape.y - (noise(float3(q * 1.7, t * 0.16)) - 0.5) * 0.13 * s;
    return halo(d, q, s, t, tint) + threads(d, q, s, 1.0, t, tint);
  }
  if (scene < 1.5) {
    float3 sum = float3(0.0);
    float x = p.x / full.x;
    float swell = sin(x * 3.14159);
    for (int n = 0; n < 5; n++) {
      float i = float(n);
      float y = horizon + 0.05 + swell * ((noise(float3(x * 2.6 + i * 0.35, t * 0.28 + i * 0.12, 3.0)) - 0.5) * (0.42 + 0.10 * sin(t * 0.3))
              + sin(x * (9.0 + i * 1.5) - t * (1.1 + i * 0.13) + i) * 0.030)
              + (noise(float3(x * 34.0 + i * 7.0, t * 3.0, i)) - 0.5) * 0.016;
      float gap = abs(p.y - y);
      float live = 0.35 + 0.95 * smoothstep(0.35, 0.80, noise(float3(x * 3.0 - t * 0.6, i * 5.0, t * 0.25)));
      sum += mix(tint, float3(1.0), smoothstep(0.005, 0.0, gap) * 0.7) * pow(0.0017 / (gap + 0.0017), 1.15) * live + tint * exp(-gap / 0.07) * 0.075 * live;
    }
    return sum;
  }
  if (scene < 2.5) {
    float3 sum = float3(0.0);
    for (int n = 0; n < 3; n++) {
      float i = float(n);
      float x = p.x + (noise(float3(p.x * 1.6 + i * 5.0, p.y * 0.5, t * 0.10 + i)) - 0.5) * 0.7;
      float foot = horizon + 0.26 + i * 0.13 + (noise(float3(x * 1.8, t * 0.12, i * 4.0)) - 0.5) * 0.42;
      float up = foot - p.y;
      float rays = 0.25 + noise(float3(x * 9.0, t * 0.35, i)) * 0.55 + noise(float3(x * 34.0, t * 0.8, i)) * 0.35;
      float body = smoothstep(-0.05, 0.03, up) * exp(-max(up, 0.0) / (0.26 + 0.12 * i));
      float3 hue = mix(tint, tint.brg * 0.8 + tint * 0.3, clamp(up * 1.5, 0.0, 0.8));
      sum += hue * body * rays * rays * 0.95;
    }
    return sum;
  }
  if (scene < 3.5) {
    float d = 9.0;
    for (int n = 0; n < 6; n++) {
      float i = float(n);
      float2 at = float2(full.x * 0.5 + full.x * 0.36 * sin(t * (0.13 + 0.021 * i) + i * 2.1), horizon + 0.22 + 0.24 * sin(t * (0.17 - 0.013 * i) + i * 1.7));
      d = melt(d, length(p - at) - (0.075 + 0.045 * sin(i * 2.4 + 1.0) + 0.012 * sin(t * 0.5 + i)), 0.17);
    }
    return halo(d, p * 1.4, 0.55, t, tint) + threads(d, p, 0.5, 1.0, t, tint);
  }
  float far = length((p - ring.xy) / float2(1.0, 1.15));
  return tint * exp(-far * far * 5.0) * (0.10 + 0.05 * sin(t * 0.7));
}
static float3 today(float2 px, float2 size, float4 shape, float4 ring, float4 state, float4 color, float2 glyphs, float beyond) {
  float t = state.x, scene = state.y, look = state.z, light = state.w, turn = color.w;
  float side = min(size.x, size.y);
  float2 p = px / side;
  float3 tint = color.rgb;
  float3 night = float3(0.043, 0.043, 0.047);
  float3 col = night + scenery(scene, p, size / side, shape, ring, t, tint) * light;

  // The date: two distance fields melted into each other, so one number flows into the other.
  float stir = turn * (1.0 - turn) * 4.0;
  float d = mix(glyphs.x, glyphs.y, turn) * ring.z + beyond;
  if (d < 0.30) {
    float2 q = p * 2.2 + 20.0;
    d += (noise(float3(p * 9.0, t * 0.8)) - 0.5) * (0.055 * stir + 0.16 * (1.0 - ring.w)) - 0.006 * stir + 0.11 * (1.0 - ring.w);
    float ink = clamp(0.5 - d * side * 0.8, 0.0, 1.0);
    float rim = exp(-max(-d, 0.0) / 0.012);
    float3 fill;
    if (look < 0.5) {
      // Clear: white, with a slow sheen passing over it.
      float sheen = exp(-pow((p.x + p.y * 0.6 - ring.x - ring.y * 0.6 - (fract(t * 0.09) * 2.6 - 1.3) * 0.6) / 0.07, 2.0));
      fill = mix(float3(0.95, 0.95, 0.94), mix(tint, float3(1.0), 0.35), sheen * 0.75);
      col += tint * exp(-max(d, 0.0) / 0.035) * (0.05 + 0.5 * stir) * ring.w;
    } else if (look < 1.5) {
      // Electric: a dark body, alive along its edge.
      fill = night * 1.3 + tint * (0.05 + 0.30 * rim);
      col += tint * exp(-max(d, 0.0) / 0.030) * 0.42 * ring.w;
    } else {
      // Molten: hot metal that flows, brightest where it wells up.
      float flow = noise(float3(p * 6.0 + float2(noise(float3(p * 4.0, t * 0.25)) * 2.2, -t * 0.12), t * 0.22));
      fill = mix(tint * 0.92, float3(1.0, 0.97, 0.94), smoothstep(0.22, 0.66, flow + rim * 0.10));
      col += tint * exp(-max(d, 0.0) / 0.045) * (0.40 + 0.35 * stir) * ring.w;
    }
    col = mix(col, fill, ink * smoothstep(0.0, 0.35, ring.w));
    if (look > 0.5) {
      float e = look < 1.5 ? d : d - 0.004;
      col += (tint * exp(-abs(e) / 0.0035) * (look < 1.5 ? 0.75 : 0.0) + threads(e, q, look < 1.5 ? 0.17 : 0.24, 1.5, t, tint) * (look < 1.5 ? 1.0 : 0.55 + stir)) * ring.w;
    }
  }
  return col + (hash(float3(px, fract(t) * 91.0)) - 0.5) / 160.0;
}
fragment float4 todayLight(float4 at [[position]], constant TodayUniforms &u [[buffer(0)]], texture2d<float> glyph [[texture(0)]]) {
  constexpr sampler smooth(filter::linear, address::clamp_to_edge);
  float2 place = (at.xy / min(u.size.x, u.size.y) - u.ring.xy) / u.ring.z;
  float2 inside = clamp(place, -1.0, 1.0);
  return float4(today(at.xy, u.size, u.shape, u.ring, u.state, u.color, glyph.sample(smooth, inside * 0.5 + 0.5).rg, length(place - inside) * u.ring.z), 1.0);
}
"""
}
