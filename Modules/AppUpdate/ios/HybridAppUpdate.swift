import Foundation
internal import NitroModules

/// iOS has no in-app store update API, so this only reports the installed version.
final class HybridAppUpdate: HybridAppUpdateSpec {
  func version() throws -> String {
    Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
  }

  func build() throws -> String {
    Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
  }

  func check() throws -> any Promise<UpdateCheck> {
    let promise: any Promise<UpdateCheck> = .pending()
    promise.resolve(result: UpdateCheck(
      available: false, versionCode: 0, immediate: false, flexible: false, priority: 0, staleDays: -1, downloaded: false, failed: true))
    return promise
  }

  func start(immediate: Bool) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    promise.resolve(result: false)
    return promise
  }

  func complete() throws {}
}
