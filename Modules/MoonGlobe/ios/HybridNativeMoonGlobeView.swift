internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeMoonGlobeView: HybridNativeMoonGlobeViewSpec {
  typealias AllowedChildrenType = Never

  let view = MoonGlobeSceneView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
    view.onSpinStart = { [weak self] in
      self?.onSpinStart?.callAndForget(())
    }
    view.onTap = { [weak self] in
      self?.onTap?.callAndForget(())
    }
  }

  var tithi: Double = 14 {
    didSet {
      let value = tithi
      // Props can arrive off the main thread; SceneKit state and the display link live on main.
      if Thread.isMainThread { view.setTithi(value) } else { DispatchQueue.main.async { [view] in view.setTithi(value) } }
    }
  }

  var ambient: Bool = false {
    didSet {
      let on = ambient
      if Thread.isMainThread { view.ambient = on } else { DispatchQueue.main.async { [view] in view.ambient = on } }
    }
  }

  var onSpinStart: (any Callback<(), Void>)?
  var onTap: (any Callback<(), Void>)?
}
