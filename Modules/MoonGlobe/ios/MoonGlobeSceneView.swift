internal import MetalKit
internal import QuartzCore
internal import SceneKit
internal import UIKit

/// A SceneKit moon I can spin with a finger.
///
/// SceneKit renders only when the scene changes. While the globe moves, a display link steps the physics and
/// `isPlaying` keeps frames coming; once still, both stop and the view costs nothing.
///
/// `ambient` is the screensaver: the globe also sways by itself at 30 frames a second while it is on screen.
final class MoonGlobeSceneView: SCNView, UIGestureRecognizerDelegate {
  var onSpinStart: (() -> Void)?
  var onTap: (() -> Void)?

  var ambient = false {
    didSet { if ambient && window != nil { startFrames() } }
  }
  private var swaySeconds = 0.0
  private var untouchedSeconds = 0.0

  private let globe = SCNNode()
  private let material = SCNMaterial()

  // Rotation in radians. Yaw turns the moon on its axis, pitch tilts that axis toward me.
  private var yaw = 0.0
  private var pitch = 0.0
  private var yawVelocity = 0.0
  private var pitchVelocity = 0.0
  private var dragging = false

  // Sun elongation in degrees, animated toward its target.
  private var elongation = MoonGlobeSceneView.elongation(for: 14)
  private var lightFrom = 0.0
  private var lightTo = 0.0
  private var lightStart: CFTimeInterval = 0
  private var lightAnimating = false

  private var resetting = false
  private var resetStart: CFTimeInterval = 0
  private var resetFromYaw = 0.0
  private var resetFromPitch = 0.0
  private var resetToYaw = 0.0

  private var displayLink: CADisplayLink?
  private var lastTimestamp: CFTimeInterval = 0
  private var idleFrames = 0

  private static let lightDuration = 0.35
  private static let resetDuration = 0.6
  private static let friction = 2.0
  private static let minVelocity = 0.02
  private static let maxPitch = 60.0 * Double.pi / 180

  // About twice the real libration (8 and 7 degrees), enough to see the globe is round.
  private static let swayYaw = 16.0 * Double.pi / 180
  private static let swayPitch = 6.0 * Double.pi / 180
  /// Seconds without a touch before the screensaver's moon turns its near side back.
  private static let homeAfter = 5.0

  static func elongation(for tithi: Double) -> Double { (tithi + 1) * 12 }

