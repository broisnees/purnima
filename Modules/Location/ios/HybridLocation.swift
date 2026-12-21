internal import NitroModules
import CoreLocation
import Foundation
import UIKit

/// When-in-use location with reduced accuracy. I ask only when JavaScript calls requestLocation.
final class HybridLocation: HybridLocationSpec {
  /// Created on the main thread on first use: CLLocationManager delivers to the run loop it was made on.
  private var asker: Asker?

  func status() throws -> LocationStatus {
    switch CLLocationManager().authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways: return .granted
    case .notDetermined: return .undetermined
    default: return .denied
    }
  }

  /// iOS shows its dialog once; after a refusal only Settings can change it.
  func canAsk() throws -> Bool {
    CLLocationManager().authorizationStatus == .notDetermined
  }

  func servicesEnabled() throws -> Bool {
    CLLocationManager.locationServicesEnabled()
  }

  /// iOS has no public link to the phone's location switch, so both open this app's settings.
  func openSettings(services: Bool) throws {
    DispatchQueue.main.async {
      guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
      UIApplication.shared.open(url)
    }
  }

  func requestLocation() throws -> any Promise<LocationFix> {
    let promise: any Promise<LocationFix> = .pending()
    DispatchQueue.main.async {
      let asker = self.asker ?? Asker()
      self.asker = asker
      asker.fix { fix in promise.resolve(result: fix) }
    }
    return promise
  }

  func placeName(lat: Double, lon: Double, lang: String) throws -> any Promise<String> {
    let promise: any Promise<String> = .pending()
    let locale = Locale(identifier: lang == "ne" ? "ne_NP" : "en_US")
    CLGeocoder().reverseGeocodeLocation(CLLocation(latitude: lat, longitude: lon), preferredLocale: locale) { marks, _ in
      let m = marks?.first
      promise.resolve(result: m?.locality ?? m?.subAdministrativeArea ?? m?.administrativeArea ?? "")
    }
    return promise
  }
}

/// Owns the CLLocationManager and its delegate for one request at a time, on the main thread.
private final class Asker: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var waiting: [(LocationFix) -> Void] = []
  private static let none = LocationFix(ok: false, lat: 0, lon: 0)

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyReduced
  }

  func fix(_ done: @escaping (LocationFix) -> Void) {
    waiting.append(done)
    if waiting.count > 1 { return }
    switch manager.authorizationStatus {
    case .notDetermined: manager.requestWhenInUseAuthorization()
    case .authorizedWhenInUse, .authorizedAlways: start()
    default: finish(Self.none)
    }
  }

  private func start() {
    if let last = manager.location, -last.timestamp.timeIntervalSinceNow < 30 * 60 {
      finish(LocationFix(ok: true, lat: last.coordinate.latitude, lon: last.coordinate.longitude))
    } else {
      manager.requestLocation()
    }
  }

  private func finish(_ fix: LocationFix) {
    let done = waiting
    waiting = []
    for d in done { d(fix) }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard !waiting.isEmpty else { return }
    switch manager.authorizationStatus {
    case .notDetermined: return
    case .authorizedWhenInUse, .authorizedAlways: start()
    default: finish(Self.none)
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let l = locations.last else { return finish(Self.none) }
    finish(LocationFix(ok: true, lat: l.coordinate.latitude, lon: l.coordinate.longitude))
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    if let l = manager.location {
      finish(LocationFix(ok: true, lat: l.coordinate.latitude, lon: l.coordinate.longitude))
    } else {
      finish(Self.none)
    }
  }
}
