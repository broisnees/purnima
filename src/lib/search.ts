/**
 * Calendar search: tithis by name, festivals and followed organisations' events by name, and
 * dates typed in BS or AD ("2083-09-15", "Poush 15", "2026-12-31", "Dec 31").
 *
 * Each Gregorian year is indexed once, on first use: its tithi per day in a byte array and its
 * events with lowercased names. A keystroke then only scans those arrays (a few hundred entries
 * and two years of bytes), well inside one frame.
 */

import { patroMonth, tithiKey } from './tithiRepeat'
import {
  adMonthLength, adToDay, bsInRange, bsMonthLength, bsToDay, dayToAd, dayToBs, weekday,
} from './bs'
import { festivalKey, type Festival } from './festivals'
import { AD_MONTHS, BS_MONTHS } from './i18n'
import { eventsForYear, remoteVersion } from './remote'

interface YearIndex {
  readonly first: number
  /** Tithi at sunrise for each day of the year, published override first. */
  readonly tithis: Uint8Array
  /** Lunar month per day as the patro prints it (Krishna paksha takes the next month), 1 = Chaitra. */
  readonly months: Uint8Array
  readonly events: readonly { readonly f: Festival; readonly text: string }[]
}

const index = new Map<string, YearIndex>()

function yearKey(y: number): string {
  return `${y}:${remoteVersion()}`
}

/** The year's index, built on first use (about 365 sunrise tithis plus a pass over its events). */
export function yearIndex(y: number): YearIndex {
  const key = yearKey(y)
  const hit = index.get(key)
  if (hit !== undefined) return hit
  const first = adToDay(y, 1, 1)
  const len = adToDay(y + 1, 1, 1) - first
  const tithis = new Uint8Array(len)
  const months = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    const key = tithiKey(first + i)
    tithis[i] = key.tithi
    months[i] = patroMonth(key)
  }
  const events = eventsForYear(y).map((f) => ({ f, text: eventText(f) }))
  const built = { first, tithis, months, events }
  if (index.size > 6) index.delete(index.keys().next().value as string)
  index.set(key, built)
  return built
}

/**
 * Other names and spellings of the computed festivals, keyed by festivalKey, so "Lakshmi Puja",
 * "Diwali" or "Shivratri" still find them. Digits stay ASCII because the query is normalized to it.
 */
const EVENT_ALIASES: Readonly<Record<string, string>> = {
  'ram-navami': 'ramnavami rama navami',
  'buddha-jayanti': 'buddha purnima swanya punhi',
  'janai-purnima': 'raksha bandhan rakshya bandhan rakhi gunhu punhi रक्षाबन्धन',
  'gai-jatra': 'saa paru sapaaru सापारु',
  'krishna-janmashtami': 'janmastami krishnastami krishna ashtami जन्माष्टमी कृष्णाष्टमी',
  'kushe-aunsi-fathers-day': 'kuse aunsi kushe aaunsi gokarna aunsi buwa ko mukh herne बुवाको',
  'hartalika-teej': 'haritalika teej tij हरितालिका',
  'indra-jatra': 'yenya punhi yenyaa',
  'ghatasthapana': 'dashain dasain navaratri nawaratri दशैं',
  'fulpati': 'phulpati phoolpati saptami dashain dasain दशैं',
  'maha-ashtami': 'mahaastami astami dashain dasain दशैं',
  'maha-navami': 'mahanavami nawami dashain dasain दशैं',
  'vijaya-dashami': 'bijaya dashami dasami dashain dasain tika teeka दशैं',
  'dashain-ekadashi': 'papankusha ekadasi dashain dasain दशैं',
  'kojagrat-purnima': 'kojagrata purnima dashain dasain दशैं',
  'kag-tihar': 'kaag tihar yamapanchak deepawali diwali',
  'kukur-tihar': 'narak chaturdashi tihar deepawali diwali',
  'laxmi-puja': 'lakshmi puja lakshmi pooja tihar deepawali diwali dipawali दीपावली',
  'govardhan-puja': 'gobardhan goru puja mha puja mhapuja nepal sambat new year tihar म्हपूजा',
  'mha-puja': 'mhapuja nepal sambat new year tihar म्हपूजा',
  'bhai-tika': 'bhaitika bhai teeka bhai dooj kija puja tihar',
  'chhath-parva': 'chhath chhat chath surya puja',
  'yomari-punhi': 'yomari purnima yomaripunhi यःमरि पुन्हि',
  'dhanya-poornima': 'dhanya purnima धान्यपूर्णिमा',
  'udhauli-parva': 'udhauli parba sakela',
  'jyapu-diwas': 'jyapu divas',
  'basanta-panchami': 'vasant panchami vasanta saraswati puja shree panchami shri panchami बसन्त',
  'maha-shivaratri': 'shivratri shiva ratri mahashivratri',
  'holi-hills': 'fagu purnima phagu purnima',
  'holi-terai': 'fagu purnima phagu purnima holika dahan',
  'ghode-jatra': 'ghodejatra',
  'nepali-new-year': 'naya barsa naya varsha nawa barsa bisket jatra नववर्ष',
  'loktantra-diwas': 'democracy day',
  'ganatantra-diwas': 'republic day',
  'ropain-diwas': 'ropai diwas paddy day dhan diwas asar 15 asar pandhra असार 15 असार पन्ध्र',
  'sambidhan-diwas': 'constitution day',
  'tamu-lhosar': 'tamu losar gurung lhosar',
  'prithvi-jayanti': 'prithvi narayan shah national unity day',
  'maghe-sankranti': 'makar sankranti maghi सङ्क्रान्ति',
  'shahid-diwas': 'sahid diwas martyrs day शहीद',
  'prajatantra-diwas': 'democracy day',
  'new-year-ad': 'english new year',
  'womens-day': 'women day nari diwas',
  'labour-day': 'labor day may day majdur diwas',
}

