import Foundation
internal import NitroModules

final class HybridDeepLinks: HybridDeepLinksSpec {
  /// SceneDelegate leaves the link here and posts the notification of the same name.
  private static let key = "purnima.openedLink"
  private var observer: NSObjectProtocol?

  func take() throws -> String {
    let link = UserDefaults.standard.string(forKey: Self.key) ?? ""
    UserDefaults.standard.removeObject(forKey: Self.key)
    return link
  }

  func setListener(listener: (any Callback<(), Void>)?) throws {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
    guard let listener else { return }
    observer = NotificationCenter.default.addObserver(forName: Notification.Name(Self.key), object: nil, queue: .main) { _ in
      listener()
    }
  }
}
