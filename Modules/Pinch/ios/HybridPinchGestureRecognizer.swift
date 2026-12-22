internal import NitroModules
public import NitroUIRenderer
internal import UIKit

final class HybridPinchGestureRecognizer: HybridPinchGestureRecognizerSpec, HybridGestureRecognizer {
  let gestureRecognizer = UIPinchGestureRecognizer()
  weak var owner: (any HybridViewSpec)?
  var onPinch: (any Callback<(any HybridPinchGestureRecognizerSpec, any HybridViewSpec), Void>)?
  private let together = PanTogether()

  override init() throws {
    try super.init()
    gestureRecognizer.delegate = together
    gestureRecognizer.addTarget(self, action: #selector(pinched))
  }

  func dispose() {
    onPinch = nil
    gestureRecognizer.removeTarget(self, action: nil)
    gestureRecognizer.view?.removeGestureRecognizer(gestureRecognizer)
    owner = nil
  }

  var numberOfTouches: Double { Double(gestureRecognizer.numberOfTouches) }
  var isEnabled: Bool {
    get { gestureRecognizer.isEnabled }
    set { gestureRecognizer.isEnabled = newValue }
  }
  var state: GestureRecognizerState {
    switch gestureRecognizer.state {
    case .began: return .began
    case .changed: return .changed
    case .ended: return .ended
    case .cancelled: return .cancelled
    case .failed: return .failed
    default: return .possible
    }
  }

  var scale: Double { Double(gestureRecognizer.scale) }
  var velocity: Double { gestureRecognizer.velocity.isFinite ? Double(gestureRecognizer.velocity) : 0 }
  var focusX: Double { Double(gestureRecognizer.location(in: gestureRecognizer.view).x) }
  var focusY: Double { Double(gestureRecognizer.location(in: gestureRecognizer.view).y) }

  var downX: Double { Double(together.down.x) }
  var downY: Double { Double(together.down.y) }

  private var scroll: UIScrollView? {
    var view = gestureRecognizer.view?.superview
    while let next = view, !(next is UIScrollView) { view = next.superview }
    return view as? UIScrollView
  }

  func scrollBy(y: Double) throws -> Double {
    guard let scroll else { return 0 }
    scroll.layoutIfNeeded()
    let top = -scroll.adjustedContentInset.top
    let end = max(top, scroll.contentSize.height + scroll.adjustedContentInset.bottom - scroll.bounds.height)
    let from = scroll.contentOffset.y
    scroll.contentOffset.y = min(max(from + CGFloat(y), top), end)
    return Double(scroll.contentOffset.y - from)
  }

  @objc private func pinched(_ recognizer: UIPinchGestureRecognizer) throws {
    guard let owner else { return }
    // Turning the scroll view's own recognizer off also ends a scroll the first finger began.
    switch recognizer.state {
    case .began: scroll?.panGestureRecognizer.isEnabled = false
    case .ended, .cancelled, .failed: scroll?.panGestureRecognizer.isEnabled = true
    default: break
    }
    try onPinch?.callSync((self, owner))
  }
}

/// Lets a pinch start when the first finger is already scrolling. Taps and long presses still give way to it.
private final class PanTogether: NSObject, UIGestureRecognizerDelegate {
  /// Where the last touch came down, in the view.
  private(set) var down = CGPoint.zero

  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    if recognizer.numberOfTouches == 0 { down = touch.location(in: recognizer.view) }
    return true
  }

  func gestureRecognizer(_: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    other is UIPanGestureRecognizer
  }
}
