/**
 * The public MCP server at POST /mcp/public: Nepali dates, festivals and tithis for any AI agent,
 * without an account. It answers from the app's own calendar code (src/lib), so an agent and the
 * app never disagree. Read-only, and it never touches the database.
 */
import { localSunriseMs, localSunsetMs, NPT_OFFSET_MIN, TITHI_EN } from '../../src/lib/astro'
import { bsTableVersion, dayToAd, dayToBs, weekday } from '../../src/lib/bs'
import { festivalExplainer } from '../../src/lib/explain'
import { clearFestivalCache, type Festival } from '../../src/lib/festivals'
import { adLabel, bsLabel } from '../../src/lib/format'
import { WEEKDAYS } from '../../src/lib/i18n'
import { eventsForYear, eventsOn, setRemote } from '../../src/lib/remote'
import { eventText, normalize } from '../../src/lib/search'
import { patroDate, tithiDays, tithiKey, tithiPhrase } from '../../src/lib/tithiRepeat'
import { tithiSpans } from '../../src/lib/tithiTimes'
import { dayRange, formatBs, parseDay } from './dates'
import { formatAd } from './eventsJson'
import { HttpError } from './http'
import { createMcpServer } from './mcp-rpc'

const DAY_MS = 86_400_000
const NPT_MS = NPT_OFFSET_MIN * 60_000
/** Published BS years in core/core.json (core/COVERAGE.md). Outside them the calendar is calculated. */
const PUBLISHED = { first: 2067, last: 2083 }
const CALCULATED_NOTE =
  'Entries with calculated: true are in a BS year whose published calendar is not in this data. The official date can differ, usually by a day. Say so when you answer.'
/** Days of one festival season (Ghatasthapana to Kojagrat Purnima) are never further apart than this. */
const SEASON_GAP = 7
const LONGEST_SEASON = 20
const MAX_LIST_DAYS = 400

const TITHI_NAMES = [...TITHI_EN.map((n) => n.toLowerCase()), 'aunsi']

const DATE = { type: 'string', description: '"bs:YYYY-MM-DD" (Bikram Sambat, months 1 Baishakh to 12 Chaitra) or "ad:YYYY-MM-DD" (Gregorian). Defaults to today in Nepal.' }
const count = (max: number, usual: number) => ({ type: 'integer', minimum: 1, maximum: max, description: `How many to return (default ${usual})` })
const tool = (name: string, title: string, description: string, properties: Record<string, object>, required: string[] = []) => ({
  name, title, description,
  inputSchema: { type: 'object', properties, required },
  annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
})

const TOOLS = [
  tool('get_day', 'Look up a day',
    'Everything about one day in Nepal: BS and AD date, weekday, tithi with its start and end times, festivals, whether it is a public holiday, and sunrise and sunset in Kathmandu. Without a date it answers for today, so use it for "what is today\'s Nepali date" or "what is today\'s tithi".',
    { date: DATE }),
  tool('find_festival', 'Find a festival',
    'When a festival or holiday falls next, by name in English or Nepali: "Dashain", "Tihar", "Teej", "Holi", "Shivaratri", "दशैं". A season such as Dashain comes back as one occurrence with each of its days. Pass only the name, without words like "next" or a year; use after to look from another date.',
    { name: { type: 'string', maxLength: 80, description: 'Festival name' }, after: DATE, count: count(10, 2) }, ['name']),
  tool('list_festivals', 'List festivals and holidays',
    `Festivals, observances and public holidays between two dates, at most ${MAX_LIST_DAYS} days apart. Use it for "holidays this month" or "is there a long weekend in Kartik".`,
    { from: DATE, to: { ...DATE, description: 'Last day, same format. Defaults to 30 days after from.' }, holidays_only: { type: 'boolean', description: 'Only public holidays' } }),
  tool('find_tithi', 'Find a tithi',
    'The next days on a lunar tithi, for example the next Ekadashi, Purnima or Aunsi. Dates follow the tithi at sunrise in Kathmandu.',
    { tithi: { type: 'string', enum: TITHI_NAMES }, paksha: { type: 'string', enum: ['shukla', 'krishna'], description: 'Bright or dark half. Leave out for both. Not used for purnima and aunsi.' }, after: DATE, count: count(24, 3) }, ['tithi']),
  tool('convert_date', 'Convert a date', 'Convert a date between Bikram Sambat (BS) and Gregorian (AD).', { date: DATE }, ['date']),
]