/** An event's names plus the other spellings people type, lowercase. */
export function eventText(f: Festival): string {
  const alias = f.source === undefined || f.source === 'core' ? EVENT_ALIASES[festivalKey(f.en)] : undefined
  return (alias === undefined ? `${f.en}\n${f.ne}` : `${f.en}\n${f.ne}\n${alias}`).toLowerCase()
}

/** True when the year is already indexed, so a caller can warm it ahead of typing. */
export function isIndexed(y: number): boolean {
  return index.has(yearKey(y))
}

export type Hit =
  | { readonly kind: 'tithi'; readonly day: number; readonly tithi: number }
  | { readonly kind: 'event'; readonly day: number; readonly f: Festival }
  | { readonly kind: 'date'; readonly day: number; readonly cal: 'bs' | 'ad' }
  | { readonly kind: 'month'; readonly day: number; readonly cal: 'bs' | 'ad' }

const DEVANAGARI = '०१२३४५६७८९'

export function normalize(q: string): string {
  let out = ''
  for (const ch of q.trim().toLowerCase()) {
    const d = DEVANAGARI.indexOf(ch)
    out += d >= 0 ? String(d) : ch
  }
  return out.replace(/\s+/g, ' ')
}

/** Tithi names and common spellings, index 0 to 29 (15 to 28 repeat 0 to 13 in Krishna paksha). */
const TITHI_ALIASES: readonly (readonly string[])[] = [
  ['pratipada', 'pratipat', 'prathama', 'parewa', 'pariwa', 'प्रतिपदा', 'परेवा', 'प्रथमा'],
  ['dwitiya', 'dvitiya', 'duitiya', 'dwitya', 'द्वितीया', 'दुतिया'],
  ['tritiya', 'tritya', 'tritiyaa', 'तृतीया'],
  ['chaturthi', 'chauthi', 'चतुर्थी', 'चौथी'],
  ['panchami', 'pancami', 'पञ्चमी', 'पंचमी'],
  ['shashthi', 'sasthi', 'shashti', 'shasthi', 'sashthi', 'khasthi', 'षष्ठी', 'षष्टी'],
  ['saptami', 'सप्तमी'],
  ['ashtami', 'astami', 'अष्टमी'],
  ['navami', 'nawami', 'नवमी'],
  ['dashami', 'dasami', 'दशमी'],
  ['ekadashi', 'ekadasi', 'ekadeshi', 'एकादशी'],
  ['dwadashi', 'dvadashi', 'dwadasi', 'द्वादशी'],
  ['trayodashi', 'triyodashi', 'trayodasi', 'pradosh', 'त्रयोदशी', 'प्रदोष'],
  ['chaturdashi', 'chaturdasi', 'chaudas', 'चतुर्दशी'],
  ['purnima', 'poornima', 'purnimaa', 'punhi', 'punni', 'पूर्णिमा', 'पूर्णे', 'पुन्ही'],
]
const AUNSI = ['aunsi', 'aushi', 'aaunsi', 'ausi', 'amavasya', 'amawasya', 'amavas', 'औंसी', 'औँसी', 'अमावस्या', 'अमावास्या']

