import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Location'

/** Whether the app may read an approximate location. */
export type LocationStatus = 'granted' | 'denied' | 'undetermined'

/** One approximate fix. `ok` is false when there is no permission or no fix to give. */
export interface LocationFix {
  readonly ok: boolean
  readonly lat: number
  readonly lon: number
}

/**
 * Approximate location for local weather. Coarse accuracy only: Android asks for
 * ACCESS_COARSE_LOCATION through LocationManager (no Play services), iOS asks for when-in-use
 * with reduced accuracy. Nothing runs until JavaScript calls `requestLocation`.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridLocation' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridLocation' } })
export declare class Location extends HybridObject {
  public constructor()
  /** The permission state, without asking. */
  status(): LocationStatus
  /**
   * True while asking would show the system dialog. False once it is granted, or after the system
   * stops asking (two refusals on Android, any refusal on iOS): only Settings can change it then.
   */
  canAsk(): boolean
  /** Whether location services are on for the whole phone. */
  servicesEnabled(): boolean
  /** Opens this app's settings page, or with `services` the phone's location settings. */
  openSettings(services: boolean): void
  /**
   * Asks for permission when the dialog can still show, then returns one fix (a fresh one, or the
   * last known). Never opens Settings on its own: `ok` is false and JavaScript explains the next step.
   */
  requestLocation(): Promise<LocationFix>
  /** The town or city at a point from the system geocoder, in `lang` ('en' or 'ne'); empty when unknown. */
  placeName(lat: number, lon: number, lang: string): Promise<string>
}
