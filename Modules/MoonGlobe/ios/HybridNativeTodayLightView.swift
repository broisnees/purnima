internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeTodayLightView: HybridNativeTodayLightViewSpec {
  typealias AllowedChildrenType = Never

  let view = TodayLightView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
    view.onTurn = { [weak self] second in self?.onTurn?.callAndForget(second) }
  }

  var scene: Double = 0 { didSet { push() } }
  var look: Double = 0 { didSet { push() } }
  var tint: Double = 0 { didSet { push() } }
  var font: String = "" { didSet { push() } }
  var first: String = "" { didSet { push() } }
  var second: String = "" { didSet { push() } }
  var onTurn: (any Callback<(Bool), Void>)?

  private func push() {
    let style = TodayStyle(scene: Float(scene), look: Float(look), tint: Int(tint), font: font, first: first, second: second)
    // Props can arrive off the main thread, one at a time; the last of them carries the whole style.
    DispatchQueue.main.async { [view] in view.style = style }
  }
}