function tithiMatches(q: string): number[] {
  if (q.length < 3) return []
  const hit = (names: readonly string[]) => names.some((n) => n.startsWith(q) || (q.length >= 4 && n.includes(q)))
  const out: number[] = []
  for (let i = 0; i < 15; i++) {
    if (!hit(TITHI_ALIASES[i]!)) continue
    out.push(i)
    // Purnima has no Krishna twin; every other name falls in both pakshas.
    if (i < 14) out.push(i + 15)
  }
  if (hit(AUNSI)) out.push(29)
  return out
}

const BS_ALIASES: readonly (readonly string[])[] = [
  ['baisakh', 'baishakh', 'vaisakh', 'vaishakh', BS_MONTHS.ne[0], 'बैशाख'],
  ['jestha', 'jeth', 'jeshtha', 'jyestha', BS_MONTHS.ne[1], 'जेष्ठ', 'ज्येष्ठ'],
  ['asar', 'ashar', 'asadh', 'ashadh', 'aashadh', BS_MONTHS.ne[2], 'आषाढ'],
  ['shrawan', 'saun', 'sawan', 'srawan', 'shravan', 'sharwan', BS_MONTHS.ne[3], 'श्रावण'],
  ['bhadra', 'bhadau', 'bhadou', 'bhadrapad', BS_MONTHS.ne[4], 'भाद्र'],
  ['asoj', 'ashoj', 'ashwin', 'aswin', 'ashvin', BS_MONTHS.ne[5], 'आश्विन'],
  ['kartik', 'kattik', 'kartika', BS_MONTHS.ne[6], 'कार्तिक'],
  ['mangsir', 'mansir', 'mangshir', 'marga', 'margashirsha', BS_MONTHS.ne[7], 'मार्ग', 'मार्गशीर्ष'],
  ['poush', 'push', 'paush', 'pous', 'pausha', BS_MONTHS.ne[8], 'पौष'],
  ['magh', BS_MONTHS.ne[9]],
  ['falgun', 'phagun', 'fagun', 'phalgun', 'phalgoon', BS_MONTHS.ne[10], 'फाल्गुन'],
  ['chaitra', 'chait', 'chaite', 'chaitre', BS_MONTHS.ne[11], 'चैत्र'],
]
const AD_ALIASES: readonly (readonly string[])[] = AD_MONTHS.en.map((en, i) => [en.toLowerCase(), AD_MONTHS.ne[i]!])

function monthMatches(word: string, aliases: readonly (readonly string[])[]): number[] {
  if (word.length < 3) return []
  const out: number[] = []
  aliases.forEach((names, i) => {
    if (names.some((n) => n.startsWith(word))) out.push(i + 1)
  })
  return out
}

/** Dates the query names, nearest to today first. */
export function dateHits(q: string, today: number): Hit[] {
  const out: Hit[] = []
  const iso = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/.exec(q)
  if (iso !== null) {
    const y = Number(iso[1])
    const m = Number(iso[2])
    const d = Number(iso[3])
    if (m >= 1 && m <= 12) {
      if (bsInRange(y) && d >= 1 && d <= bsMonthLength(y, m)) out.push({ kind: 'date', day: bsToDay(y, m, d), cal: 'bs' })
      if (y >= 1914 && y <= 2033 && d >= 1 && d <= adMonthLength(y, m)) out.push({ kind: 'date', day: adToDay(y, m, d), cal: 'ad' })
    }
    return out.sort((a, b) => Math.abs(a.day - today) - Math.abs(b.day - today))
  }
  const words = q.split(/[ ,/-]+/).filter((w) => w !== '')
  if (words.length === 0 || words.length > 3) return out
  let monthWord: string | undefined
  const nums: number[] = []
  for (const w of words) {
    if (/^\d+$/.test(w)) nums.push(Number(w))
    else if (monthWord === undefined) monthWord = w
    else return out
  }
  if (monthWord === undefined || nums.length > 2) return out
  const day = nums.find((n) => n >= 1 && n <= 32)
  const year = nums.find((n) => n >= 1000)
  const bsToday = dayToBs(today)
  for (const m of monthMatches(monthWord, BS_ALIASES)) {
    const y = year ?? bsToday?.y
    if (y === undefined || !bsInRange(y)) continue
    if (day === undefined) out.push({ kind: 'month', day: bsToDay(y, m, 1), cal: 'bs' })
    else if (day <= bsMonthLength(y, m)) out.push({ kind: 'date', day: bsToDay(y, m, day), cal: 'bs' })
  }
  for (const m of monthMatches(monthWord, AD_ALIASES)) {
    const y = year ?? dayToAd(today).y
    if (y < 1914 || y > 2033) continue
    if (day === undefined) out.push({ kind: 'month', day: adToDay(y, m, 1), cal: 'ad' })
    else if (day <= adMonthLength(y, m)) out.push({ kind: 'date', day: adToDay(y, m, day), cal: 'ad' })
  }
  return out
}

