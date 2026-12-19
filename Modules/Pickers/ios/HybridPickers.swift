internal import NitroModules
import UIKit

final class HybridPickers: HybridPickersSpec {
  func pickTime(hour: Double, minute: Double) throws -> any Promise<Double> {
    let promise: any Promise<Double> = .pending()
    DispatchQueue.main.async {
      guard let host = Self.topController() else {
        promise.resolve(result: -1)
        return
      }
      let sheet = TimeSheet(hour: Int(hour), minute: Int(minute)) { result in
        promise.resolve(result: result)
      }
      host.present(sheet, animated: true)
    }
    return promise
  }

  private static func topController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController
    while let next = top?.presentedViewController { top = next }
    return top
  }
}

/// A compact sheet with the system time wheel and Cancel / Done.
private final class TimeSheet: UIViewController, UIAdaptivePresentationControllerDelegate {
  private let picker = UIDatePicker()
  private let finish: (Double) -> Void
  private var done = false

  init(hour: Int, minute: Int, finish: @escaping (Double) -> Void) {
    self.finish = finish
    super.init(nibName: nil, bundle: nil)
    picker.datePickerMode = .time
    picker.preferredDatePickerStyle = .wheels
    picker.minuteInterval = 1
    var parts = Calendar.current.dateComponents([.year, .month, .day], from: Date())
    parts.hour = hour
    parts.minute = minute
    picker.date = Calendar.current.date(from: parts) ?? Date()
    modalPresentationStyle = .pageSheet
    if let sheet = sheetPresentationController {
      sheet.detents = [.custom { _ in 300 }]
      sheet.prefersGrabberVisible = true
    }
    presentationController?.delegate = self
  }

  required init?(coder: NSCoder) { fatalError("unused") }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    let cancel = UIButton(type: .system, primaryAction: UIAction(title: "Cancel") { [weak self] _ in self?.close(-1) })
    let ok = UIButton(type: .system, primaryAction: UIAction(title: "Done") { [weak self] _ in
      guard let self else { return }
      let c = Calendar.current.dateComponents([.hour, .minute], from: self.picker.date)
      self.close(Double((c.hour ?? 0) * 60 + (c.minute ?? 0)))
    })
    ok.titleLabel?.font = .boldSystemFont(ofSize: 17)
    let bar = UIStackView(arrangedSubviews: [cancel, UIView(), ok])
    let stack = UIStackView(arrangedSubviews: [bar, picker])
    stack.axis = .vertical
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: view.topAnchor, constant: 20),
      stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 20),
      stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -20),
    ])
  }

  private func close(_ value: Double) {
    guard !done else { return }
    done = true
    finish(value)
    dismiss(animated: true)
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    if !done { done = true; finish(-1) }
  }
}
