/**
 * The moon, full screen: a real globe I spin with a finger (it coasts; a double tap turns it back
 * to the near side), lit for the chosen tithi. Under it the phase, the next day on that tithi and
 * every day on it this year, or the past years too. A day jumps the calendar there.
 */

import { useEffect, useMemo, useState, useLayoutEffect } from 'react'
import { MoonGlobe } from 'app-moonglobe'
import { Image, List, ListDataSource, ScrollView, ScrollViewContent, View, useSafeAreaInsets, type ListItem, type ListRenderers } from 'nitro-ui-renderer'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { tithiKey } from '../lib/tithiRepeat'
import { tithiName } from '../lib/astro'
import { dayToAd, dayToBs, todayDay } from '../lib/bs'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, digits, relativeDays, tr, type Lang } from '../lib/i18n'
import { daysOnTithi, searchScope } from '../lib/search'
import { requestJump } from '../state/jump'
import { startMoonSaver } from '../state/moonSaver'
import { useSettings } from '../state/settings'
import { Chip, Header, IconButton, Separator } from '../ui/components'
import { haptic } from '../ui/feedback'
import { Icon } from '../ui/Icon'
import { MoonGlyph } from '../ui/MoonGlyph'
import { MOON_PHASES } from '../ui/moonImages'
import { Pressable } from '../ui/Pressable'
import { SheetHost, dismissSheet, presentSheet } from '../ui/Sheet'
import { T } from '../ui/T'
import { DARK, LIGHT, useTheme } from '../ui/theme'
import type { RootNav, RootRoutes } from './routes'

const wrap = (n: number) => ((n % 30) + 30) % 30

/** Popular tithis to see at a glance: Purnima, Aunsi, Ekadashi (either fortnight), Chaturthi and Ashtami. */
const QUICK = [
  { key: 'purnima', info: 'infoPurnima', tithis: [14] },
  { key: 'aunsi', info: 'infoAunsi', tithis: [29] },
  { key: 'ekadashi', info: 'infoEkadashi', tithis: [10, 25] },
  { key: 'chaturthi', info: 'infoChaturthi', tithis: [3, 18] },
  { key: 'ashtami', info: 'infoAshtami', tithis: [7, 22] },
  { key: 'pradosh', info: 'infoPradosh', tithis: [12, 27] },
] as const

/** One row of 30 phases that scrolls sideways; the selected phase stays centred. */
type Phases = { phase: { n: number; on: boolean; lang: Lang; dark: boolean } }
let pickPhase = (_n: number) => {}
const phaseRenderers: ListRenderers<Phases> = {
  phase: ({ item }) => <PhaseCell {...item.data} />,
}

function PhaseCell({ n, on, lang, dark }: Phases['phase']) {
  const t = dark ? DARK : LIGHT
  return (
    <Pressable onPress={() => pickPhase(n)} pressScale={0.9}
      layout={{ width: 60, marginHorizontal: 2, paddingVertical: 8, alignItems: 'center', gap: 5 }}
      style={{ background: on ? t.selected : undefined, cornerRadius: 14 }}>
      <Image image={MOON_PHASES[n]!} resizeMode="contain" layout={{ width: 40, height: 40 }} />
      <T size="caption" weight={on ? 'bold' : 'medium'} color={on ? t.foreground : n < 15 ? t.secondary : t.muted}>{digits((n % 15) + 1, lang)}</T>
    </Pressable>
  )
}