/** Days the search covers: the next 12 months from today, plus the two years before when `past` is on. */
export interface Scope {
  readonly from: number
  readonly to: number
}

/**
 * A rolling year ahead, so in Poush "Dashain" finds the coming one rather than the one that
 * passed. `past` widens it back two years for looking something up. `_primary` is kept for callers.
 */
export function searchScope(today: number, _primary: 'bs' | 'ad', past: boolean): Scope {
  return { from: past ? today - 731 : today, to: today + 365 }
}

/** AD years whose index covers the scope. */
function scopeYears(scope: Scope): number[] {
  const out: number[] = []
  for (let y = dayToAd(scope.from).y; y <= dayToAd(scope.to).y; y++) out.push(y)
  return out
}

/** Upcoming first, then the rest of the scope newest first. */
function upcomingFirst(hits: Hit[], today: number): Hit[] {
  const up = hits.filter((h) => h.day >= today).sort((a, b) => a.day - b.day)
  const past = hits.filter((h) => h.day < today).sort((a, b) => b.day - a.day)
  return [...up, ...past]
}

/** Every day in the scope whose sunrise tithi is one of `want` (a 30-slot mask). */
function tithiDays(want: Uint8Array, scope: Scope): Hit[] {
  const out: Hit[] = []
  for (const y of scopeYears(scope)) {
    const ix = yearIndex(y)
    const lo = Math.max(0, scope.from - ix.first)
    const hi = Math.min(ix.tithis.length - 1, scope.to - ix.first)
    for (let i = lo; i <= hi; i++) {
      const tithi = ix.tithis[i]!
      if (want[tithi] === 1) out.push({ kind: 'tithi', day: ix.first + i, tithi })
    }
  }
  return out
}

/** Days in the scope on one tithi (0-29), upcoming first: the moon dial's results. */
export function daysOnTithi(tithi: number, today: number, scope: Scope): Hit[] {
  const want = new Uint8Array(30)
  want[tithi] = 1
  return upcomingFirst(tithiDays(want, scope), today)
}

/** Occurrences of the matched tithis in the scope, upcoming first. */
function tithiHits(q: string, today: number, scope: Scope, limit: number): Hit[] {
  const wanted = tithiMatches(q)
  if (wanted.length === 0) return []
  const want = new Uint8Array(30)
  for (const w of wanted) want[w] = 1
  return upcomingFirst(tithiDays(want, scope), today).slice(0, limit)
}

/** Events in the scope whose name contains the query, a multi-day event once (its first day); upcoming first. */
function eventHits(q: string, today: number, scope: Scope, limit: number): Hit[] {
  if (q.length < 2) return []
  const out: Hit[] = []
  // Last day seen per multi-day event, so a run of days (a school break) shows once, on its first day.
  const runs = new Map<string, number>()
  for (const y of scopeYears(scope)) {
    for (const { f, text } of yearIndex(y).events) {
      if (f.day < scope.from || f.day > scope.to || !text.includes(q)) continue
      if (f.span === true && f.id !== undefined) {
        const prev = runs.get(f.id)
        runs.set(f.id, f.day)
        if (prev === f.day - 1) continue
      }
      out.push({ kind: 'event', day: f.day, f })
    }
  }
  return upcomingFirst(out, today).slice(0, limit)
}

