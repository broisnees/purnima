/** The Today screensaver's five designs, and the picture of one with today's number in it. */

import { useContext } from 'react'
import { TodayLight, type TODAY_LOOKS, type TODAY_SCENES } from 'app-moonglobe'
import type { ViewProps } from 'nitro-ui-renderer'
import { dayToAd, dayToBs } from '../lib/bs'
import { digits, type StringKey } from '../lib/i18n'
import { useSettings } from '../state/settings'
import { useToday } from '../state/today'
import { TypeContext, fontFile, type FontId } from './T'

export interface TodayDesign {
  readonly scene: (typeof TODAY_SCENES)[number]
  readonly name: StringKey
  readonly look: (typeof TODAY_LOOKS)[number]
  readonly tint: string
  /** The number's face; the app's own without one. */
  readonly face?: FontId
}

/** In swipe order. */
export const DESIGNS: readonly TodayDesign[] = [
  { scene: 'arc', name: 'todayArc', look: 'molten', tint: '#f2704c' },
  { scene: 'strings', name: 'todayStrings', look: 'electric', tint: '#4c8dff' },
  { scene: 'aurora', name: 'todayAurora', look: 'clear', tint: '#3fd6a0', face: 'tiro' },
  { scene: 'drops', name: 'todayDrops', look: 'molten', tint: '#a06bff' },
  { scene: 'calm', name: 'todayCalm', look: 'clear', tint: '#c9d0e4', face: 'tiro' },
]

export function TodayFace({ design, layout, onTurn }: { design: TodayDesign; layout: ViewProps['layout']; onTurn?: (second: boolean) => void }) {
  const { family, familyNe } = useContext(TypeContext)
  const { lang, primary } = useSettings()
  const day = useToday()
  const bs = dayToBs(day)
  const ad = dayToAd(day)
  // The number melts from the main calendar's day into the other one's and back.
  const first = digits(primary === 'bs' && bs !== null ? bs.d : ad.d, lang)
  const second = bs === null ? '' : digits(primary === 'bs' ? ad.d : bs.d, lang)
  return (
    <TodayLight isUserInteractionEnabled={false} layout={layout} scene={design.scene} look={design.look} tint={design.tint}
      font={fontFile(design.face ?? (lang === 'ne' ? familyNe : family), 'semibold')} first={first} second={second !== first ? second : ''} onTurn={onTurn} />
  )
}
