import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Image, View } from 'nitro-ui-renderer'
import { AppIcons } from 'app-appicons'
import Ink from '../assets/launcher/Ink.png'
import Porcelain from '../assets/launcher/Porcelain.png'
import Midnight from '../assets/launcher/Midnight.png'
import Orbit from '../assets/launcher/Orbit.png'
import Cobalt from '../assets/launcher/Cobalt.png'
import Vermilion from '../assets/launcher/Vermilion.png'
import Shell from '../assets/launcher/Shell.png'
import Dawn from '../assets/launcher/Dawn.png'
import Lagoon from '../assets/launcher/Lagoon.png'
import Day from '../assets/launcher/Day.png'
import DayL from '../assets/launcher/DayL.png'
import DayS from '../assets/launcher/DayS.png'
import DaySL from '../assets/launcher/DaySL.png'
import DayM from '../assets/launcher/DayM.png'
import DayML from '../assets/launcher/DayML.png'
import DayWhite from '../assets/launcher/DayWhite.png'
import DayWhiteL from '../assets/launcher/DayWhiteL.png'
import GroundW from '../assets/launcher/GroundW.png'
import GroundN from '../assets/launcher/GroundN.png'
import GroundC from '../assets/launcher/GroundC.png'
import GroundB from '../assets/launcher/GroundB.png'
import GroundG from '../assets/launcher/GroundG.png'
import GroundY from '../assets/launcher/GroundY.png'
import GroundP from '../assets/launcher/GroundP.png'
import { dayToBs } from '../lib/bs'
import { useToday } from '../state/today'
import { tr, type Lang } from '../lib/i18n'
import { Section, Segmented, Separator } from './components'
import { isIOS } from './feedback'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme } from './theme'
import { showToast } from './toast'

const choices = Object.entries({ Ink, Porcelain, Midnight, Orbit, Cobalt, Vermilion, Shell, Dawn, Lagoon })

/**
 * The Today icon's looks: a ground and the day's number in Nepali or English digits. The id is the
 * native style; English digits add an L to it. scripts/day-looks.py draws the images and the icons.
 */
const LOOKS = [
  { id: '', label: 'iconFontRound', ground: GroundW, ne: Day, en: DayL },
  { id: 'S', label: 'iconFontClassic', ground: GroundW, ne: DayS, en: DaySL },
  { id: 'M', label: 'iconFontClean', ground: GroundW, ne: DayM, en: DayML },
  { id: 'N', label: 'iconNight', ground: GroundN, ne: DayWhite, en: DayWhiteL },
  { id: 'C', label: 'iconCrimson', ground: GroundC, ne: DayWhite, en: DayWhiteL },
  { id: 'B', label: 'iconBlue', ground: GroundB, ne: DayWhite, en: DayWhiteL },
  { id: 'G', label: 'iconForest', ground: GroundG, ne: DayWhite, en: DayWhiteL },
  { id: 'Y', label: 'iconMarigold', ground: GroundY, ne: Day, en: DayL },
  { id: 'P', label: 'iconFullMoon', ground: GroundP, ne: Day, en: DayL, scale: 0.78 },
] as const
const nameOf = (id: string, english: boolean) => (id === '' && !english ? 'Today' : `Today:${id}${english ? 'L' : ''}`)
const SIZE = 62

export function AppIconPicker({ lang }: { lang: Lang }) {
  const icons = useMemo(() => new AppIcons(), [])
  const [selected, setSelected] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    void icons.currentIcon().then(setSelected).catch(() => showToast(tr('iconFailed', lang)))
  }, [icons, lang])

  async function choose(name: string) {
    if (pending || selected === name) return
    setPending(true)
    try {
      if (await icons.selectIcon(name)) {
        setSelected(name)
        // Android closes the app if its icon changes while open, so the switch waits until I leave.
        if (!isIOS()) showToast(tr('iconOnLeave', lang), undefined, 'info')
      }
      else showToast(tr('iconFailed', lang))
    } catch {
      showToast(tr('iconFailed', lang))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      {/* Android only: iOS asks before every icon change, so it can't turn over at midnight. */}
      {!isIOS() && <TodayLooks lang={lang} selected={selected} disabled={pending} onPick={(name) => void choose(name)} />}
      <Section title={tr('appIcon', lang)}>
        <Grid items={choices} render={([name, image]) => (
          <Choice key={name} label={name} active={selected === name} disabled={pending} onPress={() => void choose(name)}>
            <Image image={image} resizeMode="contain" layout={{ width: SIZE, height: SIZE }} />
          </Choice>
        )} />
      </Section>
    </>
  )
}

