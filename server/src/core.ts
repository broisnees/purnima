/**
 * The core calendar is data, not a dashboard feature. It lives in `core/core.json`, changes through
 * a reviewed commit, and is loaded on start. No token, not even the super token, can write it.
 */
import { readFileSync, existsSync } from 'node:fs'
import type { BsYearRow, TithiRow, WireEvent } from '../../shared/api'
import { applyBsYears, bsMaxYear, BS_MIN_YEAR } from '../../src/lib/bs'
import { parseDay } from './dates'
import { HttpError } from './http'
import { parseEvent } from './validate'

export interface CoreData {
  readonly bsYears: readonly BsYearRow[]
  readonly tithis: readonly TithiRow[]
  readonly events: readonly WireEvent[]
}

export const EMPTY_CORE: CoreData = { bsYears: [], tithis: [], events: [] }
/** Resolved on use: the Worker bundles core.json and never reads it from disk. */
export const corePath = () => new URL('../core/core.json', import.meta.url).pathname

const ID = /^[a-z0-9][a-z0-9-]{1,60}$/

/** Validates the whole file and reports every problem at once. Applies its BS years as a side effect. */
export function parseCore(raw: unknown): CoreData {
  const errors: string[] = []
  const at = (where: string, fn: () => void) => {
    try {
      fn()
    } catch (e) {
      errors.push(`${where}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('core.json must be an object')
  const f = raw as Record<string, unknown>
  for (const k of Object.keys(f)) if (!['$comment', 'bsYears', 'tithis', 'events'].includes(k)) errors.push(`unknown key "${k}"`)

  const bsYears: BsYearRow[] = []
  const years = (f.bsYears ?? {}) as Record<string, unknown>
  for (const y of Object.keys(years).sort()) {
    at(`bsYears.${y}`, () => {
      const year = Number(y)
      const months = years[y]
      if (!/^\d{4}$/.test(y) || year < BS_MIN_YEAR) throw new Error(`not a BS year from ${BS_MIN_YEAR}`)
      if (!Array.isArray(months) || months.length !== 12 || !months.every((m) => Number.isInteger(m) && m >= 29 && m <= 32)) {
        throw new Error('needs 12 whole numbers from 29 to 32')
      }
      const total = (months as number[]).reduce((a, b) => a + b, 0)
      if (total < 365 || total > 366) throw new Error(`a BS year has 365 or 366 days, not ${total}`)
      if (year > bsMaxYear() + 1) throw new Error(`years must be contiguous; the table ends at ${bsMaxYear()}`)
      bsYears.push({ year, months: months as number[] })
      applyBsYears(bsYears)
    })
  }

  const tithis: TithiRow[] = []
  const t = (f.tithis ?? {}) as Record<string, unknown>
  for (const date of Object.keys(t)) {
    at(`tithis.${date}`, () => {
      const v = t[date]
      if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 29) throw new Error('tithi must be a whole number from 0 to 29')
      tithis.push({ day: parseDay(date, 'date'), tithi: v as number })
    })
  }
  tithis.sort((a, b) => a.day - b.day)

  const events: WireEvent[] = []
  const seen = new Set<string>()
  if (!Array.isArray(f.events ?? [])) errors.push('events must be a list')
  for (const [i, e] of ((f.events ?? []) as unknown[]).entries()) {
    at(`events[${i}]`, () => {
      if (typeof e !== 'object' || e === null) throw new Error('must be an object')
      const { id, ...rest } = e as Record<string, unknown>
      if (typeof id !== 'string' || !ID.test(id)) throw new Error('id must be lowercase letters, digits and dashes')
      if (seen.has(id)) throw new Error(`id "${id}" is used twice`)
      seen.add(id)
      events.push({ id: `core.${id}`, ...parseEvent(rest, true) })
    })
  }

  if (errors.length > 0) throw new HttpError(500, `core.json has ${errors.length} problem(s):\n  ${errors.join('\n  ')}`)
  return { bsYears, tithis, events }
}

export function loadCore(path = corePath()): CoreData {
  if (!existsSync(path)) return EMPTY_CORE
  return parseCore(JSON.parse(readFileSync(path, 'utf8')))
}

// `bun src/core.ts` checks the file, for CI and before a commit.
if (import.meta.main) {
  try {
    const c = loadCore(process.argv[2] ?? corePath())
    console.log(`core.json ok: ${c.events.length} events, ${c.bsYears.length} BS year corrections, ${c.tithis.length} tithi corrections`)
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  }
}
