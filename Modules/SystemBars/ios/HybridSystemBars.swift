internal import NitroModules

/// iOS reads the status bar style from the view controller; the app's root controller follows the
/// system appearance, so this is a no-op here for now.
final class HybridSystemBars: HybridSystemBarsSpec {
  func setIconStyle(style: String) throws {}
  /// iOS has no Back button; sheets close by drag or a tap outside.
  func setBackHandler(handler: (any Callback<(), Void>)?) throws {}
}
