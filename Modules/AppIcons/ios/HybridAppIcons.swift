internal import NitroModules
import UIKit

final class HybridAppIcons: HybridAppIconsSpec {
  func currentIcon() throws -> any Promise<String> {
    let promise: any Promise<String> = .pending()
    DispatchQueue.main.async {
      promise.resolve(result: UIApplication.shared.alternateIconName ?? "Ink")
    }
    return promise
  }

  func selectIcon(name: String) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    DispatchQueue.main.async {
      let app = UIApplication.shared
      guard app.supportsAlternateIcons else {
        promise.resolve(result: false)
        return
      }
      app.setAlternateIconName(name == "Ink" ? nil : name) { error in
        promise.resolve(result: error == nil)
      }
    }
    return promise
  }

  func wallpaperStyle() throws -> any Promise<String> {
    let promise: any Promise<String> = .pending()
    promise.resolve(result: WallpaperDesign.selected.rawValue)
    return promise
  }

  func openWallpaper(name: String, runShortcut: Bool) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    DispatchQueue.main.async {
      guard let design = WallpaperDesign(rawValue: name) else {
        promise.resolve(result: false)
        return
      }
      WallpaperDesign.selected = design
      if runShortcut {
        let url = URL(string: "shortcuts://run-shortcut?name=Purnima%20Wallpaper")!
        UIApplication.shared.open(url) { promise.resolve(result: $0) }
        return
      }
      let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        .first { $0.activationState == .foregroundActive }
      guard var host = scene?.windows.first(where: \.isKeyWindow)?.rootViewController else {
        promise.resolve(result: false)
        return
      }
      while let presented = host.presentedViewController { host = presented }
      let sheet = UIActivityViewController(activityItems: [design.image()], applicationActivities: nil)
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = host.view
        popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
        popover.permittedArrowDirections = []
      }
      host.present(sheet, animated: true)
      promise.resolve(result: true)
    }
    return promise
  }

  /// iOS has no API to put an icon in the status bar.
  func setDayBadge(mode: String) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    promise.resolve(result: false)
    return promise
  }

  func dayBadgeMode() throws -> any Promise<String> {
    let promise: any Promise<String> = .pending()
    promise.resolve(result: "off")
    return promise
  }
}