const INSTRUCTIONS =
  'Purnima is a Nepali calendar: Bikram Sambat dates, festivals, public holidays and tithis. Use these tools instead of memory for any Nepali date, because festivals move every year. ' +
  'Give people both the BS and the AD date. Dates are Nepal days (UTC+05:45). When a result has a note, pass it on.'

/** Today in Nepal, wherever the server runs. */
export const nepalToday = (now = Date.now()) => Math.floor((now + NPT_MS) / DAY_MS)

/** "2026-12-24T06:51+05:45", to the nearest minute. */
const nepalTime = (ms: number) => `${new Date(Math.round((ms + NPT_MS) / 60_000) * 60_000).toISOString().slice(0, 16)}+05:45`

function isCalculated(day: number): boolean {
  const y = dayToBs(day)?.y ?? 0
  return y < PUBLISHED.first || y > PUBLISHED.last
}

function describe(day: number, today: number) {
  return {
    bs: formatBs(day), ad: formatAd(day), weekday: WEEKDAYS.en[weekday(day)]!,
    text: `${bsLabel(day, 'en', true)} BS, ${adLabel(day, 'en', true)}`,
    daysFromToday: day - today,
    ...(isCalculated(day) && { calculated: true }),
  }
}

const named = (f: Festival) => ({ name: f.en, nameNe: f.ne, publicHoliday: f.holiday, ...(f.note && { note: f.note }) })
const withNote = (days: readonly number[]) => (days.some(isCalculated) ? { note: CALCULATED_NOTE } : {})

const optionalDay = (v: unknown, field: string, fallback: number) => (v === undefined || v === null || v === '' ? fallback : parseDay(v, field))

function countArg(v: unknown, max: number, fallback: number): number {
  if (v === undefined || v === null) return fallback
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > max) throw new HttpError(400, `count: a whole number from 1 to ${max}`)
  return v
}

const words = (text: string) => normalize(text).replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w !== '')

/**
 * Whole words first, then word starts, so "holi" finds Holi and not every "Dashain holiday", while
 * "janma" still finds Janmashtami.
 */
