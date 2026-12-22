import { Text, type FontAsset } from 'nitro-ui-renderer'
import type { ComponentProps } from 'react'
import regular from '../assets/fonts/DMSans-Regular.ttf'
import medium from '../assets/fonts/DMSans-Medium.ttf'
import semibold from '../assets/fonts/DMSans-SemiBold.ttf'
import bold from '../assets/fonts/DMSans-Bold.ttf'
import muktaRegular from '../assets/fonts/Mukta-Regular.ttf'
import muktaMedium from '../assets/fonts/Mukta-Medium.ttf'
import muktaSemibold from '../assets/fonts/Mukta-SemiBold.ttf'
import muktaBold from '../assets/fonts/Mukta-Bold.ttf'
import hindRegular from '../assets/fonts/Hind-Regular.ttf'
import hindMedium from '../assets/fonts/Hind-Medium.ttf'
import hindSemiBold from '../assets/fonts/Hind-SemiBold.ttf'
import hindBold from '../assets/fonts/Hind-Bold.ttf'
import martelRegular from '../assets/fonts/MartelSans-Regular.ttf'
import martelSemiBold from '../assets/fonts/MartelSans-SemiBold.ttf'
import martelBold from '../assets/fonts/MartelSans-Bold.ttf'
import lailaRegular from '../assets/fonts/Laila-Regular.ttf'
import lailaMedium from '../assets/fonts/Laila-Medium.ttf'
import lailaSemiBold from '../assets/fonts/Laila-SemiBold.ttf'
import lailaBold from '../assets/fonts/Laila-Bold.ttf'
import karmaRegular from '../assets/fonts/Karma-Regular.ttf'
import karmaMedium from '../assets/fonts/Karma-Medium.ttf'
import karmaSemiBold from '../assets/fonts/Karma-SemiBold.ttf'
import karmaBold from '../assets/fonts/Karma-Bold.ttf'
import biryaniRegular from '../assets/fonts/Biryani-Regular.ttf'
import biryaniSemiBold from '../assets/fonts/Biryani-SemiBold.ttf'
import biryaniBold from '../assets/fonts/Biryani-Bold.ttf'
import yantramanavRegular from '../assets/fonts/Yantramanav-Regular.ttf'
import yantramanavMedium from '../assets/fonts/Yantramanav-Medium.ttf'
import yantramanavBold from '../assets/fonts/Yantramanav-Bold.ttf'
import kalamRegular from '../assets/fonts/Kalam-Regular.ttf'
import kalamBold from '../assets/fonts/Kalam-Bold.ttf'
import annapurnaRegular from '../assets/fonts/AnnapurnaSIL-Regular.ttf'
import annapurnaBold from '../assets/fonts/AnnapurnaSIL-Bold.ttf'
import khulaRegular from '../assets/fonts/Khula-Regular.ttf'
import khulaSemiBold from '../assets/fonts/Khula-SemiBold.ttf'
import khulaBold from '../assets/fonts/Khula-Bold.ttf'
import amikoRegular from '../assets/fonts/Amiko-Regular.ttf'
import amikoSemiBold from '../assets/fonts/Amiko-SemiBold.ttf'
import amikoBold from '../assets/fonts/Amiko-Bold.ttf'
import tiroRegular from '../assets/fonts/TiroDevanagariHindi-Regular.ttf'
import rozhaRegular from '../assets/fonts/RozhaOne-Regular.ttf'
import saralaRegular from '../assets/fonts/Sarala-Regular.ttf'
import saralaBold from '../assets/fonts/Sarala-Bold.ttf'
import kadwaRegular from '../assets/fonts/Kadwa-Regular.ttf'
import kadwaBold from '../assets/fonts/Kadwa-Bold.ttf'
import suraRegular from '../assets/fonts/Sura-Regular.ttf'
import suraBold from '../assets/fonts/Sura-Bold.ttf'
import amitaRegular from '../assets/fonts/Amita-Regular.ttf'
import amitaBold from '../assets/fonts/Amita-Bold.ttf'
import aryaRegular from '../assets/fonts/Arya-Regular.ttf'
import aryaBold from '../assets/fonts/Arya-Bold.ttf'
import halantRegular from '../assets/fonts/Halant-Regular.ttf'
import halantSemiBold from '../assets/fonts/Halant-SemiBold.ttf'
import halantBold from '../assets/fonts/Halant-Bold.ttf'
import { createContext, useContext } from 'react'
import { useTheme } from './theme'

