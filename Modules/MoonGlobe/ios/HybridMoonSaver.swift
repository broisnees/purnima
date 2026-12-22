internal import NitroModules
internal import UIKit

/// Shows the moon full screen. iOS lets no app be the system's screen saver, so this is the whole feature there.
final class HybridMoonSaver: HybridMoonSaverSpec {
  func configure(orientation: String, clock: Bool, nepali: Bool) throws {
    let defaults = UserDefaults.standard
    defaults.set(orientation, forKey: "moonSaver.orientation")
    defaults.set(clock, forKey: "moonSaver.clock")
    defaults.set(nepali, forKey: "moonSaver.nepali")
  }

  func start(date: String, tithi: String, elongation: Double) throws {
    DispatchQueue.main.async {
      let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
      guard var top = scene?.keyWindow?.rootViewController else { return }
      while let next = top.presentedViewController { top = next }
      if top is MoonSaverController { return }
      let saver = MoonSaverController(date: date, tithi: tithi, elongation: elongation)
      saver.modalPresentationStyle = .fullScreen
      saver.modalTransitionStyle = .crossDissolve
      top.present(saver, animated: true)
    }
  }

  func openSystemSettings() throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    promise.resolve(result: false)
    return promise
  }
}

/// The moon in front of the real sky, with the time and today's lines under it in portrait and beside it in landscape.
final class MoonSaverController: UIViewController {
  private let globe = MoonGlobeSceneView()
  private let stack = UIStackView()
  private let words = UIStackView()
  private let time = UILabel()
  private let sky = SkyView()
  private let glow = WashView()
  private let shade = WashView()
  private let lines: [String]
  private let clock = UserDefaults.standard.object(forKey: "moonSaver.clock") as? Bool ?? true
  private let nepali = UserDefaults.standard.bool(forKey: "moonSaver.nepali")
  private let orientation = UserDefaults.standard.string(forKey: "moonSaver.orientation") ?? "auto"
  private let angle: Double
  private var side: NSLayoutConstraint?
  private var timer: Timer?

  init(date: String, tithi: String, elongation: Double) {
    lines = [date, tithi]
    angle = elongation * .pi / 180
    super.init(nibName: nil, bundle: nil)
    globe.setElongation(elongation)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }
  override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
    switch orientation {
    case "portrait": return .portrait
    case "landscape": return .landscape
    default: return .allButUpsideDown
    }
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    view.addSubview(sky)
    // Moonlight scattered around the lit side, and a shade that keeps stars from reading as a decimal point.
    let lit = (1 - cos(angle)) / 2
    glow.paint(UIColor(red: 0.77, green: 0.82, blue: 0.94, alpha: 1), alphas: [0.34, 0.30, 0.11, 0.03, 0].map { $0 * lit }, stops: [0, 0.46, 0.6, 0.78, 1])
    shade.paint(.black, alphas: [0.69, 0.56, 0], stops: [0, 0.55, 1])
    if clock { view.addSubview(shade) }
    view.addSubview(glow)

    words.axis = .vertical
    words.spacing = 6
    time.font = .monospacedDigitSystemFont(ofSize: 78, weight: .light)
    time.textColor = UIColor(white: 0.96, alpha: 0.96)
    words.addArrangedSubview(time)
    for (index, line) in lines.enumerated() {
      let label = UILabel()
      label.text = line
      label.numberOfLines = 2
      label.font = .systemFont(ofSize: index == 0 ? 20 : 17, weight: .regular)
      label.textColor = UIColor(white: 0.96, alpha: index == 0 ? 0.92 : 0.7)
      words.addArrangedSubview(label)
    }

