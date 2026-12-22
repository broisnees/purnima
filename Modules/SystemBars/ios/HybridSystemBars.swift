internal import NitroModules
internal import UIKit

/// iOS reads the status bar style from the view controller; the app's root controller follows the
/// system appearance, so this is a no-op here for now.
final class HybridSystemBars: HybridSystemBarsSpec {
  func setIconStyle(style: String) throws {}
  /// iOS has no Back button; sheets close by drag or a tap outside.
  func setBackHandler(handler: (any Callback<(), Void>)?) throws {}
  func fontScale(size: Double) throws -> Double { 1 }

  /// The bars follow the topmost full-screen window, so a clear one that takes no touches hides them.
  func setImmersive(on: Bool, awake: Bool) throws {
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = on && awake
      Self.cover?.isHidden = true
      Self.cover = nil
      guard on, let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }) else { return }
      let window = UIWindow(windowScene: scene)
      window.windowLevel = .normal + 1
      window.isUserInteractionEnabled = false
      window.backgroundColor = .clear
      window.rootViewController = BarelessController()
      window.isHidden = false
      Self.cover = window
    }
  }

  @MainActor private static var cover: UIWindow?
}

private final class BarelessController: UIViewController {
  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }
}
