/**
 * The public MCP server at /mcp/public: Nepali dates, festivals and tithis for any AI agent,
 * without an account. It answers from the app's own calendar code (src/lib), so an agent and the
 * app never disagree. Read-only and without a database, so worker/mcp.ts can run it next to the
 * caller; the main server answers the same path the same way.
 */
import core from '../core/core.json'
import { localSunriseMs, localSunsetMs, NPT_OFFSET_MIN, TITHI_EN } from '../../src/lib/astro'
import { applyBsYears, bsTableVersion, dayToAd, dayToBs, weekday } from '../../src/lib/bs'
import { festivalExplainer } from '../../src/lib/explain'
import { clearFestivalCache, type Festival } from '../../src/lib/festivals'
import { adLabel, bsLabel } from '../../src/lib/format'
import { BS_MONTHS, WEEKDAYS } from '../../src/lib/i18n'
import { eventsForYear, eventsOn, setRemote } from '../../src/lib/remote'
import { dateHits, eventText, normalize } from '../../src/lib/search'
import { patroDate, tithiDays, tithiKey, tithiPhrase } from '../../src/lib/tithiRepeat'
import { tithiSpans } from '../../src/lib/tithiTimes'
import { dayRange, formatBs, nepalToday, parseDay } from './dates'
import { formatAd } from './eventsJson'
import { CORS, errorResponse, HttpError, json, readJson } from './http'
import { createMcpServer } from './mcp-rpc'

export const PUBLIC_MCP_PATH = '/mcp/public'
const MAX_BODY = 64 << 10
const CACHE_BYTES = 4 << 20

const NPT_MS = NPT_OFFSET_MIN * 60_000
/** Published BS years in core/core.json (core/COVERAGE.md). Outside them the calendar is calculated. */
const PUBLISHED = { first: 2067, last: 2083 }
const CALCULATED_NOTE = 'calculated: true means the published calendar for that BS year is not in this data. The official date can differ, usually by a day. Say so when you answer.'
/** Days of one festival season (Ghatasthapana to Kojagrat Purnima) are never further apart than this. */
const SEASON_GAP = 7
const LONGEST_SEASON = 20
const MAX_LIST_DAYS = 400
/** A plain year up to here is Gregorian, later ones Bikram Sambat: 2026-12-30, 2083-09-15. */
const LAST_PLAIN_AD_YEAR = 2034

const TITHI_NAMES = [...TITHI_EN.map((n) => n.toLowerCase()), 'aunsi']

const DATE_FORMS = '"today", "tomorrow", "15 Poush 2083", "Dec 30 2026", "bs:2083-09-15" or "ad:2026-12-30"'
const date = (what: string) => ({ type: 'string', description: `${what}: ${DATE_FORMS}` })
const count = (max: number, usual: number) => ({ type: 'integer', minimum: 1, maximum: max, default: usual, description: 'How many to return' })
const tool = (name: string, title: string, description: string, properties: Record<string, object>, required: string[] = []) => ({
  name, title, description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
})

const TOOLS = [
  tool('get_day', 'Look up a day',
    'One day in Nepal: BS and AD date, weekday, tithi with start and end times, festivals, public holiday or not, Kathmandu sunrise and sunset. Without a date it answers for today.',
    { date: date('Defaults to today in Nepal') }),
  tool('find_festival', 'Find a festival',
    'When a festival or holiday comes next, by name in English or Nepali: Dashain, Tihar, Teej, Holi, Shivaratri, दशैं. A season like Dashain comes back with each of its days. Pass only the name; to look at another year, set after to a date in it.',
    { name: { type: 'string', maxLength: 80, description: 'Festival name, any common spelling' }, after: date('Look from this date, default today'), count: count(10, 2) }, ['name']),
  tool('list_festivals', 'List festivals and holidays',
    `Festivals and public holidays between two dates, at most ${MAX_LIST_DAYS} days apart. For "holidays this month" or "what is the next public holiday".`,
    { from: date('First day, default today'), to: date('Last day, default 30 days after from'), holidays_only: { type: 'boolean', default: false, description: 'Only public holidays' } }),
  tool('find_tithi', 'Find a tithi',
    'The next days on a lunar tithi, such as the next Ekadashi, Purnima or Aunsi.',
    { tithi: { type: 'string', enum: TITHI_NAMES }, paksha: { type: 'string', enum: ['shukla', 'krishna'], description: 'Bright or dark half; leave out for both' }, after: date('Look from this date, default today'), count: count(24, 3) }, ['tithi']),
  tool('convert_date', 'Convert a date', 'Convert a date between Bikram Sambat (BS) and Gregorian (AD).', { date: date('The date') }, ['date']),
]

