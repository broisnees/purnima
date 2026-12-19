/**
 * Quick-add parser: "call mom tomorrow 7pm", "standup every weekday 10:15", "पानी हाल्ने २ घण्टामा".
 * Returns the title with the time words removed, the first fire time, and a repeat rule.
 * Pure and synchronous, so it can run on every keystroke for the live preview (< 0.1 ms).
 */

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthlyAd' | 'monthlyBs' | 'yearlyAd' | 'yearlyBs' | 'monthlyTithi' | 'yearlyTithi' | 'pakshaTithi'

export interface Parsed {
  readonly title: string
  /** Local epoch ms, or null when the text names no time. */
  readonly at: number | null
  readonly repeat: Repeat
}

const DEV = '०१२३४५६७८९'
function asciiDigits(s: string): string {
  let out = ''
  for (const ch of s) {
    const i = DEV.indexOf(ch)
    out += i >= 0 ? String(i) : ch
  }
  return out
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const WEEKDAYS_NE = ['आइत', 'सोम', 'मंगल', 'बुध', 'बिहि', 'शुक्र', 'शनि']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

interface Match {
  re: RegExp
  apply: (m: RegExpExecArray, s: State) => void
}

interface State {
  now: Date
  /** Days from today, or an absolute date. */
  dayOffset: number | null
  date: { y: number; m: number; d: number } | null
  hour: number | null
  minute: number
  /** Relative offset in minutes ("in 10m"). */
  relMin: number | null
  repeat: Repeat
  weekday: number | null
}

const wd = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)'
const mon = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'

function setTime(s: State, h: number, m: number, mer: string | undefined) {
  let hour = h
  const ap = mer?.toLowerCase()
  if (ap === 'pm' || ap === 'p') { if (hour < 12) hour += 12 }
  else if (ap === 'am' || ap === 'a') { if (hour === 12) hour = 0 }
  else if (hour >= 1 && hour <= 6) {
    // "at 5" without am/pm usually means the afternoon in reminders.
    hour += 12
  }
  if (hour > 23 || m > 59) return
  s.hour = hour
  s.minute = m
}

