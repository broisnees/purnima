import type { TODAY_SCENES } from 'app-moonglobe'
import { useSyncExternalStore } from 'react'
import { Appearance } from 'nitro-ui-renderer'
import { DEFAULT_ORGS } from '../config'
import type { Lang } from '../lib/i18n'
import { applyPalette, setTypeKey, type PaletteId } from '../ui/theme'
import type { IconSet } from '../ui/Icon'
import type { FontId } from '../ui/T'
import { Signal, settingsStore } from './storage'

/** How one kind of label shows in a month cell: its name, a coloured dot, or nothing. */
export type LabelStyle = 'text' | 'dot' | 'none'

/** What each month cell carries besides its date. */
export interface CellPrefs {
  /** The other calendar's date in the corner. */
  readonly other: boolean
  /** Festivals and public holidays from the national calendar. */
  readonly festivals: LabelStyle
  /** Events from organisations I follow (school breaks, office days). */
  readonly orgs: LabelStyle
  readonly tithi: LabelStyle
  /** Name only Purnima and Aunsi instead of every tithi. */
  readonly tithiKeyOnly: boolean
  /** A dot on days with a reminder or a one-off routine item. */
  readonly dots: boolean
  /** Names under the dates on the whole month too; without it they show closer in and the month has icons. */
  readonly names: boolean
}

/**
 * Cleaner than the old grid: a festival or holiday is what people look for, so it keeps its name.
 * Organisation events often run for weeks (a winter break) and printed the same truncated word
 * across whole rows, so they become a dot in the organisation's colour; the red number already
 * says it is a day off. Tithis name only Purnima and Aunsi, the two most people plan around.
 */
export const DEFAULT_CELLS: CellPrefs = {
  other: true, festivals: 'text', orgs: 'dot', tithi: 'text', tithiKeyOnly: true, dots: true, names: false,
}

export type CalView = 'grid' | 'timeline' | 'lunar' | 'day' | 'minimal'

/** How the Timeline draws each day. */
export interface TimelinePrefs {
  /** Which side the date tile sits on. */
  readonly side: 'left' | 'right'
  /** Comfortable spacing, or more days on screen. */
  readonly density: 'comfortable' | 'compact'
  /** The date in a filled tile, or bare. */
  readonly tile: boolean
  /** Larger type for the whole timeline; rows grow with it, nothing clips. */
  readonly large: boolean
  /** The other calendar's date on the second line. */
  readonly other: boolean
  readonly tithi: boolean
  readonly paksha: boolean
  /** Festivals and public holidays. */
  readonly festivals: boolean
  /** Events from organisations I follow. */
  readonly orgs: boolean
  /** My reminders and routine items. */
  readonly items: boolean
  /** Only days with something on them (today always shows). */
  readonly busyOnly: boolean
}

export const DEFAULT_TIMELINE: TimelinePrefs = {
  side: 'left', density: 'comfortable', tile: true, large: false, other: true, tithi: true, paksha: true,
  festivals: true, orgs: true, items: true, busyOnly: false,
}

export interface Settings {
  /** The first open's choices are made. */
  readonly onboarded: boolean
  readonly lang: Lang
  readonly theme: 'system' | 'light' | 'dark'
  /** Colour theme: the accent and a tinted header, for light and dark alike. */
  readonly palette: PaletteId
  /** Wear the colours of the day's occasion (Dashain, Christmas) while it lasts. */
  readonly occasionTheme: boolean
  /** An occasion I picked to keep wearing whatever the date; empty follows the calendar. */
  readonly occasionPick: string
  /** Text family and body size in points (16 is the design size). */
  readonly font: FontId
  /** Font for Nepali (Devanagari) text; 'same' uses `font`. */
  readonly fontNe: FontId | 'same'
  readonly textSize: number
  readonly iconSet: IconSet
  /** Icon size in percent of the drawn size. */
  readonly iconSize: number
  /** Which calendar the month grid follows. */
  readonly primary: 'bs' | 'ad'
  /** First day of the week, 0 Sunday to 6 Saturday. Sunday is Nepal's week. */
  readonly weekStart: number
  /** Weekly days off, 0 Sunday to 6 Saturday, drawn in the holiday red. Saturday in Nepal. */
  readonly weekend: readonly number[]
  /** An organisation slug whose published week overrides the two above; empty for my own choice. */
  readonly weekFrom: string
  /** What the Calendar tab shows when the app opens: just today, or the month grid. */
  /** The calendar's mode; the app reopens on the last one used. */
  readonly calView: CalView
  /** How close the month grid is: the whole month, five columns or three. */
  readonly gridZoom: 0 | 1 | 2
  readonly cells: CellPrefs
  readonly timeline: TimelinePrefs
  /** Android: today's BS day as a status bar icon, in Devanagari or Latin digits. */
  readonly dayBadge: 'off' | 'nepali' | 'latin'
  /** Festival and season touches that move (snow, lamps). Off for anyone sensitive to motion. */
  readonly celebrate: boolean
  /** A notification the evening before: off, public holidays only, or every festival. */
  readonly holidayAlerts: 'off' | 'holidays' | 'all'
  /** Routine items on the calendar (timeline, grid dots, day card). The Routine tab always has them. */
  readonly showRoutines: boolean
  /** The Routine tab and its buttons. Null until someone chooses: shown once there is a routine. */
  readonly routineTab: boolean | null
  /** Tithi timings and the panchang open under the day, or folded into one row. */
  readonly dayDetails: boolean
  /** Days before today drawn faded on the month grid and the timeline. */
  readonly fadePast: boolean
  /** The Today screensaver's design, the last one swiped to. */
  readonly todayDesign: (typeof TODAY_SCENES)[number]
  /** The moon screensaver: turn with the phone, or stay upright or sideways. */
  readonly saverTurn: 'auto' | 'portrait' | 'landscape'
  /** Time, Nepali date and tithi beside the screensaver's moon. */
  readonly saverClock: boolean
}