export function MoonScreen() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const nav = useNavigation<RootNav>()
  const route = useRoute() as { params?: RootRoutes['Moon'] }
  const { lang, primary } = useSettings()
  const today = useMemo(todayDay, [])
  const [tithi, setTithi] = useState(() => route.params?.tithi ?? tithiKey(today).tithi)
  const [past, setPast] = useState(false)
  const phases = useMemo(() => new ListDataSource<Phases>({ isContentEqualByType: { phase: (a, b) => a.data.on === b.data.on && a.data.lang === b.data.lang && a.data.dark === b.data.dark } }), [])
  useLayoutEffect(() => {
    phases.replaceData(Array.from({ length: 30 }, (_, n): ListItem<Phases> => ({ type: 'phase', key: String(n), data: { n, on: n === tithi, lang, dark: t.dark } })))
  }, [phases, tithi, lang, t.dark])
  pickPhase = (n) => { haptic('selection'); setTithi(n) }

  const days = useMemo(() => daysOnTithi(tithi, today, searchScope(today, primary, past)), [tithi, today, primary, past])
  const next = days.find((h) => h.day >= today)
  // The next date of each popular tithi within a year from today.
  const quick = useMemo(() => {
    const ahead = { from: today, to: today + 400 }
    return QUICK.map((q) => {
      const hits = q.tithis.map((n) => ({ n, h: daysOnTithi(n, today, ahead).find((x) => x.day >= today) }))
      const best = hits.filter((x) => x.h !== undefined).sort((a, b) => a.h!.day - b.h!.day)[0]
      const day = best?.h?.day
      const short = day === undefined ? '' : primary === 'bs' ? bsLabel(day, lang) : adLabel(day, lang)
      return { key: q.key, info: q.info, tithi: best?.n ?? q.tithis[0]!, date: day === undefined ? '' : `${weekdayName(day, lang).slice(0, lang === 'ne' ? 10 : 3)} · ${short}`, when: day === undefined ? '' : relativeDays(day - today, lang), soon: day !== undefined && day - today <= 1 }
    })
  }, [today, primary, lang])
  const paksha = `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${tr('paksha', lang)}`
  const main = (d: number) => `${weekdayName(d, lang)}, ${primary === 'bs' ? bsLabel(d, lang, true) : adLabel(d, lang, true)}`
  const other = (d: number) => (primary === 'bs' ? adLabel(d, lang, true) : bsLabel(d, lang, true))
  const step = (d: number) => { haptic('selection'); setTithi(wrap(tithi + d)) }
  const openQuick = () => {
    haptic('light')
    presentSheet(<QuickSheet items={quick} lang={lang} onPick={(n) => dismissSheet(() => setTithi(n))} />)
  }
  const jump = (day: number) => {
    requestJump(day)
    nav.pop(2)
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: t.screen }}>
      <View layout={{ paddingTop: insets.top }}>
        <Header title={tr('moon', lang)} leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}
          actions={<IconButton icon="settings" onPress={() => nav.push('SettingsPage', { page: 'saver' })} />} />
      </View>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingBottom: 40, gap: 18 }}>
          <View layout={{ alignItems: 'center', paddingTop: 8 }}>
            <View layout={{ width: 300, height: 300, alignItems: 'center', justifyContent: 'center' }}>
              <MoonGlobe tithi={tithi} onSpinStart={() => haptic('light')} layout={{ width: 300, height: 300 }} />
            </View>
            <T size="caption" color={t.muted} textAlign="center" numberOfLines={1} layout={{ marginTop: 8 }}>{tr('moonSearch', lang)}</T>
          </View>

          <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
            <IconButton icon="chevron-left" size={48} color={t.iconMuted} onPress={() => step(-1)} />
            <View layout={{ flex: 1, alignItems: 'center', gap: 2 }}>
              <T size={30} weight="bold" numberOfLines={1} textAlign="center" layout={{ alignSelf: 'stretch' }}>{tithiName(tithi, lang === 'ne')}</T>
              <T size="sm" color={t.secondary} numberOfLines={1} textAlign="center" layout={{ alignSelf: 'stretch' }}>{paksha}</T>
            </View>
            <IconButton icon="chevron-right" size={48} color={t.iconMuted} onPress={() => step(1)} />
          </View>

          <List dataSource={phases} renderers={phaseRenderers} horizontal anchorItem={{ type: 'phase', key: String(tithi), alignment: 0.5 }}
            estimatedItemSize={64} contentPadding={{ left: 12, right: 12 }} showsHorizontalScrollIndicator={false} layout={{ flex: 0, height: 86 }} />

          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 16 }}>
            <Chip compact icon="moon-stars" label={tr('saver', lang)} onPress={startMoonSaver} />
            <Chip compact icon="sparkles" label={tr('moonQuick', lang)} onPress={openQuick} />
            <Chip compact active={past} icon="clock" label={tr('moonEarlierShow', lang)} onPress={() => { haptic('selection'); setPast(!past) }} />
          </View>

          {next !== undefined && (
            <Pressable onPress={() => jump(next.day)} pressScale={0.98} layout={{ marginHorizontal: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }} style={{ background: t.primarySoft, cornerRadius: 20 }}>
              <View layout={{ flex: 1, gap: 2 }}>
                <T size="footnote" weight="semibold" color={t.primaryText}>{`${tr('moonNext', lang)} · ${relativeDays(next.day - today, lang)}`}</T>
                <T size="headline" weight="bold">{main(next.day)}</T>
                <T size="sm" color={t.secondary}>{other(next.day)}</T>
              </View>
              <Icon name="chevron-right" size={22} color={t.primaryText} />
            </Pressable>
          )}

          {([['moonUpcoming', days.filter((h) => h.day >= today)], ['moonEarlier', past ? days.filter((h) => h.day < today).reverse() : []]] as const).map(([key, list]) => list.length === 0 ? null : (
            <View key={key} layout={{ gap: 6 }}>
              <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 28 }}>{`${tr(key, lang)} · ${digits(list.length, lang)}`}</T>
              <View layout={{ marginHorizontal: 16 }} style={{ background: t.groupedCard, cornerRadius: 16 }}>
                {list.map((h, i) => (
                  <View key={h.day}>
                    {i > 0 && <Separator inset={82} />}
                    <DateRow day={h.day} today={today} lang={lang} primary={primary} onPress={() => jump(h.day)} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollViewContent>
      </ScrollView>
      <SheetHost overlay />
    </View>
  )
}

/** The popular tithis in one sheet: phase, name, what it is for, the next date and how far off. */
function QuickSheet({ items, lang, onPick }: { items: readonly { key: string; info: string; tithi: number; date: string; when: string; soon: boolean }[]; lang: Lang; onPick: (n: number) => void }) {
  const t = useTheme()
  return (
    <View layout={{ paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>
      <T size="headline" weight="bold" layout={{ paddingHorizontal: 4 }}>{tr('moonQuick', lang)}</T>
      <View style={{ background: t.groupedCard, cornerRadius: 18 }}>
        {items.map((q, i) => (
          <View key={q.key}>
            {i > 0 && <Separator inset={60} />}
            <Pressable onPress={() => onPick(q.tithi)} pressScale={0.98} layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 12 }}>
              <MoonGlyph tithi={q.tithi} size={30} dark={t.dark} />
              <View layout={{ flex: 1, gap: 2 }}>
                <T weight="semibold" numberOfLines={1}>{tr(q.key as 'purnima', lang)}</T>
                <T size="caption" color={t.secondary} numberOfLines={2}>{tr(q.info as 'infoPurnima', lang)}</T>
              </View>
              <View layout={{ alignItems: 'flex-end', gap: 4 }}>
                <T size="sm" weight="semibold" numberOfLines={1}>{q.date}</T>
                <View layout={{ paddingHorizontal: 8, minHeight: 22, justifyContent: 'center' }} style={{ background: q.soon ? t.primary : t.primarySoft, cornerRadius: 11 }}>
                  <T size="caption" weight="semibold" numberOfLines={1} color={q.soon ? t.onPrimary : t.primaryText}>{q.when}</T>
                </View>
              </View>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  )
}

/** A calendar tile (month over day), the weekday and year, the other calendar's date and a "when" pill. */
function DateRow({ day, today, lang, primary, onPress }: { day: number; today: number; lang: Lang; primary: 'bs' | 'ad'; onPress: () => void }) {
  const t = useTheme()
  const bs = dayToBs(day)
  const ad = dayToAd(day)
  const useBs = primary === 'bs' && bs !== null
  const month = useBs ? BS_MONTHS[lang][bs.m - 1]! : AD_MONTHS[lang][ad.m - 1]!
  const num = digits(useBs ? bs.d : ad.d, lang)
  const year = digits(useBs ? bs.y : ad.y, lang)
  const isToday = day === today
  const past = day < today
  return (
    <Pressable onPress={onPress} pressScale={0.98} layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
      <View layout={{ width: 58, minHeight: 58, paddingVertical: 3, alignItems: 'center', justifyContent: 'center' }} style={{ background: isToday ? t.primary : t.card, cornerRadius: 14 }}>
        <T size="caption" weight="semibold" numberOfLines={1} color={isToday ? t.onPrimary : t.secondary}>{month.slice(0, lang === 'ne' ? 6 : 3)}</T>
        <T size={20} weight="bold" numberOfLines={1} color={isToday ? t.onPrimary : past ? t.secondary : t.foreground}>{num}</T>
      </View>
      <View layout={{ flex: 1, gap: 2 }}>
        <T weight="semibold" numberOfLines={1} color={past ? t.secondary : t.foreground}>{`${weekdayName(day, lang)} · ${year}`}</T>
        <T size="sm" numberOfLines={1} color={t.secondary}>{primary === 'bs' ? adLabel(day, lang, true) : bsLabel(day, lang, true)}</T>
      </View>
      <View layout={{ paddingHorizontal: 10, minHeight: 26, justifyContent: 'center' }} style={{ background: isToday ? t.primarySoft : past ? t.selected : t.primarySoft, cornerRadius: 13 }}>
        <T size="caption" weight="semibold" numberOfLines={1} color={past ? t.secondary : t.primaryText}>{relativeDays(day - today, lang)}</T>
      </View>
    </Pressable>
  )
}
