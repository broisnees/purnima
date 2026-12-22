import NitroUIRuntime
import UIKit

final class SceneDelegate: NitroUISceneDelegate {
  /// The DeepLinks module reads the link from here, under the same name as the notification.
  private static let openedLink = "purnima.openedLink"

  override func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    keep(connectionOptions.urlContexts)
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    keep(URLContexts)
  }

  private func keep(_ contexts: Set<UIOpenURLContext>) {
    guard let url = contexts.first?.url else { return }
    UserDefaults.standard.set(url.absoluteString, forKey: Self.openedLink)
    NotificationCenter.default.post(name: Notification.Name(Self.openedLink), object: nil)
  }
}
