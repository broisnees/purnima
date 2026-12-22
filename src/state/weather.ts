/**
 * Local weather from Open-Meteo, cached locally in MMKV and refreshed rarely.
 *
 * - First run: once location is granted, one background setup pass fetches coordinates, place
 *   name, and the first forecast without blocking the UI. Permission is never prompted until
 *   the user taps "Use my location".
 * - Location cache: saved coordinates and place name are reused for 24 hours unless the user
 *   asks to refresh.
 * - Weather refresh: runs only in the foreground when the cached forecast is over 2 hours old,
 *   never on a background polling timer.
 * - Offline: failed requests never wipe cached coordinates, place name, or forecast. The last
 *   cached forecast stays visible with its age, or a calm offline state shows until connection
 *   returns.
 */

import { useSyncExternalStore } from 'react'
import { MMKV } from 'nitro-mmkv'
import { Location } from 'app-location'
import type { IconName } from '../ui/Icon'
import type { Lang } from '../lib/i18n'
import { Signal } from './storage'
import { setSunPlace } from '../lib/astro'
import { dateToDay } from '../lib/bs'

const store = new MMKV({ id: 'weather' })
/** Forecast freshness window: 2 hours. */
export const WEATHER_FRESH_MS = 2 * 60 * 60_000
/** Location fix freshness window: 24 hours. */
export const LOCATION_FRESH_MS = 24 * 60 * 60_000
/** After a failed request, wait this long before the next automatic try. */
const RETRY_MS = 5 * 60_000
/** Short retry window when returning to the foreground after an offline failure. */
const FOREGROUND_RETRY_MS = 5_000
const NETWORK_TIMEOUT_MS = 8_000
/** Longer than the native wait for a fresh fix (10 s on Android), so a slow fix is not thrown away. */
const LOCATION_TIMEOUT_MS = 15_000

export interface Coords {
  readonly lat: number
  readonly lon: number
}

export interface Forecast {
  readonly temp: number
  readonly feels: number
  readonly code: number
  readonly isDay: boolean
  readonly humidity: number
  /** km/h at 10 m. */
  readonly wind: number
  readonly max: number
  readonly min: number
  /** Local wall-clock times at the location, "HH:MM". */
  readonly sunrise: string
  readonly sunset: string
  /** UV index now (0 at night). */
  readonly uv: number
  /** Today's highest UV index. */
  readonly uvMax?: number
  /** When I fetched it, epoch ms. */
  readonly at: number
}

export type LocationProblem = 'denied' | 'blocked' | 'off' | 'nofix'
/** What tapping "use my location" can do right now. */
export type LocationAccess = 'granted' | 'ask' | 'blocked' | 'off'

export interface WeatherState {
  /** The Settings switch. Off until chosen, except where a location was already in use. */
  readonly enabled: boolean
  readonly coords: Coords | null
  readonly forecast: Forecast | null
  readonly place: string
  /** A location request or fetch is running. */
  readonly busy: boolean
  /**
   * Why the last location request gave nothing: refused (the phone may ask again), blocked (only
   * Settings can allow it), location services off, or allowed but no fix in time. Null when fine.
   */
  readonly problem: LocationProblem | null
  /** The last network attempt failed or timed out. */
  readonly offline: boolean
}

function read<V>(key: string): V | null {
  try {
    const raw = store.getString(key)
    return raw ? (JSON.parse(raw) as V) : null
  } catch {
    return null
  }
}

let state: WeatherState = {
  enabled: store.getBoolean('enabled') ?? store.getString('coords') !== undefined,
  coords: read<Coords>('coords'),
  forecast: read<Forecast>('forecast'),
  place: store.getString('place') ?? '',
  busy: false,
  problem: null,
  offline: false,
}
// Sun times on screen follow the saved location from the first frame.
setSunPlace(state.coords)
const signal = new Signal()

function set(patch: Partial<WeatherState>) {
  state = { ...state, ...patch }
  signal.emit()
}

export function getWeather(): WeatherState {
  return state
}

export function useWeather(): WeatherState {
  useSyncExternalStore(signal.subscribe, signal.getVersion)
  return state
}

const round2 = (n: number) => Math.round(n * 1000) / 1000

let native: Location | null = null
function location(): Location {
  native ??= new Location()
  return native
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (v) => { clearTimeout(id); resolve(v) },
      (e) => { clearTimeout(id); reject(e) },
    )
  })
}

/** Settings switch. Off forgets everything this feature stored. */
export function setWeatherEnabled(on: boolean) {
  store.set('enabled', on)
  if (!on) {
    for (const k of ['coords', 'coordsAt', 'forecast', 'place', 'placeLang', 'tried']) store.remove(k)
    set({ enabled: false, coords: null, forecast: null, place: '', problem: null, offline: false })
    setSunPlace(null)
    return
  }
  set({ enabled: true })
}