/** Three to a row. */
function Grid<Item>({ items, render }: { items: readonly Item[]; render: (item: Item) => ReactNode }) {
  return (
    <View layout={{ paddingVertical: 18, gap: 16 }}>
      {Array.from({ length: Math.ceil(items.length / 3) }, (_, i) => (
        <View key={i} layout={{ flexDirection: 'row' }}>{items.slice(i * 3, i * 3 + 3).map(render)}</View>
      ))}
    </View>
  )
}

function Choice({ label, active, disabled, onPress, children }: { label: string; active: boolean; disabled: boolean; onPress: () => void; children: ReactNode }) {
  const theme = useTheme()
  return (
    <Pressable haptic="selection" onPress={onPress} disabled={disabled || active} layout={{ flex: 1, alignItems: 'center', gap: 5 }}>
      <View layout={{ padding: 4, borderWidth: 2 }} style={{ cornerRadius: 21, borderColor: active ? theme.foreground : theme.card }}>
        {children}
      </View>
      <T size="footnote" weight={active ? 'bold' : 'medium'} color={active ? theme.foreground : theme.secondary}>
        {active ? '✓ ' + label : label}
      </T>
    </Pressable>
  )
}

/** The icon that shows today's date: digits and look. Digits apply at once when Today is already the icon. */
function TodayLooks({ lang, selected, disabled, onPick }: { lang: Lang; selected: string; disabled: boolean; onPick: (name: string) => void }) {
  const on = selected.startsWith('Today')
  const [digits, setDigits] = useState<'ne' | 'en'>('ne')
  const english = on ? selected.endsWith('L') : digits === 'en'
  const current = on ? selected.slice(6).replace('L', '') : null
  const day = dayToBs(useToday())?.d ?? 1
  return (
    <Section title={tr('todayIcon', lang)} footer={tr('todayIconHint', lang)}>
      <View layout={{ padding: 8 }}>
        <Segmented options={[{ value: 'ne', label: 'नेपाली  १२' }, { value: 'en', label: 'English  12' }] as const}
          value={english ? 'en' : 'ne'}
          onChange={(v) => {
            setDigits(v)
            if (current !== null) onPick(nameOf(current, v === 'en'))
          }} />
      </View>
      <Separator />
      <Grid items={LOOKS} render={(look) => (
        <Choice key={look.id} label={tr(look.label, lang)} active={current === look.id} disabled={disabled} onPress={() => onPick(nameOf(look.id, english))}>
          <DayThumb ground={look.ground} sprite={english ? look.en : look.ne} day={day} scale={'scale' in look ? look.scale : 1} />
        </Choice>
      )} />
    </Section>
  )
}

/** One look as the launcher shows it today: its ground under a window onto the 32 numbers (8 by 4). */
function DayThumb({ ground, sprite, day, scale }: { ground: typeof Day; sprite: typeof Day; day: number; scale: number }) {
  const n = day - 1
  const cell = SIZE * scale
  const inset = (SIZE - cell) / 2
  return (
    <View layout={{ width: SIZE, height: SIZE }}>
      <Image image={ground} resizeMode="contain" layout={{ width: SIZE, height: SIZE }} />
      <View layout={{ position: 'absolute', left: inset, top: inset, width: cell, height: cell, overflow: 'hidden' }}>
        <Image image={sprite} resizeMode="stretch" layout={{ position: 'absolute', left: -(n % 8) * cell, top: -Math.floor(n / 8) * cell, width: cell * 8, height: cell * 4 }} />
      </View>
    </View>
  )
}