function matchFestivals(name: string, from: number, to: number): Festival[] {
  const wanted = words(name)
  if (wanted.length === 0) throw new HttpError(400, 'name: a festival name is required')
  const exact: Festival[] = []
  const starts: Festival[] = []
  for (let y = dayToAd(from).y; y <= dayToAd(to).y; y++) {
    for (const f of eventsForYear(y)) {
      if (f.day < from || f.day > to) continue
      const have = words(eventText(f))
      if (wanted.every((w) => have.includes(w))) exact.push(f)
      else if (exact.length === 0 && wanted.every((w) => have.some((h) => h.startsWith(w)))) starts.push(f)
    }
  }
  return exact.length > 0 ? exact : starts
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

let table = bsTableVersion()

function call(_: undefined, name: string, args: Record<string, unknown>): unknown {
  // core.json can correct BS month lengths after this module loaded; its dates then move too.
  if (table !== bsTableVersion()) {
    table = bsTableVersion()
    clearFestivalCache()
    setRemote([], new Map())
  }
  const today = nepalToday()
  const { min, max } = dayRange()
  switch (name) {
    case 'get_day': {
      const day = optionalDay(args.date, 'date', today)
      const events = eventsOn(day)
      const lunar = patroDate(day, 'en')
      return {
        ...describe(day, today),
        textNe: bsLabel(day, 'ne', true),
        tithi: {
          name: lunar.full, nameNe: patroDate(day, 'ne').full,
          times: tithiSpans(day).map((s) => ({ name: tithiPhrase(s.tithi, 'en'), start: nepalTime(s.start), end: nepalTime(s.end) })),
        },
        publicHoliday: events.some((f) => f.holiday),
        saturday: weekday(day) === 6,
        festivals: events.map((f) => ({ ...named(f), about: festivalExplainer(f.en)?.summary.en })),
        kathmandu: { sunrise: nepalTime(localSunriseMs(day)), sunset: nepalTime(localSunsetMs(day)) },
        ...withNote([day]),
      }
    }
    case 'find_festival': {
      const query = typeof args.name === 'string' ? args.name.slice(0, 80) : ''
      const after = optionalDay(args.after, 'after', today)
      const n = countArg(args.count, 10, 2)
      // Starts early so a season already under way comes back whole.
      const found = seasons(matchFestivals(query, Math.max(min, after - LONGEST_SEASON), max)).filter((s) => s.at(-1)!.day >= after).slice(0, n)
      if (found.length === 0) return { query, occurrences: [], hint: 'Nothing by that name. Try another spelling, or list_festivals for the dates in question.' }
      const about: Record<string, string> = {}
      for (const f of found.flat()) {
        const text = festivalExplainer(f.en)?.summary.en
        if (text !== undefined) about[f.en] = text
      }
      return {
        query,
        occurrences: found.map((s) => ({
          first: describe(s[0]!.day, today),
          last: describe(s.at(-1)!.day, today),
          days: s.map((f) => ({ ...named(f), ...describe(f.day, today) })),
        })),
        about,
        ...withNote(found.flat().map((f) => f.day)),
      }
    }
    case 'list_festivals': {
      const from = optionalDay(args.from, 'from', today)
      const to = optionalDay(args.to, 'to', Math.min(max, from + 30))
      if (to < from) throw new HttpError(400, 'to is before from')
      if (to - from > MAX_LIST_DAYS) throw new HttpError(400, `at most ${MAX_LIST_DAYS} days at a time`)
      const list: Festival[] = []
      for (let y = dayToAd(from).y; y <= dayToAd(to).y; y++) {
        for (const f of eventsForYear(y)) if (f.day >= from && f.day <= to && (args.holidays_only !== true || f.holiday)) list.push(f)
      }
      return {
        from: describe(from, today), to: describe(to, today),
        festivals: list.map((f) => ({ ...named(f), ...describe(f.day, today) })),
        weekend: 'Saturday is the weekly holiday and is not listed.',
        ...withNote([from, to]),
      }
    }
    case 'find_tithi': {
      const asked = TITHI_NAMES.indexOf(String(args.tithi ?? '').toLowerCase())
      if (asked < 0) throw new HttpError(400, `tithi: one of ${TITHI_NAMES.join(', ')}`)
      const { paksha } = args
      if (paksha !== undefined && paksha !== 'shukla' && paksha !== 'krishna') throw new HttpError(400, 'paksha: shukla or krishna')
      const after = optionalDay(args.after, 'after', today)
      const n = countArg(args.count, 24, 3)
      // 14 is Purnima and 29 Aunsi; the other names come once in each half.
      const tithi = asked === 15 ? 29 : asked === 14 || paksha !== 'krishna' ? asked : asked + 15
      const mode = asked < 14 && paksha === undefined ? 'paksha' : 'month'
      const days = tithiDays({ tithi, month: 1 }, mode, after, n).filter((d) => d <= max)
      return {
        tithi: mode === 'paksha' ? TITHI_EN[asked] : tithiPhrase(tithi, 'en'),
        days: days.map((d) => {
          const atSunrise = tithiKey(d).tithi
          const kept = atSunrise === tithi || (mode === 'paksha' && atSunrise === tithi + 15)
          return {
            ...describe(d, today),
            tithiAtSunrise: patroDate(d, 'en').full,
            // Some tithis start after one sunrise and end before the next.
            ...(!kept && { startsAfterSunrise: 'This tithi has no sunrise of its own; this is the day it begins.' }),
            festivals: eventsOn(d).map((f) => f.en),
          }
        }),
        ...withNote(days),
      }
    }
    case 'convert_date': {
      const day = parseDay(args.date, 'date')
      return { ...describe(day, today), textNe: bsLabel(day, 'ne', true), ...withNote([day]) }
    }
    default:
      throw new HttpError(404, `unknown tool "${name}"`)
  }
}

export const publicMcp = createMcpServer<undefined>({ name: 'Purnima Nepali Calendar', instructions: () => INSTRUCTIONS, tools: TOOLS, call })