/** Permission first (the phone can ask even while location is off), then the phone's location switch. */
export function locationAccess(): LocationAccess {
  const l = location()
  if (l.status() !== 'granted') return l.canAsk() ? 'ask' : 'blocked'
  return l.servicesEnabled() ? 'granted' : 'off'
}

/** This app's settings page, or with `services` the phone's location settings. */
export function openLocationSettings(services: boolean) {
  location().openSettings(services)
}

function problemNow(): LocationProblem | null {
  const access = locationAccess()
  if (access === 'granted') return 'nofix'
  if (access === 'ask') return 'denied'
  return access
}

/** The tap on "Use my location" after its explanation: asks for permission if needed, then fetches. */
export async function askLocation(lang: Lang) {
  if (!state.enabled || state.busy) return
  set({ busy: true, problem: null, offline: false })
  try {
    const fix = await withTimeout(location().requestLocation(), LOCATION_TIMEOUT_MS)
    if (!fix.ok) {
      set({ busy: false, problem: problemNow() })
      return
    }
    saveCoords({ lat: round2(fix.lat), lon: round2(fix.lon) })
  } catch {
    // No fix in time is a location problem, not a network one: saying "offline" sent people the wrong way.
    set({ busy: false, problem: problemNow() })
    return
  }
  set({ busy: false })
  await refresh(lang, true)
}

function saveCoords(c: Coords) {
  setSunPlace(c)
  const moved = state.coords === null || state.coords.lat !== c.lat || state.coords.lon !== c.lon
  store.set('coords', JSON.stringify(c))
  store.set('coordsAt', Date.now())
  if (moved) {
    store.remove('place')
    store.remove('placeLang')
    set({ coords: c, place: '' })
  }
}

let inflight: Promise<void> | null = null

/**
 * Fetches when the cache is older than 2 hours (or always with `force`). Does nothing while
 * weather is off or no location is stored. Never throws and never wipes cached data.
 */
export function refresh(lang: Lang, force = false, fromForeground = false): Promise<void> {
  if (!state.enabled) return Promise.resolve()
  if (inflight !== null) return inflight
  // First run with already-granted permission: fetch coords, place name, and forecast once in background.
  if (state.coords === null) {
    if (!force && location().status() !== 'granted') return Promise.resolve()
    const now = Date.now()
    const tried = store.getNumber('tried') ?? 0
    if (!force && now - tried < (fromForeground && state.offline ? FOREGROUND_RETRY_MS : RETRY_MS)) return Promise.resolve()
    store.set('tried', now)
    set({ busy: true })
    inflight = run(lang, true).finally(() => {
      inflight = null
      set({ busy: false })
    })
    return inflight
  }
  const now = Date.now()
  const age = now - (state.forecast?.at ?? 0)
  const tried = store.getNumber('tried') ?? 0
  const retryGap = fromForeground && state.offline ? FOREGROUND_RETRY_MS : RETRY_MS
  // A forecast from before midnight holds yesterday's high, low and sun: refresh it on a new day.
  const newDay = state.forecast !== null && dateToDay(new Date(state.forecast.at)) !== dateToDay(new Date(now))
  if (!force && !newDay && ((state.forecast !== null && age < WEATHER_FRESH_MS) || now - tried < retryGap)) {
    if (state.place === '' || store.getString('placeLang') !== lang) void lookupPlace(lang)
    return Promise.resolve()
  }
  store.set('tried', now)
  set({ busy: true })
  inflight = run(lang, force).finally(() => {
    inflight = null
    set({ busy: false })
  })
  return inflight
}

async function run(lang: Lang, forceLocation: boolean) {
  // Reuse saved coordinates for 24 hours; only ask for a fresh fix when missing, stale, or forced.
  const coordsAt = store.getNumber('coordsAt') ?? 0
  const needLocation = state.coords === null || forceLocation || Date.now() - coordsAt >= LOCATION_FRESH_MS
  if (needLocation) {
    try {
      if (location().status() === 'granted') {
        const fix = await withTimeout(location().requestLocation(), LOCATION_TIMEOUT_MS)
        if (fix.ok && state.enabled) saveCoords({ lat: round2(fix.lat), lon: round2(fix.lon) })
      }
    } catch {}
  }
  const c = state.coords
  if (c === null || !state.enabled) return
  try {
    const f = await fetchForecast(c)
    if (!state.enabled) return
    store.set('forecast', JSON.stringify(f))
    set({ forecast: f, offline: false })
  } catch {
    if (state.enabled) set({ offline: true })
    return
  }
  await lookupPlace(lang)
}

let placeInflight = false
async function lookupPlace(lang: Lang) {
  const c = state.coords
  if (c === null || placeInflight) return
  if (state.place !== '' && store.getString('placeLang') === lang) return
  placeInflight = true
  try {
    const name = await withTimeout(location().placeName(c.lat, c.lon, lang), NETWORK_TIMEOUT_MS)
    if (state.enabled && state.coords === c && name !== '') {
      store.set('place', name)
      store.set('placeLang', lang)
      set({ place: name })
    }
  } catch {
  } finally {
    placeInflight = false
  }
}

