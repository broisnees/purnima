/**
 * Panchang basics for Nepal: tithi at sunrise in Kathmandu, paksha, and the lunar month.
 *
 * Sun: Meeus ch. 25 (≈0.01°). Moon: Meeus ch. 47 longitude series (≈10″), table from
 * astronomia (MIT). The tithi uses the Moon–Sun elongation, so nutation and aberration cancel.
 * A 0.01° error moves a tithi boundary by about a minute.
 */

import boundaries from './tithiBoundaries.json'
import { dayToAd } from './bs'
import { BoundedCache } from './cache'

const D2R = Math.PI / 180
const KTM_LAT = 27.7172
const KTM_LON = 85.324
/** Nepal Standard Time, UTC+5:45, in minutes. */
export const NPT_OFFSET_MIN = 345
/** ΔT ≈ 69 s for 2020–2030. */
const DELTA_T_DAYS = 69 / 86400
const SYNODIC = 29.530588861

const norm = (deg: number) => ((deg % 360) + 360) % 360

export function jdFromMs(ms: number): number {
  return ms / 86400000 + 2440587.5
}

export function msFromJd(jd: number): number {
  return (jd - 2440587.5) * 86400000
}

/** Apparent-ish tropical longitude of the Sun in degrees (mean equinox of date). */
export function sunLongitude(jde: number): number {
  const T = (jde - 2451545) / 36525
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * D2R
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M)
  // Aberration (−20.5″) so it matches the geometric-vs-apparent convention of the Moon below.
  return norm(L0 + C - 0.00569)
}

// Meeus table 47.A, longitude column, flattened into typed arrays for a tight loop on Hermes.
const MOON_D = new Int8Array([
  0, 2, 2, 0, 0, 0, 2, 2, 2, 2, 0, 1, 0, 2, 0, 0, 4, 0, 4, 2,
  2, 1, 1, 2, 2, 4, 2, 0, 2, 2, 1, 2, 0, 0, 2, 2, 2, 4, 0, 3,
  2, 4, 0, 2, 2, 2, 4, 0, 4, 1, 2, 0, 1, 3, 4, 2, 0, 1, 2,
])
const MOON_M = new Int8Array([
  0, 0, 0, 0, 1, 0, 0, -1, 0, -1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1,
  1, 0, 1, -1, 0, 0, 0, 1, 0, -1, 0, -2, 1, 2, -2, 0, 0, -1, 0, 0,
  1, -1, 2, 2, 1, -1, 0, 0, -1, 0, 1, 0, 1, 0, 0, -1, 2, 1, 0,
])
const MOON_MP = new Int8Array([
  1, -1, 0, 2, 0, 0, -2, -1, 1, 0, -1, 0, 1, 0, 1, 1, -1, 3, -2, -1,
  0, -1, 0, 1, 2, 0, -3, -2, -1, -2, 1, 0, 2, 0, -1, 1, 0, -1, 2, -1,
  1, -2, -1, -1, -2, 0, 1, 4, 0, -2, 0, 2, 1, -2, -3, 2, 1, -1, 3,
])
const MOON_F = new Int8Array([
  0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, -2, 2, -2, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, -2, 2, 0, 2, 0,
  0, 0, 0, 0, 0, -2, 0, 0, 0, 0, -2, -2, 0, 0, 0, 0, 0, 0, 0,
])
const MOON_L = new Int32Array([
  6288774, 1274027, 658314, 213618, -185116, -114332, 58793, 57066, 53322, 45758,
  -40923, -34720, -30383, 15327, -12528, 10980, 10675, 10034, 8548, -7888,
  -6766, -5163, 4987, 4036, 3994, 3861, 3665, -2689, -2602, 2390,
  -2348, 2236, -2120, -2069, 2048, -1773, -1595, 1215, -1110, -892,
  -810, 759, -713, -700, 691, 596, 549, 537, 520, -487,
  -399, -381, 351, -340, 330, 327, -323, 299, 294,
])
const MOON_TERM_COUNT = MOON_L.length

