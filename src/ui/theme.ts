/**
 * T3 Code mobile's default theme (zinc neutrals, blue accent), the same tokens Burrow uses on
 * Android: a chrome-colored header above a rounded content sheet, grouped cards and 56 pt rows.
 */

import { createContext, useContext, useSyncExternalStore } from 'react'
import { Appearance } from 'nitro-ui-renderer'

export interface Theme {
  readonly dark: boolean
  readonly screen: string
  /** Header and tab bar behind the rounded content sheet. */
  readonly chrome: string
  readonly selected: string
  readonly card: string
  readonly groupedCard: string
  readonly foreground: string
  readonly secondary: string
  readonly muted: string
  readonly icon: string
  readonly iconMuted: string
  readonly border: string
  readonly separator: string
  readonly primary: string
  readonly onPrimary: string
  readonly primaryText: string
  readonly primarySoft: string
  readonly danger: string
  readonly dangerSoft: string
  readonly warning: string
  readonly warningSoft: string
  readonly success: string
  readonly successSoft: string
  /** A switch that is off: darker than `selected`, so its shape reads at a glance. */
  readonly toggleOff: string
  readonly holiday: string
  readonly scrim: string
}

const BASE_LIGHT: Theme = {
  dark: false,
  screen: '#fcfcfc',
  chrome: '#f1f1f2',
  selected: '#e2e2e5',
  card: '#ffffff',
  groupedCard: '#f4f4f5',
  foreground: '#27272a',
  secondary: '#5b5b65',
  muted: '#71717b',
  icon: '#27272a',
  iconMuted: '#5b5b65',
  border: '#e4e4e7',
  separator: '#e4e4e78c',
  primary: '#1b4ed8',
  onPrimary: '#ffffff',
  primaryText: '#1b4ed8',
  primarySoft: '#e0e6f7',
  danger: '#c10007',
  dangerSoft: '#fcebec',
  warning: '#bb4d00',
  warningSoft: '#fcf4e8',
  success: '#00803c',
  successSoft: '#e6f4ea',
  toggleOff: '#b9b9c1',
  holiday: '#d4183d',
  scrim: '#00000052',
}

// Dark mode in soft layers: a near-black sheet, a lifted header and cards, and greys light enough to read.
const BASE_DARK: Theme = {
  dark: true,
  screen: '#0e0e10',
  chrome: '#18181b',
  selected: '#2a2a2e',
  card: '#17171a',
  groupedCard: '#1d1d20',
  foreground: '#f4f4f5',
  secondary: '#b6b6be',
  muted: '#93939b',
  icon: '#f4f4f5',
  iconMuted: '#aaaab2',
  border: '#27272b',
  separator: '#2e2e338c',
  primary: '#3b6ff2',
  onPrimary: '#ffffff',
  primaryText: '#7aa0f7',
  primarySoft: '#14203d',
  danger: '#ff6467',
  dangerSoft: '#301214',
  warning: '#ffb900',
  warningSoft: '#312108',
  success: '#4ade80',
  successSoft: '#0d2618',
  toggleOff: '#55555c',
  holiday: '#ff6b7f',
  scrim: '#000000a6',
}

export type PaletteId = 'classic' | 'nepal' | 'himalaya' | 'gurans' | 'sayapatri' | 'chitwan' | 'dusk' | 'midnight'

export interface Palette {
  readonly id: PaletteId
  readonly name: { readonly en: string; readonly ne: string }
  /** Two colours for the picker swatch. */
  readonly swatch: readonly [string, string]
  readonly light: Partial<Theme>
  readonly dark: Partial<Theme>
}

const accent = (primary: string, text: string, soft: string): Partial<Theme> => ({ primary, primaryText: text, primarySoft: soft })

/** Colour themes. Each one recolours only the accent; the header and neutrals stay. */
export const PALETTES: readonly Palette[] = [
  { id: 'classic', name: { en: 'Classic', ne: 'क्लासिक' }, swatch: ['#1b4ed8', '#7aa0f7'], light: {}, dark: {} },
  {
    id: 'nepal', name: { en: 'Nepal', ne: 'नेपाल' }, swatch: ['#dc143c', '#003893'],
    light: accent('#c8102e', '#b00e28', '#fbe7ea'),
    dark: accent('#dc143c', '#ff7088', '#3a1119'),
  },
  {
    id: 'himalaya', name: { en: 'Himalaya', ne: 'हिमालय' }, swatch: ['#0e7490', '#bfe8f2'],
    light: accent('#0e7490', '#0b6680', '#e0f1f6'),
    dark: accent('#1b93b3', '#66cbe5', '#0c2730'),
  },
  {
    id: 'gurans', name: { en: 'Lali Gurans', ne: 'लालीगुराँस' }, swatch: ['#be185d', '#f9a8d4'],
    light: accent('#be185d', '#a8154f', '#fce7f0'),
    dark: accent('#db2777', '#f590bd', '#37111f'),
  },
  {
    id: 'sayapatri', name: { en: 'Sayapatri', ne: 'सयपत्री' }, swatch: ['#ea580c', '#fbbf24'],
    light: accent('#c2410c', '#a8380a', '#fdeee3'),
    dark: accent('#ea580c', '#fdba74', '#33190a'),
  },
  {
    id: 'chitwan', name: { en: 'Chitwan', ne: 'चितवन' }, swatch: ['#15803d', '#86efac'],
    light: accent('#15803d', '#116b33', '#e2f3e7'),
    dark: accent('#16a34a', '#5fe08f', '#0d2618'),
  },
  {
    id: 'dusk', name: { en: 'Dusk', ne: 'साँझ' }, swatch: ['#4f46e5', '#c4b5fd'],
    light: accent('#4f46e5', '#4338ca', '#e9e8fc'),
    dark: accent('#6366f1', '#a5b4fc', '#1c1c3c'),
  },
  {
    id: 'midnight', name: { en: 'Midnight', ne: 'मध्यरात' }, swatch: ['#000000', '#3b6ff2'],
    light: {},
    dark: { screen: '#000000', chrome: '#0b0b0c', card: '#0e0e10', groupedCard: '#121214', selected: '#232326', border: '#1c1c1f', separator: '#2323268c' },
  },
]

