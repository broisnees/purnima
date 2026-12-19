import { useEffect, useMemo, useState } from 'react'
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
import Today from '../assets/launcher/TodaySprite.png'
import TodayL from '../assets/launcher/TodaySprite-L.png'
import TodayS from '../assets/launcher/TodaySprite-S.png'
import TodaySL from '../assets/launcher/TodaySprite-SL.png'
import TodayM from '../assets/launcher/TodaySprite-M.png'
import TodayML from '../assets/launcher/TodaySprite-ML.png'
import { dayToBs } from '../lib/bs'
import { useToday } from '../state/today'
import { tr, type Lang } from '../lib/i18n'
import { Section, Segmented, Separator } from './components'
import { isIOS } from './feedback'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme } from './theme'
import { showToast } from './toast'

// Today shows the day's BS date and turns over at midnight; Android only, since iOS asks before every icon change.
const choices = Object.entries({ ...(isIOS() ? {} : { Today }), Ink, Porcelain, Midnight, Orbit, Cobalt, Vermilion, Shell, Dawn, Lagoon })
const rows = Array.from({ length: Math.ceil(choices.length / 3) }, (_, i) => i * 3)

/** The Today icon's looks: a font, each with Nepali or English digits. The id is the native style. */
const FONTS = [
  { key: 'round', label: 'iconFontRound', ne: { id: '', image: Today }, en: { id: 'L', image: TodayL } },
  { key: 'classic', label: 'iconFontClassic', ne: { id: 'S', image: TodayS }, en: { id: 'SL', image: TodaySL } },
  { key: 'clean', label: 'iconFontClean', ne: { id: 'M', image: TodayM }, en: { id: 'ML', image: TodayML } },
] as const
const styleOf = (name: string) => (name.startsWith('Today:') ? name.slice(6) : '')
const nameOf = (id: string) => (id === '' ? 'Today' : `Today:${id}`)
const imageOf = (id: string) => FONTS.flatMap((f) => [f.ne, f.en]).find((x) => x.id === id)?.image ?? Today

export function AppIconPicker({ lang }: { lang: Lang }) {
  const theme = useTheme()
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
    <Section title={tr('appIcon', lang)}>
      <View layout={{ paddingVertical: 18, gap: 16 }}>
        {rows.map(start => (
          <View key={start} layout={{ flexDirection: 'row' }}>
            {choices.slice(start, start + 3).map(([name, plain]) => {
              const today = name === 'Today'
              const active = today ? selected.startsWith('Today') : selected === name
              // Today shows the chosen style; tapping it keeps that style.
              const image = today && active ? imageOf(styleOf(selected)) : plain
              return (
                <Pressable key={name} haptic="selection" onPress={() => void choose(today ? nameOf(styleOf(selected)) : name)}
                  disabled={pending || active} layout={{ flex: 1, alignItems: 'center', gap: 5 }}>
                  <View layout={{ padding: 4, borderWidth: 2 }} style={{ cornerRadius: 21,
                    borderColor: active ? theme.foreground : theme.card }}>
                    {today ? <DayThumb sprite={image} /> : <Image image={image} resizeMode="contain" layout={{ width: 62, height: 62 }} />}
                  </View>
                  <T size="footnote" weight={active ? 'bold' : 'medium'} color={active ? theme.foreground : theme.secondary}>
                    {active ? '✓ ' + name : name}
                  </T>
                </Pressable>
              )
            })}
            {Array.from({ length: 3 - choices.slice(start, start + 3).length }, (_, i) => (
              <View key={'gap' + i} layout={{ flex: 1 }} />
            ))}
          </View>
        ))}
      </View>
      {selected.startsWith('Today') && <TodayStyle lang={lang} current={styleOf(selected)} onPick={(id) => void choose(nameOf(id))} />}
    </Section>
  )
}

/** Digits and font for the Today icon, shown while it is the chosen icon. */
function TodayStyle({ lang, current, onPick }: { lang: Lang; current: string; onPick: (id: string) => void }) {
  const theme = useTheme()
  const english = current.endsWith('L')
  return (
    <>
      <Separator />
      <View layout={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 18, gap: 14 }}>
        <T size="footnote" weight="semibold" color={theme.secondary}>{tr('todayIconStyle', lang)}</T>
        <Segmented
          options={[{ value: 'ne', label: 'नेपाली  १२' }, { value: 'en', label: 'English  12' }] as const}
          value={english ? 'en' : 'ne'}
          onChange={(v) => {
            const font = FONTS.find((f) => f.ne.id === current || f.en.id === current) ?? FONTS[0]
            onPick(v === 'en' ? font.en.id : font.ne.id)
          }}
        />
        <View layout={{ flexDirection: 'row' }}>
          {FONTS.map((f) => {
            const option = english ? f.en : f.ne
            const active = option.id === current
            return (
              <Pressable key={f.key} haptic="selection" onPress={() => onPick(option.id)} disabled={active}
                layout={{ flex: 1, alignItems: 'center', gap: 5 }}>
                <View layout={{ padding: 4, borderWidth: 2 }} style={{ cornerRadius: 21, borderColor: active ? theme.foreground : theme.card }}>
                  <DayThumb sprite={option.image} />
                </View>
                <T size="footnote" weight={active ? 'bold' : 'medium'} color={active ? theme.foreground : theme.secondary}>
                  {active ? '✓ ' + tr(f.label, lang) : tr(f.label, lang)}
                </T>
              </Pressable>
            )
          })}
        </View>
      </View>
    </>
  )
}

/**
 * The Today icon as it looks today: a 62 pt window onto the style's sprite of all 32 days (8 by 4),
 * moved to today's Bikram Sambat day. Turns over at midnight with the launcher icon.
 */
function DayThumb({ sprite }: { sprite: typeof Today }) {
  const today = useToday()
  const n = (dayToBs(today)?.d ?? 1) - 1
  const size = 62
  return (
    <View layout={{ width: size, height: size, overflow: 'hidden' }}>
      <Image image={sprite} resizeMode="stretch" layout={{ position: 'absolute', left: -(n % 8) * size, top: -Math.floor(n / 8) * size, width: size * 8, height: size * 4 }} />
    </View>
  )
}