/** Geocentric tropical longitude of the Moon in degrees (mean equinox of date). */
export function moonLongitude(jde: number): number {
  const T = (jde - 2451545) / 36525
  const T2 = T * T
  const T3 = T2 * T
  const T4 = T3 * T
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000
  const D = (297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000) * D2R
  const M = (357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000) * D2R
  const Mp = (134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000) * D2R
  const F = (93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000) * D2R
  const A1 = (119.75 + 131.849 * T) * D2R
  const A2 = (53.09 + 479264.29 * T) * D2R
  const E = 1 - 0.002516 * T - 0.0000074 * T2
  const E2 = E * E
  let sum = 3958 * Math.sin(A1) + 1962 * Math.sin(Lp * D2R - F) + 318 * Math.sin(A2)
  for (let i = 0; i < MOON_TERM_COUNT; i++) {
    const m = MOON_M[i]!
    const arg = MOON_D[i]! * D + m * M + MOON_MP[i]! * Mp + MOON_F[i]! * F
    const e = m === 0 ? 1 : m === 1 || m === -1 ? E : E2
    sum += MOON_L[i]! * e * Math.sin(arg)
  }
  return norm(Lp + sum / 1e6)
}

/** Moon minus Sun, 0–360°. Each 12° is one tithi. */
export function elongation(jde: number): number {
  return norm(moonLongitude(jde) - sunLongitude(jde))
}

/** Lahiri ayanamsa in degrees (linear fit, ≈1″ over 1950–2100). */
export function ayanamsa(jde: number): number {
  return 23.853 + ((jde - 2451545) / 365.25) * (50.29 / 3600)
}

/** Sidereal rashi of the Sun, 0 = Mesha … 11 = Meena. */
export function sunRashi(jde: number): number {
  return Math.floor(norm(sunLongitude(jde) - ayanamsa(jde)) / 30)
}

const sunriseCache = new BoundedCache<number, number>(512)
const sunsetCache = new BoundedCache<number, number>(512)

/**
 * Sunrise in Kathmandu for a day number, as UTC ms (NOAA algorithm, standard refraction).
 * Within a minute of almanac values.
 */
export function sunriseMs(day: number): number {
  const hit = sunriseCache.get(day)
  if (hit !== undefined) return hit
  const val = sunEventMs(day, true)
  sunriseCache.set(day, val)
  return val
}

/** Sunset in Kathmandu for a day number, as UTC ms. */
export function sunsetMs(day: number): number {
  const hit = sunsetCache.get(day)
  if (hit !== undefined) return hit
  const val = sunEventMs(day, false)
  sunsetCache.set(day, val)
  return val
}

function sunEventMs(day: number, rise: boolean, latDeg = KTM_LAT, lonDeg = KTM_LON): number {
  const { y, m, d } = dayToAd(day)
  // Local noon (NPT) as the starting estimate.
  const noonUtcMs = Date.UTC(y, m - 1, d, 12, 0) - NPT_OFFSET_MIN * 60000
  const jd = jdFromMs(noonUtcMs)
  const T = (jd - 2451545) / 36525
  const L0 = norm(280.46646 + T * (36000.76983 + T * 0.0003032))
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T)
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
  const Mr = M * D2R
  const C =
    Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * Mr) * 0.000289
  const omega = 125.04 - 1934.136 * T
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * D2R)
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60
  const eps = (eps0 + 0.00256 * Math.cos(omega * D2R)) * D2R
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda * D2R))
  const yv = Math.tan(eps / 2) ** 2
  const L0r = L0 * D2R
  const eqTime =
    4 *
    (yv * Math.sin(2 * L0r) -
      2 * e * Math.sin(Mr) +
      4 * e * yv * Math.sin(Mr) * Math.cos(2 * L0r) -
      0.5 * yv * yv * Math.sin(4 * L0r) -
      1.25 * e * e * Math.sin(2 * Mr)) /
    D2R
  const lat = latDeg * D2R
  const cosH = Math.cos(90.833 * D2R) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)
  const ha = Math.acos(Math.max(-1, Math.min(1, cosH))) / D2R
  const utcMin = 720 - 4 * (lonDeg + (rise ? ha : -ha)) - eqTime
  return Date.UTC(y, m - 1, d) + utcMin * 60000
}