// Smart queries ---------------------------------------------------------------------------------

const SHUKLA = ['shukla', 'sukla', 'sukal', 'shukal', 'शुक्ल', 'शुक्लपक्ष']
const KRISHNA = ['krishna', 'krisna', 'kirshna', 'कृष्ण', 'कृष्णपक्ष']
const NEXT = ['next', 'upcoming', 'अर्को', 'आउँदो']
const HOLIDAY = ['holiday', 'holidays', 'bida', 'bidaa', 'chutti', 'बिदा', 'छुट्टी']
const FILLER = ['in', 'on', 'of', 'the', 'a', 'मा', 'को']
const WEEKDAY_ALIASES: readonly (readonly string[])[] = [
  ['sunday', 'sun', 'aaitabar', 'aitabar', 'आइतबार', 'आइत'],
  ['monday', 'mon', 'sombar', 'सोमबार', 'सोम'],
  ['tuesday', 'tue', 'tues', 'mangalbar', 'मंगलबार', 'मङ्गलबार', 'मंगल'],
  ['wednesday', 'wed', 'budhabar', 'budhbar', 'बुधबार', 'बुध'],
  ['thursday', 'thu', 'thur', 'thurs', 'bihibar', 'brihaspatibar', 'बिहीबार', 'बिही'],
  ['friday', 'fri', 'sukrabar', 'shukrabar', 'शुक्रबार', 'शुक्र'],
  ['saturday', 'sat', 'sanibar', 'shanibar', 'शनिबार', 'शनि'],
]

/** Words a query can add to a tithi or "holidays": paksha, lunar or BS month, weekday, "next". */
interface Filters {
  readonly paksha?: 0 | 1
  /** BS month index 1 = Baisakh; for tithis it is matched to the patro's lunar month of the same name. */
  readonly month?: number
  readonly weekday?: number
  readonly next: boolean
  readonly holiday: boolean
  /** What is left once the filter words are taken out. */
  readonly rest: string
}

function parseFilters(q: string): Filters {
  let paksha: 0 | 1 | undefined
  let month: number | undefined
  let wd: number | undefined
  let next = false
  let holiday = false
  const rest: string[] = []
  for (const w of q.split(' ')) {
    if (SHUKLA.includes(w)) paksha = 0
    else if (KRISHNA.includes(w)) paksha = 1
    else if (NEXT.includes(w)) next = true
    else if (HOLIDAY.includes(w)) holiday = true
    else if (FILLER.includes(w)) continue
    else if (wd === undefined && WEEKDAY_ALIASES.some((names) => names.includes(w))) wd = WEEKDAY_ALIASES.findIndex((names) => names.includes(w))
    else if (month === undefined && w.length >= 3 && monthMatches(w, BS_ALIASES).length === 1 && !/^\d/.test(w)) month = monthMatches(w, BS_ALIASES)[0]
    else rest.push(w)
  }
  return { paksha, month, weekday: wd, next, holiday, rest: rest.join(' ') }
}

const hasFilters = (f: Filters) => f.paksha !== undefined || f.month !== undefined || f.weekday !== undefined || f.next || f.holiday

/** "shukla ekadashi", "poush purnima", "ekadashi saturday", "next aunsi". */
function smartTithiHits(f: Filters, today: number, scope: Scope): Hit[] | null {
  const wanted = tithiMatches(f.rest)
  if (wanted.length === 0) return null
  const want = new Uint8Array(30)
  for (const w of wanted) if (f.paksha === undefined || (w < 15 ? 0 : 1) === f.paksha || w === 14 || w === 29) want[w] = 1
  // The BS month and the patro's lunar month share names; Baisakh is lunar month 2.
  const lunar = f.month === undefined ? undefined : (f.month % 12) + 1
  const out: Hit[] = []
  for (const y of scopeYears(scope)) {
    const ix = yearIndex(y)
    const lo = Math.max(0, scope.from - ix.first)
    const hi = Math.min(ix.tithis.length - 1, scope.to - ix.first)
    for (let i = lo; i <= hi; i++) {
      const tithi = ix.tithis[i]!
      if (want[tithi] !== 1) continue
      if (lunar !== undefined && ix.months[i] !== lunar) continue
      if (f.weekday !== undefined && weekday(ix.first + i) !== f.weekday) continue
      out.push({ kind: 'tithi', day: ix.first + i, tithi })
    }
  }
  const sorted = upcomingFirst(out, today)
  return f.next ? sorted.filter((h) => h.day >= today).slice(0, 1) : sorted.slice(0, 60)
}

