internal import NitroModules
import Foundation
import UserNotifications

/// iOS: schedules each reminder's upcoming times with UNUserNotificationCenter (64 pending max).
/// Not built or tested yet; Purnima targets Android first.
final class HybridAlarms: HybridAlarmsSpec {
  private let center = UNUserNotificationCenter.current()

  func setReminder(id: String, title: String, body: String, times: [Double], alarm: Bool) throws {
    try cancelReminder(id: id)
    let now = Date().timeIntervalSince1970 * 1000
    for (i, t) in times.filter({ $0 > now }).prefix(8).enumerated() {
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = body
      content.sound = .default
      // An alarm reminder breaks through Focus where the system allows it.
      if alarm, #available(iOS 15.0, *) { content.interruptionLevel = .timeSensitive }
      let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, (t - now) / 1000), repeats: false)
      center.add(UNNotificationRequest(identifier: "\(id)#\(i)", content: content, trigger: trigger))
    }
  }

  func cancelReminder(id: String) throws {
    center.removePendingNotificationRequests(withIdentifiers: (0..<8).map { "\(id)#\($0)" })
  }

  func retainOnly(ids: [String]) throws {}
  func drainEvents() throws -> String { "[]" }
  func health() throws -> AlarmHealth { AlarmHealth(notifications: true, exact: true, unrestricted: true) }
  func requestNotifications() throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
      promise.resolve(result: granted)
    }
    return promise
  }
  func openExactAlarmSettings() throws {}
  func requestBatteryExemption() throws {}
  func setListener(listener: (any Callback<(), Void>)?) throws {}
  func setLabels(done: String, snooze: String, channel: String) throws {}
  func test(title: String, body: String, delayMs: Double) throws {
    try setReminder(id: "__test__", title: title, body: body, times: [Date().timeIntervalSince1970 * 1000 + delayMs], alarm: false)
  }
}