/*
 * Tithis and festival dates follow Nepal's official patro, which reckons every day from Kathmandu
 * sunrise for the whole country, so they use sunriseMs above. The sunrise and sunset times I am
 * shown follow where I am (from the weather location) when it is known: Biratnagar and Dhangadhi
 * see the sun about 25 minutes apart.
 */
let place: { readonly lat: number; readonly lon: number } | null = null
let placeKey = ''
const localRiseCache = new BoundedCache<number, number>(64)
const localSetCache = new BoundedCache<number, number>(64)

export function setSunPlace(c: { readonly lat: number; readonly lon: number } | null) {
  const key = c === null ? '' : `${c.lat},${c.lon}`
  if (key === placeKey) return
  place = c
  placeKey = key
  localRiseCache.clear()
  localSetCache.clear()
}

/** Changes when the place for sun times changes, for caches that hold those times. */
export function sunPlaceKey(): string {
  return placeKey
}

/** Sunrise where I am, or in Kathmandu when the location is unknown. For display only. */
export function localSunriseMs(day: number): number {
  if (place === null) return sunriseMs(day)
  const hit = localRiseCache.get(day)
  if (hit !== undefined) return hit
  const val = sunEventMs(day, true, place.lat, place.lon)
  localRiseCache.set(day, val)
  return val
}

/** Sunset where I am, or in Kathmandu when the location is unknown. For display only. */
export function localSunsetMs(day: number): number {
  if (place === null) return sunsetMs(day)
  const hit = localSetCache.get(day)
  if (hit !== undefined) return hit
  const val = sunEventMs(day, false, place.lat, place.lon)
  localSetCache.set(day, val)
  return val
}

// JPL DE440s apparent longitude crossings, generated by scripts/tithi-boundaries.py.
// Index zero is new moon k = -1080. Half-open intervals assign the crossing
// instant itself to the new tithi. Outside the table use the analytic solver.
function crossingAt(ms: number): number {
  let lo = 0
  let hi = boundaries.length - 1
  if (ms < boundaries[lo]! * 1000 || ms >= boundaries[hi]! * 1000) return -1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1
    if (boundaries[mid]! * 1000 <= ms) lo = mid
    else hi = mid
  }
  return lo
}

/** Tithi index 0–29 at an instant: 0–14 Shukla Pratipada…Purnima, 15–29 Krishna Pratipada…Aunsi. */
export function tithiAtMs(ms: number): number {
  const i = crossingAt(ms)
  if (i >= 0) return i % 30
  return Math.floor(elongation(jdFromMs(ms) + DELTA_T_DAYS) / 12) % 30
}

const tithiEndCache = new BoundedCache<number, number>(256)

/** When the current tithi ends, in UTC ms, for an instant inside it. */
export function tithiEndMs(ms: number): number {
  const hit = tithiEndCache.get(ms)
  if (hit !== undefined) return hit
  const out = tithiBoundary(ms, 1)
  tithiEndCache.set(ms, out)
  return out
}

/** Solve either edge of the 12-degree interval containing ms, including the 360° wrap. */
export function tithiBoundary(ms: number, edge: 0 | 1): number {
  const index = crossingAt(ms)
  if (index >= 0) return boundaries[index + edge]! * 1000
  const jde = jdFromMs(ms) + DELTA_T_DAYS
  const target = (Math.floor(elongation(jde) / 12) + edge) * 12
  let t = jde
  for (let i = 0; i < 6; i++) {
    let delta = target - elongation(t)
    if (delta > 180) delta -= 360
    if (delta < -180) delta += 360
    t += delta / 12.19
    if (Math.abs(delta) < 1e-5) break
  }
  return msFromJd(t - DELTA_T_DAYS)
}