export type Weight = 'regular' | 'medium' | 'semibold' | 'bold'

export type FontId = 'dm-sans' | 'mukta' | 'hind' | 'martel' | 'laila' | 'karma' | 'biryani' | 'yantramanav' | 'kalam' | 'annapurna' | 'khula' | 'amiko'
  | 'tiro' | 'rozha' | 'sarala' | 'kadwa' | 'sura' | 'amita' | 'arya' | 'halant' | 'system'

/** Bundled families (OFL). All but DM Sans carry their own Devanagari with true Nepali digits (Poppins was dropped:
 * its Nepali digits are drawn as Latin ones). `system` uses the phone's font. */
const FAMILIES: Record<Exclude<FontId, 'system'>, Record<Weight, FontAsset>> = {
  'dm-sans': { regular, medium, semibold, bold },
  mukta: { regular: muktaRegular, medium: muktaMedium, semibold: muktaSemibold, bold: muktaBold },
  hind: { regular: hindRegular, medium: hindMedium, semibold: hindSemiBold, bold: hindBold },
  martel: { regular: martelRegular, medium: martelRegular, semibold: martelSemiBold, bold: martelBold },
  laila: { regular: lailaRegular, medium: lailaMedium, semibold: lailaSemiBold, bold: lailaBold },
  karma: { regular: karmaRegular, medium: karmaMedium, semibold: karmaSemiBold, bold: karmaBold },
  biryani: { regular: biryaniRegular, medium: biryaniRegular, semibold: biryaniSemiBold, bold: biryaniBold },
  yantramanav: { regular: yantramanavRegular, medium: yantramanavMedium, semibold: yantramanavBold, bold: yantramanavBold },
  kalam: { regular: kalamRegular, medium: kalamRegular, semibold: kalamBold, bold: kalamBold },
  annapurna: { regular: annapurnaRegular, medium: annapurnaRegular, semibold: annapurnaBold, bold: annapurnaBold },
  khula: { regular: khulaRegular, medium: khulaRegular, semibold: khulaSemiBold, bold: khulaBold },
  amiko: { regular: amikoRegular, medium: amikoRegular, semibold: amikoSemiBold, bold: amikoBold },
  tiro: { regular: tiroRegular, medium: tiroRegular, semibold: tiroRegular, bold: tiroRegular },
  rozha: { regular: rozhaRegular, medium: rozhaRegular, semibold: rozhaRegular, bold: rozhaRegular },
  sarala: { regular: saralaRegular, medium: saralaRegular, semibold: saralaBold, bold: saralaBold },
  kadwa: { regular: kadwaRegular, medium: kadwaRegular, semibold: kadwaBold, bold: kadwaBold },
  sura: { regular: suraRegular, medium: suraRegular, semibold: suraBold, bold: suraBold },
  amita: { regular: amitaRegular, medium: amitaRegular, semibold: amitaBold, bold: amitaBold },
  arya: { regular: aryaRegular, medium: aryaRegular, semibold: aryaBold, bold: aryaBold },
  halant: { regular: halantRegular, medium: halantRegular, semibold: halantSemiBold, bold: halantBold },
}

/** The bundled file behind a family, for native views that draw their own text; none for the phone's font. */
export function fontFile(family: FontId, weight: Weight): string | undefined {
  return family === 'system' ? undefined : (FAMILIES[family] ?? FAMILIES['dm-sans'])[weight]
}

export const FONT_NAMES: Record<FontId, string> = {
  'dm-sans': 'DM Sans', mukta: 'Mukta', hind: 'Hind', martel: 'Martel Sans', laila: 'Laila', karma: 'Karma',
  biryani: 'Biryani', yantramanav: 'Yantramanav', kalam: 'Kalam', annapurna: 'Annapurna SIL', khula: 'Khula', amiko: 'Amiko',
  tiro: 'Tiro Devanagari', rozha: 'Rozha One', sarala: 'Sarala', kadwa: 'Kadwa', sura: 'Sura', amita: 'Amita', arya: 'Arya', halant: 'Halant', system: 'System',
}

