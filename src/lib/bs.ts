/**
 * Bikram Sambat (BS) <-> Gregorian (AD) conversion.
 *
 * Every date is a "day number": whole days since 1970-01-01 in the local calendar. Conversions go
 * through it, so they are O(1) for the year (a precomputed index) plus at most 12 month steps.
 *
 * Month lengths for 1970–2090 BS (1913–2034 AD). Two independent tables (nepali-date-converter
 * and bikram-sambat on npm) agree on every year in this range; 2085 BS and later are projections
 * that Nepal's calendar committee may still revise.
 */

const FIRST_YEAR = 1970
// One digit per month: length - 29.
const BUILT_IN =
  '223222101011223231101011232321110012132321110102223222101011223312101011232321110012132321110102223222101011223321101011' +
  '232321110012222322011011223222101011223321101011232321110012222322011011223222101011232321101011232321110012222322101011' +
  '223222101011232321101011232321110102222322101011223222101011232321110011232321110102223222101011223222101011232321110012' +
  '132321110102223222101011223321101011232321110012132321110102223222101011223321101011232321110012222322011002223222101011' +
  '223321101011232321110012222322011011223222101011223321101011232321110012222322011011223222101011232321101011232321110102' +
  '222322101011223222101011232321110011232321110102222322101011223222101011232321110012132321110102223222101011223231101011' +
  '232321110012132321110102223222101011223321101011232321110012132322011002223222101011223321101011232321110012222322011011' +
  '223222101011223321101011232321110012222322011011223222101011232321101011232321110012222322101011223222101011232321110011' +
  '232321110102222322101011223222101011232321110011232321110102223222101011223231101011232321110012132321110102223222101011' +
  '223321101011232321110012132322010102223222101011223321101011232321110012222322011002223222101011223321101011232321110012' +
  '222322011011223222101011232321101011232321110012222322101011223222101011232321110011232321110102222322101011223222101011' +
  '232321110011232321110102223222101011223222101011223221110111232312110111132321110111223222110111123312110111132321110111' +
  '132321110111'

let TABLE = BUILT_IN
let tableVersion = 0

export const BS_MIN_YEAR = FIRST_YEAR
/** Increments whenever synced BS month lengths change the built-in table. */
export function bsTableVersion(): number {
  return tableVersion
}
/** Last BS year with month lengths. Grows when the server publishes later years. */
export function bsMaxYear(): number {
  return FIRST_YEAR + TABLE.length / 12 - 1
}

/** Days since 1970-01-01 for a Gregorian date (month 1–12). Howard Hinnant's days_from_civil. */
export function adToDay(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y
  const era = Math.floor(yy / 400)
  const yoe = yy - era * 400
  const mp = (m + 9) % 12
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

export interface Ymd {
  readonly y: number
  /** 1–12 */
  readonly m: number
  readonly d: number
}

/** Gregorian date for a day number. */
export function dayToAd(day: number): Ymd {
  const z = day + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1
  const m = mp < 10 ? mp + 3 : mp - 9
  return { y: era * 400 + yoe + (m <= 2 ? 1 : 0), m, d }
}

/** 0 = Sunday … 6 = Saturday. 1970-01-01 was a Thursday. */
export function weekday(day: number): number {
  return (((day + 4) % 7) + 7) % 7
}

const EPOCH = adToDay(1913, 4, 13) // 1970-01-01 BS
let yearStart: number[] = []
let BS_MIN_DAY = 0
let BS_MAX_DAY = 0

function index() {
  const starts: number[] = []
  let start = EPOCH
  for (let i = 0; i * 12 < TABLE.length; i++) {
    starts.push(start)
    for (let m = 0; m < 12; m++) start += 29 + TABLE.charCodeAt(i * 12 + m) - 48
  }
  starts.push(start)
  yearStart = starts
  BS_MIN_DAY = starts[0]!
  BS_MAX_DAY = starts[starts.length - 1]! - 1
}
index()

/**
 * Replaces month lengths with published ones (from the sync server). Years past the table extend
 * it only when contiguous, so the year index never has a hole. Returns true when anything changed.
 */
export function applyBsYears(rows: readonly { year: number; months: readonly number[] }[]): boolean {
  let next = BUILT_IN
  for (const row of [...rows].sort((a, b) => a.year - b.year)) {
    if (row.months.length !== 12 || row.months.some((n) => n < 29 || n > 32)) continue
    const at = (row.year - FIRST_YEAR) * 12
    if (at < 0 || at > next.length) continue
    const digits = row.months.map((n) => String(n - 29)).join('')
    next = next.slice(0, at) + digits + next.slice(at + 12)
  }
  if (next === TABLE) return false
  TABLE = next
  tableVersion++
  index()
  return true
}

export function bsMonthLength(y: number, m: number): number {
  const i = (y - FIRST_YEAR) * 12 + (m - 1)
  if (i < 0 || i >= TABLE.length) return 30
  return 29 + TABLE.charCodeAt(i) - 48
}

export function bsInRange(y: number): boolean {
  return y >= BS_MIN_YEAR && y <= bsMaxYear()
}

/** Day number of a BS date, clamped to the table's range. */
export function bsToDay(y: number, m: number, d: number): number {
  const yi = Math.min(Math.max(y, BS_MIN_YEAR), bsMaxYear()) - FIRST_YEAR
  let day = yearStart[yi]!
  for (let i = 1; i < m; i++) day += 29 + TABLE.charCodeAt(yi * 12 + i - 1) - 48
  return day + d - 1
}

/** BS date for a day number, or null outside 1970–2090 BS. */
export function dayToBs(day: number): Ymd | null {
  if (day < BS_MIN_DAY || day > BS_MAX_DAY) return null
  // Years are 365 or 366 days: the estimate is off by at most one.
  let yi = Math.floor((day - BS_MIN_DAY) / 365.25)
  while (yi > 0 && yearStart[yi]! > day) yi--
  while (yearStart[yi + 1]! <= day) yi++
  let rest = day - yearStart[yi]!
  let m = 0
  for (; m < 12; m++) {
    const len = 29 + TABLE.charCodeAt(yi * 12 + m) - 48
    if (rest < len) break
    rest -= len
  }
  return { y: FIRST_YEAR + yi, m: m + 1, d: rest + 1 }
}

/** Day number of a local Date. */
export function dateToDay(date: Date): number {
  return adToDay(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

export function todayDay(): number {
  return dateToDay(new Date())
}

/** Local midnight of a day number, in ms. */
export function dayToMs(day: number): number {
  const { y, m, d } = dayToAd(day)
  return new Date(y, m - 1, d).getTime()
}

export function adMonthLength(y: number, m: number): number {
  return adToDay(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - adToDay(y, m, 1)
}