const newMoonCache = new BoundedCache<number, number>(256)

/** JDE of new moon number k (k = 0 is 2000-01-06). */
export function newMoonJde(k: number): number {
  const hit = newMoonCache.get(k)
  if (hit !== undefined) return hit
  let t = 2451550.09766 + SYNODIC * k
  for (let i = 0; i < 8; i++) {
    let e = elongation(t)
    if (e > 180) e -= 360
    t -= e / 12.19
    if (Math.abs(e) < 1e-6) break
  }
  newMoonCache.set(k, t)
  return t
}

/** Lunation number whose new moon starts on or before this JDE. */
export function lunationAt(jde: number): number {
  let k = Math.floor((jde - 2451550.09766) / SYNODIC)
  while (newMoonJde(k) > jde) k--
  while (newMoonJde(k + 1) <= jde) k++
  return k
}

export interface LunarMonth {
  /** Amanta month, 1 = Chaitra … 12 = Falgun (Nepali names follow the BS months). */
  readonly amanta: number
  /** Purnimanta month: the Krishna paksha takes the next month's name, as Nepali patros print it. */
  readonly purnimanta: number
  readonly adhik: boolean
}

const lunarMonthCache = new BoundedCache<number, LunarMonth>(256)

export function lunarMonthOfLunation(k: number): LunarMonth {
  const hit = lunarMonthCache.get(k)
  if (hit !== undefined) return hit
  const r0 = sunRashi(newMoonJde(k))
  const r1 = sunRashi(newMoonJde(k + 1))
  const amanta = ((r0 + 1) % 12) + 1
  const value = { amanta, purnimanta: (amanta % 12) + 1, adhik: r0 === r1 }
  lunarMonthCache.set(k, value)
  return value
}

export interface Panchang {
  /** 0–29, see [tithiAtMs]. */
  readonly tithi: number
  readonly shukla: boolean
  /** Lunar month at sunrise. */
  readonly month: LunarMonth
  /** Lunation number, for festival lookups. */
  readonly lunation: number
  readonly sunriseMs: number
}

const panchangCache = new BoundedCache<number, Panchang>(512)

/** Tithi and lunar month at Kathmandu sunrise (or another instant of that day). */
export function panchang(day: number, at?: number): Panchang {
  if (at === undefined) {
    const hit = panchangCache.get(day)
    if (hit !== undefined) return hit
  }
  const rise = at ?? sunriseMs(day)
  const jde = jdFromMs(rise) + DELTA_T_DAYS
  const index = crossingAt(rise)
  const tithi = index >= 0 ? index % 30 : Math.floor(elongation(jde) / 12) % 30
  const k = index >= 0 ? Math.floor(index / 30) - 1080 : lunationAt(jde)
  const month = lunarMonthOfLunation(k)
  const out: Panchang = { tithi, shukla: tithi < 15, month, lunation: k, sunriseMs: rise }
  if (at === undefined) panchangCache.set(day, out)
  return out
}

export const TITHI_EN = [
  'Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami',
  'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Purnima',
] as const
export const TITHI_NE = [
  'प्रतिपदा', 'द्वितीया', 'तृतीया', 'चतुर्थी', 'पञ्चमी', 'षष्ठी', 'सप्तमी', 'अष्टमी',
  'नवमी', 'दशमी', 'एकादशी', 'द्वादशी', 'त्रयोदशी', 'चतुर्दशी', 'पूर्णिमा',
] as const

export function tithiName(tithi: number, ne: boolean): string {
  if (tithi === 29) return ne ? 'औंसी' : 'Aunsi'
  return (ne ? TITHI_NE : TITHI_EN)[tithi % 15]!
}

// Panchang limbs beyond the tithi, all sidereal (Lahiri) like the rashi above.

const ARC = 360 / 27

