import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/AppUpdate'

/** What the store says about a newer build. `available` is false off the store or offline. */
export interface UpdateCheck {
  readonly available: boolean
  /** The newer build's version code, 0 when none. */
  readonly versionCode: number
  /** The store allows the full-screen flow that installs before the app continues. */
  readonly immediate: boolean
  /** The store allows the background download with a restart prompt afterwards. */
  readonly flexible: boolean
  /** Priority 0 to 5 set when the release was uploaded. */
  readonly priority: number
  /** Days since the store first offered this update, -1 when unknown. */
  readonly staleDays: number
  /** A flexible update already finished downloading and waits for a restart. */
  readonly downloaded: boolean
  /** The store gave no answer (offline, sideloaded, no Play services), so `available` means nothing. */
  readonly failed: boolean
}

/**
 * The installed version and store updates. Android uses Google Play In-App Updates, so the Play
 * dialog appears inside the app. iOS reports the version and never offers an in-app update.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridAppUpdate' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridAppUpdate' } })
export declare class AppUpdate extends HybridObject {
  public constructor()
  /** The installed version name, such as "1.0.1". */
  version(): string
  /** The installed build number (version code on Android, CFBundleVersion on iOS). */
  build(): string
  /** Asks the store whether a newer build is out. Never throws: failures set `failed`. */
  check(): Promise<UpdateCheck>
  /**
   * Shows the store's update dialog. `immediate` blocks the app until it installs; otherwise it
   * downloads in the background. Resolves true once accepted and, for a flexible update, downloaded.
   */
  start(immediate: boolean): Promise<boolean>
  /** Restarts into a downloaded flexible update. */
  complete(): void
}