const DEFAULTS: Settings = {
  onboarded: false,
  lang: 'en', theme: 'system', palette: 'classic', occasionTheme: true, occasionPick: '', font: 'dm-sans', fontNe: 'same', textSize: 16, iconSet: 'tabler', iconSize: 90, primary: 'bs', weekStart: 0, weekend: [0, 6], weekFrom: DEFAULT_ORGS[0] ?? '',
  calView: 'grid', gridZoom: 0, cells: DEFAULT_CELLS, timeline: DEFAULT_TIMELINE, dayBadge: 'off', celebrate: true, holidayAlerts: 'holidays', showRoutines: true, routineTab: null, dayDetails: false, fadePast: true, todayDesign: 'arc', saverTurn: 'auto', saverClock: true,
}

function load(): Settings {
  try {
    const raw = settingsStore.getString('v1')
    if (!raw) return DEFAULTS
    const stored = JSON.parse(raw) as { -readonly [K in keyof Settings]?: Settings[K] }
    // An install from before the welcome has made its choices already.
    stored.onboarded ??= true
    // The grid became the first view for new installs; an install that never chose keeps the Day view.
    stored.calView ??= 'day'
    // Nepal's weekend is Saturday and Sunday. Installs still on the old Saturday-only default move
    // over once; a weekend someone picked themselves is kept.
    if (settingsStore.getBoolean('satSun') !== true) {
      if (stored.weekend?.length === 1 && stored.weekend[0] === 6) stored.weekend = [0, 6]
      settingsStore.set('satSun', true)
      settingsStore.set('v1', JSON.stringify({ ...DEFAULTS, ...stored }))
    }
    // The old separate "open on Today" choice became the Day mode.
    const legacy = stored as { openOn?: string }
    if (legacy.openOn !== undefined) {
      if (legacy.openOn === 'today') stored.calView = 'day'
      delete legacy.openOn
      settingsStore.set('v1', JSON.stringify({ ...DEFAULTS, ...stored }))
    }
    // A font that is no longer bundled (Poppins) falls back to the default.
    if ((stored.font as string | undefined) === 'poppins') stored.font = 'dm-sans'
    return { ...DEFAULTS, ...stored, cells: { ...DEFAULT_CELLS, ...stored.cells }, timeline: { ...DEFAULT_TIMELINE, ...stored.timeline } }
  } catch {
    return DEFAULTS
  }
}

let settings = load()
const signal = new Signal()

export function getSettings(): Settings {
  return settings
}

export function updateSettings(patch: Partial<Settings>) {
  const next = { ...settings, ...patch }
  if (patch.theme !== undefined && patch.theme !== settings.theme) applyTheme(patch.theme)
  if (patch.palette !== undefined && patch.palette !== settings.palette) applyPalette(patch.palette)
  if ((patch.font !== undefined && patch.font !== settings.font) || (patch.fontNe !== undefined && patch.fontNe !== settings.fontNe) || (patch.textSize !== undefined && patch.textSize !== settings.textSize)
    || (patch.iconSet !== undefined && patch.iconSet !== settings.iconSet) || (patch.iconSize !== undefined && patch.iconSize !== settings.iconSize)) {
    applyTypography(`${next.font}+${next.fontNe}`, next.textSize, next.iconSet, next.iconSize)
  }
  settings = next
  settingsStore.set('v1', JSON.stringify(next))
  signal.emit()
}

export function updateCells(patch: Partial<CellPrefs>) {
  updateSettings({ cells: { ...settings.cells, ...patch } })
}

export function updateTimeline(patch: Partial<TimelinePrefs>) {
  updateSettings({ timeline: { ...settings.timeline, ...patch } })
}

/** Re-keys list-heavy views so recycled rows pick up a new font, text size, icon set or icon size. */
export function applyTypography(font: string, size: number, icons: IconSet, iconSize: number) {
  setTypeKey(`${font}:${size}:${icons}:${iconSize}`)
}

export function applyTheme(theme: Settings['theme']) {
  Appearance.setColorScheme(theme === 'system' ? 'auto' : theme)
}

/** For stores derived from settings (the resolved week). */
export const subscribeSettings = signal.subscribe

export function useSettings(): Settings {
  useSyncExternalStore(signal.subscribe, signal.getVersion)
  return settings
}