    stack.alignment = .center
    stack.addArrangedSubview(globe)
    if clock { stack.addArrangedSubview(words) }
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    let width = globe.widthAnchor.constraint(equalToConstant: 300)
    side = width
    NSLayoutConstraint.activate([
      width,
      globe.heightAnchor.constraint(equalTo: globe.widthAnchor),
      stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
    ])
    globe.ambient = true
    globe.onTap = { [weak self] in self?.dismiss(animated: true) }
    view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(leave)))
  }

  @objc private func leave() {
    dismiss(animated: true)
  }

  override func viewWillLayoutSubviews() {
    super.viewWillLayoutSubviews()
    let size = view.bounds.size
    let wide = size.width > size.height
    stack.axis = wide ? .horizontal : .vertical
    stack.spacing = wide ? 64 : 56
    words.alignment = wide ? .leading : .center
    for case let label as UILabel in words.arrangedSubviews { label.textAlignment = wide ? .natural : .center }
    side?.constant =
      !clock ? min(size.width, size.height) * 0.6
      : wide ? min(size.height * 0.52, size.width * 0.3) : min(size.width * 0.5, size.height * 0.3)
    sky.place(in: view.bounds)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    stack.layoutIfNeeded()
    // The stack may sit a few points off centre by now; centre and bounds ignore that shift.
    func place(_ wash: UIView, on target: UIView, width: CGFloat, height: CGFloat, dx: CGFloat) {
      let middle = target.superview?.convert(target.center, to: stack) ?? .zero
      wash.bounds = CGRect(x: 0, y: 0, width: width, height: height)
      wash.center = CGPoint(
        x: stack.center.x - stack.bounds.width / 2 + middle.x + dx, y: stack.center.y - stack.bounds.height / 2 + middle.y)
    }
    let moon = globe.bounds.width
    place(glow, on: globe, width: moon * 2.1, height: moon * 2.1, dx: moon * 0.22 * sin(angle))
    if clock { place(shade, on: words, width: words.bounds.width + 140, height: words.bounds.height * 1.9, dx: 0) }
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    UIApplication.shared.isIdleTimerDisabled = true
    sky.drift()
    tick()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    UIApplication.shared.isIdleTimerDisabled = false
    timer?.invalidate()
  }

  /// Writes the time, then waits for the next minute. The scene also shifts a little so nothing burns in.
  private func tick() {
    let format = DateFormatter()
    format.locale = nepali ? Locale(identifier: "ne_NP") : .current
    format.setLocalizedDateFormatFromTemplate("jmm")
    format.amSymbol = ""
    format.pmSymbol = ""
    time.text = format.string(from: Date()).trimmingCharacters(in: .whitespaces)
    UIView.animate(withDuration: 6, delay: 0, options: [.allowUserInteraction]) { [stack, glow, shade] in
      let shift = CGAffineTransform(translationX: .random(in: -10...10), y: .random(in: -10...10))
      for view in [stack, glow, shade] { view.transform = shift }
    }
    let wait = 60 - Date().timeIntervalSince1970.truncatingRemainder(dividingBy: 60) + 0.05
    timer = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in self?.tick() }
  }
}

/// NASA's map of the real stars and Milky Way (scripts/assets/moon-lroc.txt). It drifts about a point a
/// second in the render server, so the app itself does no work for it and nothing burns in.
private final class SkyView: UIImageView {
  private static let reach: CGFloat = 14

  init() {
    super.init(frame: .zero)
    contentMode = .scaleAspectFill
    clipsToBounds = true
    alpha = 0
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      guard let path = Bundle.main.path(forResource: "moon-sky", ofType: "jpg") else { return }
      let picture = UIImage(contentsOfFile: path)?.preparingForDisplay()
      DispatchQueue.main.async {
        self?.image = picture
        UIView.animate(withDuration: 0.9) { self?.alpha = 1 }
      }
    }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  /// Just past every edge, so the drift never uncovers one.
  func place(in bounds: CGRect) {
    frame = bounds.insetBy(dx: -SkyView.reach, dy: -SkyView.reach)
  }

  func drift() {
    for (path, seconds) in [("transform.translation.x", 95.0), ("transform.translation.y", 130.0)] {
      let move = CABasicAnimation(keyPath: path)
      move.fromValue = -SkyView.reach
      move.toValue = SkyView.reach
      move.duration = seconds
      move.autoreverses = true
      move.repeatCount = .infinity
      // Starts mid-way, where the still picture already sits, and survives a trip to the background.
      move.timeOffset = seconds / 2
      move.isRemovedOnCompletion = false
      move.preferredFrameRateRange = CAFrameRateRange(minimum: 10, maximum: 30, preferred: 30)
      layer.add(move, forKey: path)
    }
  }
}

/// A soft round gradient, stretched to its bounds.
private final class WashView: UIView {
  override class var layerClass: AnyClass { CAGradientLayer.self }

  func paint(_ color: UIColor, alphas: [Double], stops: [Double]) {
    isUserInteractionEnabled = false
    guard let gradient = layer as? CAGradientLayer else { return }
    gradient.type = .radial
    gradient.startPoint = CGPoint(x: 0.5, y: 0.5)
    gradient.endPoint = CGPoint(x: 1, y: 1)
    gradient.colors = alphas.map { color.withAlphaComponent($0).cgColor }
    gradient.locations = stops.map { NSNumber(value: $0) }
  }
}