  init() {
    super.init(frame: .zero, options: [
      SCNView.Option.preferredRenderingAPI.rawValue: NSNumber(value: SCNRenderingAPI.metal.rawValue)
    ])
    setUpScene()
    setUpGestures()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  // MARK: Scene

  private func setUpScene() {
    backgroundColor = .clear
    isOpaque = false
    antialiasingMode = .multisampling4X
    rendersContinuously = false
    isPlaying = false

    let scene = SCNScene()
    scene.background.contents = UIColor.clear

    material.lightingModel = .constant
    if let path = Bundle.main.path(forResource: "moon-lroc", ofType: "jpg") {
      material.diffuse.contents = UIImage(contentsOfFile: path)
    } else {
      material.diffuse.contents = UIColor.gray
    }
    material.diffuse.mipFilter = .linear
    material.diffuse.minificationFilter = .linear
    material.diffuse.magnificationFilter = .linear
    material.diffuse.maxAnisotropy = 4
    material.diffuse.wrapS = .repeat
    material.diffuse.wrapT = .clamp
    // SceneKit samples the sRGB map into linear light and writes to an sRGB drawable, so the maths here is linear.
    material.shaderModifiers = [.fragment: MoonGlobeSceneView.fragmentModifier]
    material.setValue(NSNumber(value: 0), forKey: "moonDetail")
    applyLight()

    let geometry = MoonGlobeSceneView.makeSphere(segments: 128, rings: 96)
    geometry.materials = [material]
    globe.geometry = geometry
    scene.rootNode.addChildNode(globe)

    let camera = SCNCamera()
    camera.usesOrthographicProjection = true
    // A hair over 1 keeps the antialiased limb inside the view.
    camera.orthographicScale = 1 / 0.99
    camera.zNear = 0.1
    camera.zFar = 10
    let cameraNode = SCNNode()
    cameraNode.camera = camera
    cameraNode.position = SCNVector3(0, 0, 3)
    scene.rootNode.addChildNode(cameraNode)
    pointOfView = cameraNode

    self.scene = scene
    loadDetail()
  }

  /// The LROC mosaic's brightness and the LOLA altimeter's slopes, the same 4K maps Android draws. They
  /// load off the main thread; until then, or if any of them fails, the globe keeps the small map.
  private func loadDetail() {
    if let maps = MoonGlobeSceneView.sharedMaps { return show(maps) }
    guard let device else { return }
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let loader = MTKTextureLoader(device: device)
      func texture(_ name: String, sRGB: Bool) -> (any MTLTexture)? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "jpg") else { return nil }
        // Slopes are numbers, not colours, so they must not go through the sRGB curve.
        return try? loader.newTexture(URL: url, options: [
          .SRGB: NSNumber(value: sRGB),
          .generateMipmaps: NSNumber(value: true),
          .textureStorageMode: NSNumber(value: MTLStorageMode.private.rawValue),
        ])
      }
      guard let hd = texture("moon-hd", sRGB: true), let east = texture("moon-slope-x", sRGB: false),
        let north = texture("moon-slope-y", sRGB: false)
      else { return }
      DispatchQueue.main.async {
        guard let self else { return }
        let maps = DetailMaps(hd: hd, east: east, north: north)
        MoonGlobeSceneView.sharedMaps = maps
        self.show(maps)
      }
    }
  }

  /// One set of maps for every globe on screen; it goes away with the last of them.
  private final class DetailMaps {
    let hd: any MTLTexture
    let east: any MTLTexture
    let north: any MTLTexture

    init(hd: any MTLTexture, east: any MTLTexture, north: any MTLTexture) {
      self.hd = hd
      self.east = east
      self.north = north
    }
  }

  private static weak var sharedMaps: DetailMaps?
  private var maps: DetailMaps?

  private func show(_ maps: DetailMaps) {
    self.maps = maps
    material.diffuse.contents = maps.hd
    for (key, map) in [("moonSlopeX", maps.east), ("moonSlopeY", maps.north)] {
      let property = SCNMaterialProperty(contents: map)
      property.mipFilter = .linear
      property.wrapS = .repeat
      property.wrapT = .clamp
      property.maxAnisotropy = 4
      material.setValue(property, forKey: key)
    }
    material.setValue(NSNumber(value: 1), forKey: "moonDetail")
    setNeedsDisplay()
  }

  private static let fragmentModifier = """
    #pragma arguments
    float3 moonLight;
    float3 moonAxis;
    float moonEarthshine;
    float moonDetail;
    texture2d<float> moonSlopeX;
    texture2d<float> moonSlopeY;
    #pragma body
    constexpr sampler slopeSampler(filter::linear, mip_filter::linear, s_address::repeat, t_address::clamp_to_edge, max_anisotropy(4));
    float3 sphere = normalize(_surface.normal);
    float3 n = sphere;
    float3 map = _surface.diffuse.rgb;
    float luminance = dot(map, float3(0.2126, 0.7152, 0.0722));
    float3 albedo = mix(float3(luminance), map, 0.15);
    if (moonDetail > 0.5) {
      // The same relief as Android: slopes stored as 0.5 + slope * 0.8, drawn 1.5 times their true height.
      float2 uv = _surface.diffuseTexcoord;
      float2 slope = float2(moonSlopeX.sample(slopeSampler, uv).r, moonSlopeY.sample(slopeSampler, uv).r) - 0.5;
      slope *= 1.5 / 0.8;
      float3 east = cross(moonAxis, sphere);
      east /= max(length(east), 0.02);
      n = normalize(sphere - slope.x * east - slope.y * cross(sphere, east));
    }
    float mu0 = dot(n, moonLight);
    float mu = max(n.z, 0.05);
    float lit = mu0 > 0.0 ? 0.75 * 2.0 * mu0 / (mu0 + mu) + 0.25 * mu0 : 0.0;
    float sun = dot(sphere, moonLight);
    lit *= smoothstep(-0.05, 0.04, sun);
    float night = 1.0 - smoothstep(0.0, 0.1, sun);
    float3 earth = float3(0.86, 0.92, 1.0) * moonEarthshine * night * (1.0 + 0.6 * pow(1.0 - max(sphere.z, 0.0), 3.0));
    _output.color = float4(albedo * (1.9 * lit) + albedo * earth, 1.0);
    """

  /// A UV sphere matching the Android mesh: longitude 0 at the map's centre faces +z, east is +x, v = 0 is north.
  private static func makeSphere(segments: Int, rings: Int) -> SCNGeometry {
    var positions: [SCNVector3] = []
    var uvs: [CGPoint] = []
    positions.reserveCapacity((segments + 1) * (rings + 1))
    uvs.reserveCapacity((segments + 1) * (rings + 1))
    for ring in 0...rings {
      let v = Double(ring) / Double(rings)
      let lat = (0.5 - v) * Double.pi
      for segment in 0...segments {
        let u = Double(segment) / Double(segments)
        let lon = (u - 0.5) * 2 * Double.pi
        positions.append(SCNVector3(Float(cos(lat) * sin(lon)), Float(sin(lat)), Float(cos(lat) * cos(lon))))
        uvs.append(CGPoint(x: u, y: v))
      }
    }
    var indices: [UInt16] = []
    indices.reserveCapacity(segments * rings * 6)
    let stride = segments + 1
    for ring in 0..<rings {
      for segment in 0..<segments {
        let a = UInt16(ring * stride + segment)
        let b = UInt16(ring * stride + segment + 1)
        let c = UInt16((ring + 1) * stride + segment)
        let d = UInt16((ring + 1) * stride + segment + 1)
        indices += [a, c, b, b, c, d]
      }
    }
    return SCNGeometry(
      sources: [
        SCNGeometrySource(vertices: positions),
        SCNGeometrySource(normals: positions),
        SCNGeometrySource(textureCoordinates: uvs),
      ],
      elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
    )
  }

  private func applyLight() {
    let e = elongation * Double.pi / 180
    // The sun is fixed to the moon, not the screen: turning the globe turns its lit side with it.
    // The sway is left out, as libration leaves the phase alone.
    let l = MoonGlobeSceneView.turn(yaw, pitch).act(SIMD3<Float>(Float(sin(e)), 0, Float(-cos(e))))
    material.setValue(NSValue(scnVector3: SCNVector3(l.x, l.y, l.z)), forKey: "moonLight")
    let axis = globe.simdOrientation.act(SIMD3<Float>(0, 1, 0))
    material.setValue(NSValue(scnVector3: SCNVector3(axis.x, axis.y, axis.z)), forKey: "moonAxis")
    // Earthshine follows Earth's phase seen from the moon: brightest at new moon, gone at full.
    material.setValue(NSNumber(value: 0.16 * (1 + cos(e)) / 2), forKey: "moonEarthshine")
  }

  private func applyRotation() {
    // Rx(pitch) * Ry(yaw): positive yaw moves the near side right, positive pitch moves it down.
    let swayYaw = ambient ? MoonGlobeSceneView.swayYaw * sin(swaySeconds * 2 * Double.pi / 70) : 0
    let swayPitch = ambient ? MoonGlobeSceneView.swayPitch * sin(swaySeconds * 2 * Double.pi / 97) : 0
    globe.simdOrientation = MoonGlobeSceneView.turn(yaw + swayYaw, pitch + swayPitch)
    applyLight()
  }

  private static func turn(_ yaw: Double, _ pitch: Double) -> simd_quatf {
    simd_quatf(angle: Float(pitch), axis: SIMD3<Float>(1, 0, 0)) * simd_quatf(angle: Float(yaw), axis: SIMD3<Float>(0, 1, 0))
  }

  func setTithi(_ tithi: Double) {
    setElongation(MoonGlobeSceneView.elongation(for: tithi))
  }

  /// The sun's angle in degrees: 0 new, 180 full.
  func setElongation(_ target: Double) {
    // Turn the light the short way round, so 29 to 0 is a small step and not a full lap.
    var delta = (target - elongation).truncatingRemainder(dividingBy: 360)
    if delta > 180 { delta -= 360 }
    if delta < -180 { delta += 360 }
    if abs(delta) < 1e-6 { return }
    if window == nil {
      elongation += delta
      applyLight()
      return
    }
    lightFrom = elongation
    lightTo = elongation + delta
    lightStart = CACurrentMediaTime()
    lightAnimating = true
    startFrames()
  }

  // MARK: Gestures

  private func setUpGestures() {
    let pan = UIPanGestureRecognizer(target: self, action: #selector(handlePan(_:)))
    pan.maximumNumberOfTouches = 1
    pan.delegate = self
    addGestureRecognizer(pan)
    let doubleTap = UITapGestureRecognizer(target: self, action: #selector(handleDoubleTap(_:)))
    doubleTap.numberOfTapsRequired = 2
    addGestureRecognizer(doubleTap)
    let tap = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))
    tap.require(toFail: doubleTap)
    addGestureRecognizer(tap)
  }

  @objc private func handleTap(_ tap: UITapGestureRecognizer) {
    onTap?()
  }

  // A pan that starts on the globe wins over a sheet's dismiss pan or a parent scroll view.
  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldBeRequiredToFailBy otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    otherGestureRecognizer is UIPanGestureRecognizer && otherGestureRecognizer.view !== self
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    // A touch catches a spinning globe, like a finger on a flung scroll view.
    yawVelocity = 0
    pitchVelocity = 0
    resetting = false
    super.touchesBegan(touches, with: event)
  }

  @objc private func handlePan(_ pan: UIPanGestureRecognizer) {
    let radius = max(Double(min(bounds.width, bounds.height)) / 2, 1)
    switch pan.state {
    case .began:
      dragging = true
      yawVelocity = 0
      pitchVelocity = 0
      resetting = false
      onSpinStart?()
      fallthrough
    case .changed:
      let t = pan.translation(in: self)
      pan.setTranslation(.zero, in: self)
      yaw += Double(t.x) / radius
      pitch = clampPitch(pitch + Double(t.y) / radius)
      applyRotation()
      startFrames()
    case .ended:
      dragging = false
      let v = pan.velocity(in: self)
      yawVelocity = Double(v.x) / radius
      pitchVelocity = Double(v.y) / radius
      startFrames()
    default:
      dragging = false
      startFrames()
    }
  }

  @objc private func handleDoubleTap(_ tap: UITapGestureRecognizer) {
    startReset()
  }

  private func startReset() {
    yawVelocity = 0
    pitchVelocity = 0
    resetFromYaw = yaw
    resetFromPitch = pitch
    // The nearest whole turn shows the near side again without unwinding every lap I spun.
    resetToYaw = (yaw / (2 * Double.pi)).rounded() * 2 * Double.pi
    resetStart = CACurrentMediaTime()
    resetting = true
    startFrames()
  }

  private func clampPitch(_ value: Double) -> Double {
    min(max(value, -MoonGlobeSceneView.maxPitch), MoonGlobeSceneView.maxPitch)
  }

  // MARK: Frames

  private func startFrames() {
    idleFrames = 0
    isPlaying = true
    guard displayLink == nil else { return }
    let link = CADisplayLink(target: WeakTarget(self), selector: #selector(WeakTarget.tick(_:)))
    link.preferredFrameRateRange =
      ambient ? CAFrameRateRange(minimum: 30, maximum: 60, preferred: 30) : CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    lastTimestamp = 0
    displayLink = link
  }

  private func stopFrames() {
    displayLink?.invalidate()
    displayLink = nil
    isPlaying = false
  }

  override func willMove(toWindow newWindow: UIWindow?) {
    super.willMove(toWindow: newWindow)
    if newWindow == nil { stopFrames() } else if ambient { startFrames() }
  }

  fileprivate func step(_ link: CADisplayLink) {
    let dt = lastTimestamp == 0 ? 1.0 / 60 : min(link.timestamp - lastTimestamp, 0.05)
    lastTimestamp = link.timestamp
    let now = CACurrentMediaTime()
    var moving = dragging

    if lightAnimating {
      let t = min(max((now - lightStart) / MoonGlobeSceneView.lightDuration, 0), 1)
      let k = t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
      elongation = lightFrom + (lightTo - lightFrom) * k
      if t >= 1 {
        lightAnimating = false
        elongation = (lightTo.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360)
      } else {
        moving = true
      }
      applyLight()
    }

    if resetting {
      let t = min(max((now - resetStart) / MoonGlobeSceneView.resetDuration, 0), 1)
      let k = 1 - pow(1 - t, 3)
      yaw = resetFromYaw + (resetToYaw - resetFromYaw) * k
      pitch = resetFromPitch * (1 - k)
      if t >= 1 {
        resetting = false
        yaw = 0
        pitch = 0
      } else {
        moving = true
      }
      applyRotation()
    } else if !dragging && (yawVelocity != 0 || pitchVelocity != 0) {
      yaw += yawVelocity * dt
      let next = pitch + pitchVelocity * dt
      pitch = clampPitch(next)
      if pitch != next { pitchVelocity = 0 }
      // Exponential friction, the same curve as a flung scroll view (0.998 per millisecond).
      let decay = exp(-MoonGlobeSceneView.friction * dt)
      yawVelocity *= decay
      pitchVelocity *= decay
      if abs(yawVelocity) < MoonGlobeSceneView.minVelocity { yawVelocity = 0 }
      if abs(pitchVelocity) < MoonGlobeSceneView.minVelocity { pitchVelocity = 0 }
      moving = moving || yawVelocity != 0 || pitchVelocity != 0
      applyRotation()
    }

    if ambient {
      swaySeconds += dt
      untouchedSeconds = moving ? 0 : untouchedSeconds + dt
      if untouchedSeconds > MoonGlobeSceneView.homeAfter && !resetting && (yaw != 0 || pitch != 0) { startReset() }
      applyRotation()
      return
    }

    // Keep one more frame after the motion ends so SceneKit draws the final state, then go idle.
    if moving {
      idleFrames = 0
    } else {
      idleFrames += 1
      if idleFrames > 1 { stopFrames() }
    }
  }
}

/// Breaks the retain cycle between CADisplayLink and the view.
private final class WeakTarget: NSObject {
  weak var owner: MoonGlobeSceneView?
  init(_ owner: MoonGlobeSceneView) { self.owner = owner }

  @objc func tick(_ link: CADisplayLink) {
    guard let owner else {
      link.invalidate()
      return
    }
    owner.step(link)
  }
}