/** Live token objects. Screens and list rows read these; a palette change rewrites them in place. */
export const LIGHT: Theme = { ...BASE_LIGHT }
export const DARK: Theme = { ...BASE_DARK }
let lightSnap: Theme = { ...LIGHT }
let darkSnap: Theme = { ...DARK }
let paletteId: PaletteId = 'classic'
let version = 0

export function currentPalette(): PaletteId {
  return paletteId
}

/** An occasion's accent laid over the palette while it lasts (Dashain red, Christmas green). */
let overlay: { light: Partial<Theme>; dark: Partial<Theme> } | null = null
let overlayKey = ''

function rebuild() {
  const p = PALETTES.find((x) => x.id === paletteId) ?? PALETTES[0]!
  Object.assign(LIGHT, BASE_LIGHT, p.light, overlay?.light)
  Object.assign(DARK, BASE_DARK, p.dark, overlay?.dark)
  // Fresh objects for hooks: the React Compiler caches on identity, so a token object changed in
  // place would leave memoized views in the old colours.
  lightSnap = { ...LIGHT }
  darkSnap = { ...DARK }
  version += 1
  for (const l of [...listeners]) l()
}

export function applyPalette(id: PaletteId) {
  paletteId = (PALETTES.find((x) => x.id === id) ?? PALETTES[0]!).id
  rebuild()
}

/** `key` names the overlay so an unchanged one is a no-op; null clears it. */
export function applyAccentOverlay(key: string, light: readonly [string, string, string] | null, dark: readonly [string, string, string] | null) {
  if (key === overlayKey) return
  overlayKey = key
  overlay = light === null || dark === null ? null : {
    light: { primary: light[0], primaryText: light[1], primarySoft: light[2] },
    dark: { primary: dark[0], primaryText: dark[1], primarySoft: dark[2] },
  }
  rebuild()
}

let typeKey = ''

/** Text size or font changed: re-render theme readers and give list-heavy views a new key. */
export function setTypeKey(key: string) {
  if (key === typeKey) return
  typeKey = key
  version += 1
  for (const l of [...listeners]) l()
}

/** Changes whenever the palette, an occasion or the type recolours or resizes things; key list-heavy views on it. */
export function themeKey(): string {
  return `${paletteId}:${overlayKey}:${typeKey}`
}

let current: 'light' | 'dark' | undefined
const listeners = new Set<() => void>()
let subscription: { remove(): void } | undefined

function scheme(): 'light' | 'dark' {
  if (current === undefined) current = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light'
  return current
}

/** Snapshot: the scheme and the palette version, so a palette change re-renders too. */
function read(): string {
  return `${scheme()}:${version}`
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  subscription ??= Appearance.addOnColorSchemeChangedListener((scheme) => {
    const next = scheme === 'dark' ? 'dark' : 'light'
    if (next === current) return
    current = next
    for (const l of [...listeners]) l()
  })
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The theme key as a subscription: changes with the scheme, palette, occasion accent, font, size
 * or icon set. Key a subtree on it to remount recycled rows. Reading `themeKey()` during render
 * does not work: the React Compiler treats a module read as a constant.
 */
export function useThemeKey(): string {
  return useSyncExternalStore(subscribe, read)
}

/** A screen that paints its own backdrop (the moon's night sky) pins its subtree to one theme. */
export const ThemeOverride = createContext<Theme | null>(null)

/** The theme for the scheme the app currently shows (system, or the user's override). */
export function useTheme(): Theme {
  const snap = useSyncExternalStore(subscribe, read)
  const forced = useContext(ThemeOverride)
  return forced ?? (snap.startsWith('dark') ? darkSnap : lightSnap)
}

export function currentTheme(): Theme {
  return scheme() === 'dark' ? darkSnap : lightSnap
}

/** Grouped card corner radius and row height (T3 mobile's Android shape tokens). */
export const RADIUS = { group: 24, card: 20, pill: 999, cell: 14 } as const
export const ROW = 60

/** One of my mark colours as text or an icon: lighter on the dark theme, where the full colour is hard to read. */
export function inkOf(color: string, dark: boolean): string {
  if (!dark) return color
  const n = parseInt(color.slice(1, 7), 16)
  const up = (v: number) => Math.round(v + (255 - v) * 0.38)
  return `#${((up(n >> 16) << 16) | (up((n >> 8) & 255) << 8) | up(n & 255)).toString(16).padStart(6, '0')}`
}