interface OpenMeteo {
  current: {
    temperature_2m: number
    apparent_temperature: number
    weather_code: number
    is_day: number
    relative_humidity_2m: number
    wind_speed_10m: number
    uv_index?: number
  }
  daily: {
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    sunrise: string[]
    sunset: string[]
    uv_index_max: number[]
  }
}

/** Only the rounded latitude and longitude leave the phone; no headers, no cookies. */
async function fetchForecast(c: Coords): Promise<Forecast> {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${c.lat.toFixed(2)}&longitude=${c.lon.toFixed(2)}`
    + '&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m,uv_index'
    + '&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max'
    + '&timezone=auto&forecast_days=1'
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), NETWORK_TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: abort.signal, credentials: 'omit' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return parseForecast((await res.json()) as unknown as OpenMeteo, Date.now())
  } finally {
    clearTimeout(timer)
  }
}

export function parseForecast(j: OpenMeteo, at: number): Forecast {
  const cur = j.current
  const d = j.daily
  const hhmm = (s: string | undefined) => (s ?? '').slice(11, 16)
  return {
    temp: cur.temperature_2m,
    feels: cur.apparent_temperature,
    code: cur.weather_code,
    isDay: cur.is_day === 1,
    humidity: cur.relative_humidity_2m,
    wind: cur.wind_speed_10m,
    max: d.temperature_2m_max[0] ?? cur.temperature_2m,
    min: d.temperature_2m_min[0] ?? cur.temperature_2m,
    sunrise: hhmm(d.sunrise[0]),
    sunset: hhmm(d.sunset[0]),
    // The current index, not the day's peak: at midnight UV is 0, not the noon 5.
    uv: cur.uv_index ?? 0,
    uvMax: d.uv_index_max[0] ?? 0,
    at,
  }
}

// WMO weather interpretation codes -----------------------------------------------------------

type Kind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'showers' | 'storm'

function kindOf(code: number): Kind {
  if (code <= 1) return 'clear'
  if (code === 2) return 'partly'
  if (code === 3) return 'cloudy'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 51 && code <= 57) return 'drizzle'
  if ((code >= 61 && code <= 67) || code === 80 || code === 81 || code === 82) return code >= 80 ? 'showers' : 'rain'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'storm'
  return 'cloudy'
}

const LABELS: Record<Kind, Record<Lang, string>> = {
  clear: { en: 'Clear', ne: 'घमाइलो' },
  partly: { en: 'Partly cloudy', ne: 'आंशिक बदली' },
  cloudy: { en: 'Cloudy', ne: 'बदली' },
  fog: { en: 'Fog', ne: 'हुस्सु' },
  drizzle: { en: 'Drizzle', ne: 'सिमसिमे पानी' },
  rain: { en: 'Rain', ne: 'वर्षा' },
  showers: { en: 'Showers', ne: 'झरी' },
  snow: { en: 'Snow', ne: 'हिमपात' },
  storm: { en: 'Thunderstorm', ne: 'चट्याङसहित वर्षा' },
}

export function weatherLabel(code: number, isDay: boolean, lang: Lang): string {
  const k = kindOf(code)
  if (k === 'clear' && !isDay) return lang === 'ne' ? 'सफा आकाश' : 'Clear'
  return LABELS[k][lang]
}

export function weatherIcon(code: number, isDay: boolean): IconName {
  switch (kindOf(code)) {
    case 'clear': return isDay ? 'sun' : 'moon'
    case 'partly':
    case 'cloudy': return 'cloud'
    case 'fog': return 'cloud-fog'
    case 'drizzle':
    case 'rain':
    case 'showers': return 'cloud-rain'
    case 'snow': return 'cloud-snow'
    case 'storm': return 'cloud-storm'
  }
}

let lastLang: Lang = 'en'
/** Keeps the active language current so a foreground refresh names the place in the user's language. */
export function setWeatherLang(lang: Lang) {
  lastLang = lang
}

/** Called once at startup: runs first-run setup or stale refresh after first paint, and on foreground. */
export function startWeather(onForeground: (fn: () => void) => void, lang: Lang) {
  lastLang = lang
  setTimeout(() => {
    if (state.enabled) void refresh(lastLang)
  }, 500)
  onForeground(() => {
    if (!state.enabled) return
    // Back from Settings: a problem that is gone clears, and the first fetch starts on its own.
    if (state.problem !== null && state.coords === null) {
      const access = locationAccess()
      if (access === 'granted') {
        set({ problem: null })
        void askLocation(lastLang)
        return
      }
      const now = problemNow()
      if (now !== state.problem) set({ problem: now })
      return
    }
    void refresh(lastLang, false, true)
  })
}