/** Display order in the font sheet, by style group. */
export const FONT_GROUPS: readonly { readonly key: 'sans' | 'serif' | 'display'; readonly fonts: readonly FontId[] }[] = [
  { key: 'sans', fonts: ['dm-sans', 'mukta', 'hind', 'yantramanav', 'khula', 'martel', 'biryani', 'amiko', 'sarala', 'arya', 'system'] },
  { key: 'serif', fonts: ['tiro', 'laila', 'karma', 'kadwa', 'sura', 'halant', 'annapurna'] },
  { key: 'display', fonts: ['rozha', 'amita', 'kalam'] },
]
export const FONT_ORDER: readonly FontId[] = FONT_GROUPS.flatMap((g) => g.fonts)

/** Body size in points (16 is the design size); every size in the scale follows it. */
export const BODY_SIZES = [13, 14, 15, 16, 17, 18, 19, 20, 22] as const

/** The chosen family and size, provided at the app root. A context (not a module variable) so the
 * React Compiler sees the change and re-renders every label. */
export const TypeContext = createContext<{ readonly family: FontId; readonly familyNe: FontId; readonly scale: number; /** The phone's own font scale, which Android multiplies into every label. */ readonly system: number }>({ family: 'dm-sans', familyNe: 'dm-sans', scale: 1, system: 1 })

/** Any Devanagari letter or digit. */
const DEVANAGARI = /[\u0900-\u097F]/

/** True when the label's text has Devanagari in it. */
function hasDevanagari(children: unknown): boolean {
  if (typeof children === 'string') return DEVANAGARI.test(children)
  if (Array.isArray(children)) return children.some((c) => typeof c === 'string' && DEVANAGARI.test(c))
  return false
}

/** The type scale at a 16 pt body. Nothing people read is under 12 pt, so older eyes manage without the text size slider. */
export const SIZE = { micro: 12, caption: 13, footnote: 14, sm: 15, body: 16, headline: 19, title: 23, large: 28, display: 34 } as const
export type Size = keyof typeof SIZE

type Props = Omit<ComponentProps<typeof Text>, 'font' | 'fontWeight' | 'fontSize'> & {
  size?: Size | number
  weight?: Weight
  /** A family for this text alone (the font picker shows each name in its own face). */
  family?: FontId
  /** The most this label may grow, app and phone text size together. For labels in a fixed space (tab bar). */
  maxScale?: number
}

/** Labels that set their own right padding keep it; `paddingRight` would win over the shorthands. */
function hasOwnPadding(layout: unknown): boolean {
  return typeof layout === 'object' && layout !== null && ('padding' in layout || 'paddingHorizontal' in layout || 'paddingRight' in layout || 'paddingEnd' in layout)
}

/** Text in the chosen family (DM Sans by default), scaled to the chosen size, in the theme's foreground unless a colour is given. Devanagari falls back to the system's Noto Sans Devanagari. */
export function T({ size = 'body', weight = 'regular', color, family: own, maxScale, ...rest }: Props) {
  const { family, familyNe, scale: chosen, system } = useContext(TypeContext)
  const scale = maxScale === undefined ? chosen : Math.min(chosen, maxScale / system)
  const base = typeof size === 'number' ? size : SIZE[size]
  const fontSize = scale === 1 ? base : Math.round(base * scale * 2) / 2
  // A label with Devanagari in it takes the Nepali font (every Nepali choice has Latin too); the rest the main one.
  const f = own ?? (familyNe !== family && hasDevanagari(rest.children) ? familyNe : family)
  // NitroUI 0.6.1 measures a label in whole pixels, then turns that into points and back, which can lose
  // the last pixel: "Day" came out as "D...". Half a point of room keeps it whole.
  const plain = rest as ComponentProps<typeof Text>
  const label = hasOwnPadding(rest.layout) ? plain : { ...plain, layout: { paddingRight: 0.5, ...(rest.layout as object | undefined) } }
  const props = f === 'system'
    ? { ...label, fontWeight: weight, fontSize }
    : { ...label, font: (FAMILIES[f] ?? FAMILIES['dm-sans'])[weight], fontSize }
  // Only text without a colour subscribes to the theme; the month grid passes colours everywhere.
  return color !== undefined ? <Text {...props} color={color} /> : <ThemedText {...props} />
}

function ThemedText(props: ComponentProps<typeof Text>) {
  const t = useTheme()
  return <Text {...props} color={t.foreground} />
}