/** Nakshatra of the Moon, 0 = Ashwini … 26 = Revati. */
export function nakshatraAt(jde: number): number {
  return Math.floor(norm(moonLongitude(jde) - ayanamsa(jde)) / ARC) % 27
}

/** Yoga, 0 = Vishkambha … 26 = Vaidhriti: the sidereal Sun and Moon longitudes added. */
export function yogaAt(jde: number): number {
  const a = ayanamsa(jde)
  return Math.floor(norm(sunLongitude(jde) - a + moonLongitude(jde) - a) / ARC) % 27
}

/** Karana (half a tithi) as a name index into KARANA_EN/NE: 0-6 the moving seven, 7-10 the fixed four. */
export function karanaAt(jde: number): number {
  const half = Math.floor(elongation(jde) / 6) % 60
  if (half === 0) return 10 // Kimstughna, first half of Shukla Pratipada
  if (half >= 57) return 7 + (half - 57) // Shakuni, Chatushpada, Naga
  return (half - 1) % 7
}

const limbsCache = new BoundedCache<number, { readonly nakshatra: number; readonly yoga: number; readonly karana: number }>(256)

/** The day's limbs at Kathmandu sunrise, sharing one Sun/Moon evaluation. */
export function limbs(day: number): { nakshatra: number; yoga: number; karana: number } {
  const hit = limbsCache.get(day)
  if (hit !== undefined) return hit
  const jde = jdFromMs(sunriseMs(day)) + DELTA_T_DAYS
  const moon = moonLongitude(jde)
  const sun = sunLongitude(jde)
  const a = ayanamsa(jde)
  const nakshatra = Math.floor(norm(moon - a) / ARC) % 27
  const yoga = Math.floor(norm(sun - a + moon - a) / ARC) % 27
  const half = Math.floor(norm(moon - sun) / 6) % 60
  const karana = half === 0 ? 10 : half >= 57 ? 7 + (half - 57) : (half - 1) % 7
  const out = { nakshatra, yoga, karana }
  limbsCache.set(day, out)
  return out
}

export const NAKSHATRA_EN = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha',
  'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishtha', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati',
] as const
export const NAKSHATRA_NE = [
  'अश्विनी', 'भरणी', 'कृत्तिका', 'रोहिणी', 'मृगशिरा', 'आर्द्रा', 'पुनर्वसु', 'पुष्य', 'आश्लेषा',
  'मघा', 'पूर्वफाल्गुनी', 'उत्तरफाल्गुनी', 'हस्त', 'चित्रा', 'स्वाती', 'विशाखा', 'अनुराधा', 'ज्येष्ठा',
  'मूल', 'पूर्वाषाढा', 'उत्तराषाढा', 'श्रवण', 'धनिष्ठा', 'शतभिषा', 'पूर्वभाद्रपद', 'उत्तरभाद्रपद', 'रेवती',
] as const
export const YOGA_EN = [
  'Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma', 'Dhriti', 'Shula',
  'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyan',
  'Parigha', 'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti',
] as const
export const YOGA_NE = [
  'विष्कम्भ', 'प्रीति', 'आयुष्मान', 'सौभाग्य', 'शोभन', 'अतिगण्ड', 'सुकर्मा', 'धृति', 'शूल',
  'गण्ड', 'वृद्धि', 'ध्रुव', 'व्याघात', 'हर्षण', 'वज्र', 'सिद्धि', 'व्यतीपात', 'वरियान',
  'परिघ', 'शिव', 'सिद्ध', 'साध्य', 'शुभ', 'शुक्ल', 'ब्रह्म', 'ऐन्द्र', 'वैधृति',
] as const
export const KARANA_EN = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti', 'Shakuni', 'Chatushpada', 'Naga', 'Kimstughna'] as const
export const KARANA_NE = ['बव', 'बालव', 'कौलव', 'तैतिल', 'गर', 'वणिज', 'विष्टि', 'शकुनि', 'चतुष्पद', 'नाग', 'किंस्तुघ्न'] as const