const RULES: Match[] = [
  // Repeats
  { re: /\b(?:every\s*day|daily)\b|हरेक\s*दिन|दैनिक/iu, apply: (_, s) => { s.repeat = 'daily' } },
  { re: new RegExp(`\\bevery\\s+${wd}\\b`, 'i'), apply: (m, s) => { s.repeat = 'weekly'; s.weekday = WEEKDAYS.indexOf(m[1]!.slice(0, 3).toLowerCase()) } },
  { re: /\b(?:every\s*week|weekly)\b|हरेक\s*हप्ता/iu, apply: (_, s) => { s.repeat = 'weekly' } },
  { re: /\b(?:every\s*month|monthly)\b|हरेक\s*महिना/iu, apply: (_, s) => { s.repeat = 'monthlyBs' } },
  { re: /\b(?:every\s*year|yearly|annually)\b|हरेक\s*वर्ष/iu, apply: (_, s) => { s.repeat = 'yearlyBs' } },
  // Relative offsets
  { re: /\bin\s+(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)\b/i, apply: (m, s) => {
    const n = parseFloat(m[1]!)
    const u = m[2]!.toLowerCase()[0]
    s.relMin = Math.round(u === 'm' ? n : u === 'h' ? n * 60 : n * 1440)
  } },
  { re: /(\d+)\s*(मिनेट|घण्टा|घन्टा|दिन)\s*(मा|पछि)/u, apply: (m, s) => {
    const n = parseInt(m[1]!, 10)
    s.relMin = m[2] === 'मिनेट' ? n : m[2] === 'दिन' ? n * 1440 : n * 60
  } },
  { re: /\bin\s+(an?|half\s+an?)\s+(hour|minute)\b/i, apply: (m, s) => {
    const half = m[1]!.toLowerCase().startsWith('half')
    s.relMin = m[2]!.toLowerCase() === 'hour' ? (half ? 30 : 60) : 1
  } },
  // Days
  { re: /\b(day after tomorrow)\b|पर्सि/iu, apply: (_, s) => { s.dayOffset = 2 } },
  { re: /\b(tomorrow|tmrw|tmr)\b|भोलि/iu, apply: (_, s) => { s.dayOffset = 1 } },
  { re: /\btonight\b|आज\s*राति/iu, apply: (_, s) => { s.dayOffset = 0; if (s.hour === null) s.hour = 20 } },
  { re: /\btoday\b|आज/iu, apply: (_, s) => { s.dayOffset = 0 } },
  { re: new RegExp(`\\b(?:on\\s+|next\\s+)?${wd}\\b`, 'i'), apply: (m, s) => {
    if (s.repeat === 'weekly' && s.weekday !== null) return
    const target = WEEKDAYS.indexOf(m[1]!.slice(0, 3).toLowerCase())
    const diff = (target - s.now.getDay() + 7) % 7
    s.dayOffset = diff === 0 ? 7 : diff
  } },
  { re: new RegExp(`(${WEEKDAYS_NE.join('|')}|बिही)\\s*(बार|बारे)`, 'u'), apply: (m, s) => {
    const target = m[1] === 'बिही' ? 4 : WEEKDAYS_NE.indexOf(m[1]!)
    const diff = (target - s.now.getDay() + 7) % 7
    s.dayOffset = diff === 0 ? 7 : diff
  } },
  { re: /\bnext\s+week\b|अर्को\s*हप्ता/iu, apply: (_, s) => { s.dayOffset = 7 } },
  // Absolute dates: "dec 25", "25 dec", "25/12", "2026-12-25"
  { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, apply: (m, s) => { s.date = { y: +m[1]!, m: +m[2]!, d: +m[3]! } } },
  { re: new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), apply: (m, s) => {
    s.date = { y: 0, m: MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1, d: +m[2]! }
  } },
  { re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${mon}\\b`, 'i'), apply: (m, s) => {
    s.date = { y: 0, m: MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1, d: +m[1]! }
  } },
  { re: /\b(\d{1,2})\/(\d{1,2})\b/, apply: (m, s) => { s.date = { y: 0, m: +m[2]!, d: +m[1]! } } },
  // Times
  { re: /\b(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm|a|p)?\b/i, apply: (m, s) => setTime(s, +m[1]!, +m[2]!, m[3]) },
  { re: /\b(?:at\s+)?(\d{1,2})\s*(am|pm)\b/i, apply: (m, s) => setTime(s, +m[1]!, 0, m[2]) },
  { re: /\bat\s+(\d{1,2})\b/i, apply: (m, s) => setTime(s, +m[1]!, 0, undefined) },
  { re: /(\d{1,2})(?::(\d{2}))?\s*बजे/u, apply: (m, s) => setTime(s, +m[1]!, m[2] ? +m[2] : 0, undefined) },
  { re: /\bnoon\b|मध्यान्ह/iu, apply: (_, s) => { s.hour = 12; s.minute = 0 } },
  { re: /\bmidnight\b/i, apply: (_, s) => { s.hour = 0; s.minute = 0; if (s.dayOffset === null) s.dayOffset = 1 } },
  { re: /\b(?:in the\s+)?morning\b|बिहान/iu, apply: (_, s) => { if (s.hour === null) s.hour = 9; else if (s.hour >= 12 && s.hour < 18) s.hour -= 12 } },
  { re: /\b(?:in the\s+)?afternoon\b|दिउँसो/iu, apply: (_, s) => { if (s.hour === null) s.hour = 14 } },
  { re: /\b(?:in the\s+)?evening\b|बेलुका|साँझ/iu, apply: (_, s) => { if (s.hour === null) s.hour = 18 } },
]

const FILLER = /\s+(?:at|on|by|in|for)\s*$/i

export function parseQuickAdd(input: string, now: Date = new Date()): Parsed {
  let text = asciiDigits(input)
  const s: State = { now, dayOffset: null, date: null, hour: null, minute: 0, relMin: null, repeat: 'none', weekday: null }
  for (const rule of RULES) {
    const m = rule.re.exec(text)
    if (m === null) continue
    rule.apply(m, s)
    text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)
  }
  let title = text.replace(/\s{2,}/g, ' ').trim()
  while (FILLER.test(title)) title = title.replace(FILLER, '').trim()
  title = title.replace(/^(?:remind me to|remind me|to)\s+/i, '').replace(/^(\p{Ll})/u, (c) => c.toUpperCase())
  if (title === '') title = input.trim()

  let at: number | null = null
  if (s.relMin !== null) {
    at = now.getTime() + s.relMin * 60000
  } else if (s.dayOffset !== null || s.date !== null || s.hour !== null || s.weekday !== null) {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    if (s.date !== null) {
      const y = s.date.y || now.getFullYear()
      base.setFullYear(y, s.date.m - 1, s.date.d)
      if (s.date.y === 0 && base.getTime() + 86400000 <= now.getTime()) base.setFullYear(y + 1)
    } else if (s.weekday !== null && s.dayOffset === null) {
      base.setDate(base.getDate() + ((s.weekday - now.getDay() + 7) % 7))
    } else if (s.dayOffset !== null) {
      base.setDate(base.getDate() + s.dayOffset)
    }
    base.setHours(s.hour ?? 9, s.hour === null ? 0 : s.minute, 0, 0)
    // A bare time that already passed today means tomorrow (or next week for a weekly repeat).
    if (base.getTime() <= now.getTime() && s.date === null && (s.dayOffset === null || s.dayOffset === 0)) {
      base.setDate(base.getDate() + (s.repeat === 'weekly' ? 7 : 1))
    }
    at = base.getTime()
  } else if (s.repeat !== 'none') {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0)
    if (base.getTime() <= now.getTime()) base.setDate(base.getDate() + 1)
    at = base.getTime()
  }
  // A Gregorian date ("25 dec") repeats on the Gregorian calendar.
  const repeat = s.date !== null && s.repeat === 'yearlyBs' ? 'yearlyAd' : s.date !== null && s.repeat === 'monthlyBs' ? 'monthlyAd' : s.repeat
  return { title, at, repeat }
}
