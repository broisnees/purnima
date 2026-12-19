internal import NitroModules
import UIKit

final class HybridHaptics: HybridHapticsSpec {
  func play(kind: HapticKind) throws {
    DispatchQueue.main.async {
      switch kind {
      case .selection: UISelectionFeedbackGenerator().selectionChanged()
      case .light: UIImpactFeedbackGenerator(style: .light).impactOccurred()
      case .medium: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
      case .success: UINotificationFeedbackGenerator().notificationOccurred(.success)
      case .warning: UINotificationFeedbackGenerator().notificationOccurred(.warning)
      }
    }
  }

  func platform() throws -> String { "ios" }
}