const INSTRUCTIONS =
  'Purnima is a Nepali calendar: Bikram Sambat (BS) dates, festivals, public holidays and tithis. Use these tools instead of memory for any Nepali date, because festivals move every year. ' +
  'Each result starts with an answer you can use as it is; the other fields hold the details. Give both the BS and the AD date, and pass on any note. Dates are days in Nepal (UTC+05:45).'

/** "2026-12-24T06:51+05:45", to the nearest minute. */
const nepalTime = (ms: number) => `${new Date(Math.round((ms + NPT_MS) / 60_000) * 60_000).toISOString().slice(0, 16)}+05:45`

function isCalculated(day: number): boolean {
  const y = dayToBs(day)?.y ?? 0
  return y < PUBLISHED.first || y > PUBLISHED.last
}

const dates = (day: number) => ({ bs: formatBs(day), ad: formatAd(day), weekday: WEEKDAYS.en[weekday(day)]!, ...(isCalculated(day) && { calculated: true }) })
const named = (f: Festival) => ({ name: f.en, nameNe: f.ne, publicHoliday: f.holiday, ...(f.note && { note: f.note }) })
const withNote = (days: readonly number[]) => (days.some(isCalculated) ? { note: CALCULATED_NOTE } : {})

const bsText = (day: number) => {
  const b = dayToBs(day)!
  return `${b.d} ${BS_MONTHS.en[b.m - 1]} ${b.y} BS`
}
const say = (day: number) => `${WEEKDAYS.en[weekday(day)]}, ${adLabel(day, 'en', true)} (${bsText(day)})`
const away = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago`)
const caution = (day: number) => (isCalculated(day) ? ' This date is calculated; the official one can differ.' : '')

const RELATIVE: Readonly<Record<string, number>> = {
  today: 0, tomorrow: 1, yesterday: -1, aaja: 0, aja: 0, bholi: 1, hijo: -1, आज: 0, भोलि: 1, हिजो: -1,
}

/** The strict forms, plus what people and agents write: "tomorrow", "2083-09-15", "15 Poush 2083". */
function readDay(v: unknown, field: string, today: number, fallback?: number): number {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback
    throw new HttpError(400, `${field} is required: ${DATE_FORMS}`)
  }
  const text = typeof v === 'string' ? normalize(v.slice(0, 60)) : ''
  if (Object.hasOwn(RELATIVE, text)) return today + RELATIVE[text]!
  if (/^(bs|ad):/.test(text)) return parseDay(text, field)
  const plain = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text)
  if (plain !== null) return parseDay(`${Number(plain[1]) <= LAST_PLAIN_AD_YEAR ? 'ad' : 'bs'}:${plain[1]}-${plain[2]}-${plain[3]}`, field)
  let hits = dateHits(text.replace(/\b(bs|b\.s\.|ad|a\.d\.)$/, '').replace(/(\d)(st|nd|rd|th)\b/g, '$1'), today).filter((h) => h.kind === 'date')
  const year = /\b\d{4}\b/.exec(text)
  // "Mar 5 2027" is March, not Marga 2027 BS.
  if (hits.length > 1 && year !== null) hits = hits.filter((h) => h.kind === 'date' && h.cal === (Number(year[0]) <= LAST_PLAIN_AD_YEAR ? 'ad' : 'bs'))
  const { min, max } = dayRange()
  if (hits.length !== 1 || hits[0]!.day < min || hits[0]!.day > max) throw new HttpError(400, `${field}: could not read that as one date. Use ${DATE_FORMS}`)
  return hits[0]!.day
}

function countArg(v: unknown, max: number, fallback: number): number {
  if (v === undefined || v === null) return fallback
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > max) throw new HttpError(400, `count: a whole number from 1 to ${max}`)
  return v
}

const words = (text: string) => normalize(text).replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w !== '')
/** Each festival's words, kept as long as the calendar keeps that year. */
const festivalWords = new WeakMap<Festival, readonly string[]>()
function wordsOf(f: Festival): readonly string[] {
  let w = festivalWords.get(f)
  if (w === undefined) festivalWords.set(f, (w = words(eventText(f))))
  return w
}

/** At most `max` letters added, dropped, changed or swapped with their neighbour. */
function near(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  let before: number[] = []
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1)
      row.push(d)
    }
    before = prev
    prev = row
  }
  return prev[b.length]! <= max
}

const MATCHERS: readonly ((want: string, have: string) => boolean)[] = [
  (want, have) => want === have,
  (want, have) => have.startsWith(want),
  // Short words are too easily one letter from another.
  (want, have) => want.length >= 4 && near(want, have, want.length >= 8 ? 2 : 1),
]

/**
 * Whole words first, then word starts, then near spellings, so "holi" finds Holi and not every
 * "Dashain holiday", "janma" finds Janmashtami and "dashian" finds Dashain.
 */
function matchFestivals(name: string, from: number, to: number): { list: Festival[]; guessed: boolean } {
  const wanted = words(name)
  if (wanted.length === 0) throw new HttpError(400, 'name: a festival name is required')
  for (const [i, matches] of MATCHERS.entries()) {
    const list: Festival[] = []
    for (let y = dayToAd(from).y; y <= dayToAd(to).y; y++) {
      for (const f of eventsForYear(y)) {
        if (f.day >= from && f.day <= to && wanted.every((w) => wordsOf(f).some((h) => matches(w, h)))) list.push(f)
      }
    }
    if (list.length > 0) return { list, guessed: i === 2 }
  }
  return { list: [], guessed: false }
}

/** Splits day-sorted festivals into seasons: Dashain 2084, Dashain 2085. */
function seasons(list: readonly Festival[]): Festival[][] {
  const out: Festival[][] = []
  for (const f of list) {
    const last = out.at(-1)
    if (last !== undefined && f.day - last.at(-1)!.day <= SEASON_GAP) last.push(f)
    else out.push([f])
  }
  return out
}

function saySeason(s: readonly Festival[], today: number): string {
  const [first, last] = [s[0]!, s.at(-1)!]
  if (first.day === last.day) return `${s.map((f) => f.en).join(' and ')}: ${say(first.day)}, ${away(first.day - today)}.${caution(first.day)}`
  const when = first.day <= today ? 'on now' : `starts ${away(first.day - today)}`
  const main = s.find((f) => f.en === 'Vijaya Dashami' || f.en === 'Laxmi Puja')
  return `${first.en} to ${last.en}: ${say(first.day)} to ${say(last.day)}, ${when}.${main ? ` Main day: ${main.en}, ${say(main.day)}.` : ''}${caution(last.day)}`
}

// core.json can correct BS month lengths. Its dates then move, so what was read before is dropped.
applyBsYears(Object.entries(core.bsYears as Record<string, number[]>).map(([year, months]) => ({ year: Number(year), months })))
let table = 0
function useCurrentTable(): number {
  if (table !== bsTableVersion()) {
    table = bsTableVersion()
    clearFestivalCache()
    setRemote([], new Map())
  }
  return table
}

function call(_: undefined, name: string, args: Record<string, unknown>): unknown {
  const today = nepalToday()
  const { min, max } = dayRange()
  switch (name) {
    case 'get_day': {
      const day = readDay(args.date, 'date', today, today)
      const events = eventsOn(day)
      const holiday = events.some((f) => f.holiday)
      const tithi = patroDate(day, 'en').full
      return {
        answer: `${say(day)}. Tithi: ${tithi}.${events.length > 0 ? ` ${events.map((f) => f.en).join(', ')}.` : ''}${holiday ? ' Public holiday.' : ''}${caution(day)}`,
        ...dates(day),
        bsNe: bsLabel(day, 'ne', true),
        daysFromToday: day - today,
        publicHoliday: holiday,
        saturday: weekday(day) === 6,
        tithi: {
          name: tithi, nameNe: patroDate(day, 'ne').full,
          times: tithiSpans(day).map((s) => ({ name: tithiPhrase(s.tithi, 'en'), start: nepalTime(s.start), end: nepalTime(s.end) })),
        },
        festivals: events.map((f) => ({ ...named(f), about: festivalExplainer(f.en)?.summary.en })),
        kathmandu: { sunrise: nepalTime(localSunriseMs(day)), sunset: nepalTime(localSunsetMs(day)) },
        ...withNote([day]),
      }
    }
    case 'find_festival': {
      const query = typeof args.name === 'string' ? args.name.slice(0, 80) : ''
      const after = readDay(args.after, 'after', today, today)
      const n = countArg(args.count, 10, 2)
      // Starts early so a season already under way comes back whole.
      const { list, guessed } = matchFestivals(query, Math.max(min, after - LONGEST_SEASON), max)
      const found = seasons(list).filter((s) => s.at(-1)!.day >= after).slice(0, n)
      if (found.length === 0) return { answer: `No festival called "${query}" was found. Try another spelling, or list_festivals for the dates in question.`, occurrences: [] }
      const about: Record<string, string> = {}
      for (const f of found.flat()) {
        const text = festivalExplainer(f.en)?.summary.en
        if (text !== undefined) about[f.en] = text
      }
      return {
        answer: `${guessed ? `Closest match for "${query}". ` : ''}${saySeason(found[0]!, today)}`,
        occurrences: found.map((s) => ({
          startsInDays: s[0]!.day - today,
          days: s.map((f) => ({ ...named(f), ...dates(f.day) })),
        })),
        about,
        ...withNote(found.flat().map((f) => f.day)),
      }
    }
    case 'list_festivals': {
      const from = readDay(args.from, 'from', today, today)
      const to = readDay(args.to, 'to', today, Math.min(max, from + 30))
      if (to < from) throw new HttpError(400, 'to is before from')
      if (to - from > MAX_LIST_DAYS) throw new HttpError(400, `at most ${MAX_LIST_DAYS} days at a time`)
      const list: Festival[] = []
      for (let y = dayToAd(from).y; y <= dayToAd(to).y; y++) {
        for (const f of eventsForYear(y)) if (f.day >= from && f.day <= to && (args.holidays_only !== true || f.holiday)) list.push(f)
      }
      const off = list.filter((f) => f.holiday)
      const offDays = new Set(off.map((f) => f.day)).size
      return {
        answer: `${say(from)} to ${say(to)}: ${offDays} public holiday${offDays === 1 ? '' : 's'}, not counting Saturdays.${off[0] ? ` First: ${off[0].en}, ${say(off[0].day)}.` : ''}`,
        festivals: list.map((f) => ({ ...named(f), ...dates(f.day) })),
        ...withNote([from, to]),
      }
    }
    case 'find_tithi': {
      const asked = TITHI_NAMES.indexOf(String(args.tithi ?? '').toLowerCase())
      if (asked < 0) throw new HttpError(400, `tithi: one of ${TITHI_NAMES.join(', ')}`)
      const { paksha } = args
      if (paksha !== undefined && paksha !== 'shukla' && paksha !== 'krishna') throw new HttpError(400, 'paksha: shukla or krishna')
      const after = readDay(args.after, 'after', today, today)
      const n = countArg(args.count, 24, 3)
      // 14 is Purnima and 29 Aunsi; the other names come once in each half.
      const tithi = asked === 15 ? 29 : asked === 14 || paksha !== 'krishna' ? asked : asked + 15
      const mode = asked < 14 && paksha === undefined ? 'paksha' : 'month'
      const title = mode === 'paksha' ? TITHI_EN[asked]! : tithiPhrase(tithi, 'en')
      const days = tithiDays({ tithi, month: 1 }, mode, after, n).filter((d) => d <= max)
      return {
        answer: days.length === 0 ? `No ${title} after that date in this calendar.` : `${title}: ${say(days[0]!)}, ${away(days[0]! - today)}.${caution(days[0]!)}`,
        days: days.map((d) => {
          const atSunrise = tithiKey(d).tithi
          const kept = atSunrise === tithi || (mode === 'paksha' && atSunrise === tithi + 15)
          return {
            ...dates(d),
            tithiAtSunrise: patroDate(d, 'en').full,
            // Some tithis start after one sunrise and end before the next.
            ...(!kept && { startsAfterSunrise: 'This tithi has no sunrise of its own; this is the day it begins.' }),
            festivals: eventsOn(d).map((f) => f.en),
          }
        }),
        ...withNote(days),
      }
    }
    default: {
      const day = readDay(args.date, 'date', today)
      return { answer: `${say(day)}.`, ...dates(day), bsNe: bsLabel(day, 'ne', true), daysFromToday: day - today }
    }
  }
}

/**
 * Compiles the code and fills the calendar's year cache while a Worker starts, before anyone waits.
 * Synchronous on purpose: Workers allow no I/O then, and their clock still reads 1970.
 */
export function warmPublicMcp(): void {
  call(undefined, 'find_festival', { name: 'dashain', after: 'bs:2083-01-01' })
  call(undefined, 'find_tithi', { tithi: 'ekadashi', after: 'bs:2083-09-01', count: 24 })
  call(undefined, 'get_day', { date: 'bs:2083-09-09' })
}

const server = createMcpServer<undefined>({
  name: 'purnima', title: 'Purnima Nepali Calendar', instructions: () => INSTRUCTIONS, shared: true, tools: TOOLS, call,
  // The day is in the key, so "today" and "in 10 days" are never yesterday's.
  cache: { maxBytes: CACHE_BYTES, key: () => `${useCurrentTable()}|${nepalToday()}` },
})

/**
 * Answers everything at PUBLIC_MCP_PATH. Every Origin is welcome: there is no login, cookie or
 * private data here for another site to borrow.
 */
export async function fetchPublicMcp(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') {
    // Someone opened the address in a browser: show them how to connect it.
    if (req.method === 'GET' && (req.headers.get('accept') ?? '').includes('text/html')) return new Response(null, { status: 302, headers: { Location: '/#ask' } })
    return json({ error: 'send MCP messages with POST' }, 405, { Allow: 'POST, OPTIONS' })
  }
  try {
    return await server.handle(undefined, req.headers, await readJson(req, MAX_BODY, true))
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e)
    console.error('public mcp:', e)
    return json({ error: 'internal error' }, 500)
  }
}