/** "holidays", "holidays in magh", "next holiday", "saturday holidays". */
function holidayHits(f: Filters, today: number, scope: Scope): Hit[] {
  const out: Hit[] = []
  const seen = new Set<number>()
  for (const y of scopeYears(scope)) {
    for (const { f: e, text } of yearIndex(y).events) {
      if (!e.holiday || e.day < scope.from || e.day > scope.to) continue
      if (f.rest !== '' && !text.includes(f.rest)) continue
      if (f.month !== undefined && dayToBs(e.day)?.m !== f.month) continue
      if (f.weekday !== undefined && weekday(e.day) !== f.weekday) continue
      if (seen.has(e.day) && e.span === true) continue
      seen.add(e.day)
      out.push({ kind: 'event', day: e.day, f: e })
    }
  }
  const sorted = upcomingFirst(out, today)
  return f.next ? sorted.filter((h) => h.day >= today).slice(0, 1) : sorted.slice(0, 80)
}

/** "today", "tomorrow", "in 100 days", "10 days ago", "after 3 weeks", "in 6 months", "१० दिनपछि". */
function relativeHit(q: string, today: number): Hit | null {
  const word: Record<string, number> = { today: 0, aaja: 0, aja: 0, 'आज': 0, tomorrow: 1, bholi: 1, 'भोलि': 1, yesterday: -1, hijo: -1, 'हिजो': -1, parsi: 2, 'पर्सि': 2 }
  if (word[q] !== undefined) return { kind: 'date', day: today + word[q]!, cal: 'bs' }
  const m = /^(?:in |after )?(\d{1,5}) ?(day|days|din|दिन|week|weeks|hapta|हप्ता|month|months|mahina|महिना|year|years|barsa|वर्ष)( ?(?:later|after|from now|पछि|pachi))?( ?(?:ago|back|before|अघि|agadi))?$/.exec(q)
  if (m === null) return null
  const n = Number(m[1])
  const unit = m[2]!
  const sign = m[4] !== undefined ? -1 : 1
  if (/^(day|days|din|दिन)$/.test(unit)) return { kind: 'date', day: today + sign * n, cal: 'bs' }
  if (/^(week|weeks|hapta|हप्ता)$/.test(unit)) return { kind: 'date', day: today + sign * n * 7, cal: 'bs' }
  const months = /^(month|months|mahina|महिना)$/.test(unit) ? n : n * 12
  const a = dayToAd(today)
  const total = a.m - 1 + sign * months
  const y = a.y + Math.floor(total / 12)
  const mo = ((total % 12) + 12) % 12 + 1
  if (y < 1914 || y > 2033) return null
  return { kind: 'date', day: adToDay(y, mo, Math.min(a.d, adMonthLength(y, mo))), cal: 'bs' }
}

export interface Results {
  readonly dates: readonly Hit[]
  readonly tithis: readonly Hit[]
  readonly events: readonly Hit[]
  /** Set when the query was understood as a combination ("Shukla Ekadashi", "Holidays in Magh"). */
  readonly smart: boolean
}

export const NO_RESULTS: Results = { dates: [], tithis: [], events: [], smart: false }

export function search(raw: string, today: number, scope: Scope): Results {
  const q = normalize(raw)
  if (q === '') return NO_RESULTS
  const rel = relativeHit(q, today)
  if (rel !== null) return { dates: [rel], tithis: [], events: [], smart: true }
  const f = parseFilters(q)
  if (f.holiday) return { dates: [], tithis: [], events: holidayHits(f, today, scope), smart: true }
  if (hasFilters(f)) {
    const smart = smartTithiHits(f, today, scope)
    if (smart !== null) return { dates: [], tithis: smart, events: f.rest.length >= 3 ? eventHits(q, today, scope, 20) : [], smart: true }
  }
  return { dates: dateHits(q, today), tithis: tithiHits(q, today, scope, 24), events: eventHits(q, today, scope, 60), smart: false }
}

