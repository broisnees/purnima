/**
 * Settings → Appearance → Occasions: the occasion-theme switch and every occasion with its next
 * date. Tapping one picks it: the app keeps its colours (saved) and its effect plays here and each
 * time the app opens, until I go back to following the calendar.
 */

import { useMemo } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { todayDay } from '../lib/bs'
import { adLabel, bsLabel } from '../lib/format'
import { relativeDays, tr, type Lang } from '../lib/i18n'
import { OCCASIONS, nextStart, type Occasion } from '../lib/occasions'
import { pickOccasion, useTodayOccasion } from '../state/occasion'
import { updateSettings, useSettings } from '../state/settings'
import { Chip, Row, Section, Separator, Toggle } from '../ui/components'
import { EffectHost, playEffect } from '../ui/Effects'
import { Icon } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'

export function OccasionsPage({ lang }: { lang: Lang }) {
  const t = useTheme()
  const s = useSettings()
  const now = useTodayOccasion()
  const today = useMemo(todayDay, [])
  const picked = s.occasionPick === '' ? null : s.occasionPick

  const rows = useMemo(() => OCCASIONS.map((o) => ({ o, next: nextStart(o, today) })), [today])
  const when = (day: number | undefined) => {
    if (day === undefined) return ''
    const date = s.primary === 'bs' ? bsLabel(day, lang) : adLabel(day, lang)
    return `${date} · ${relativeDays(day - today, lang)}`
  }
  const choose = (o: Occasion) => {
    pickOccasion(o.id)
    if (o.effect !== undefined && s.celebrate) playEffect(o, lang)
  }

  const list = (nepali: boolean) => rows.filter((r) => r.o.nepali === nepali)
  const section = (title: string, items: ReturnType<typeof list>) => (
    <Section title={title}>
      {items.map(({ o, next }, i) => (
        <View key={o.id}>
          {i > 0 && <Separator inset={66} />}
          <Pressable onPress={() => choose(o)} haptic="selection" pressScale={0.98}
            layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, minHeight: 60 }}
            style={{ background: picked === o.id ? t.selected : undefined }}>
            <View layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }} style={{ background: `${o.color}26`, cornerRadius: 12 }}>
              <Icon name={o.icon} size={20} color={o.color} />
            </View>
            <View layout={{ flex: 1, gap: 2 }}>
              <T weight="semibold" numberOfLines={1}>{o.name[lang]}</T>
              <T size="caption" color={t.secondary} numberOfLines={1}>{now?.id === o.id ? tr('occasionNow', lang) : when(next)}</T>
            </View>
            <View layout={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
              <View layout={{ width: 14, height: 14 }} style={{ background: (t.dark ? o.dark : o.light)[0], cornerRadius: 7 }} />
              {o.effect !== undefined && <Icon name="sparkles" size={16} color={t.iconMuted} />}
              {picked === o.id && <Icon name="check" size={18} color={t.primaryText} />}
            </View>
          </Pressable>
        </View>
      ))}
    </Section>
  )

  return (
    <View layout={{ flex: 1 }}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ padding: 16, gap: 22, paddingBottom: 40 }}>
          <Section footer={tr('occasionThemeHint', lang)}>
            <Row label={tr('occasionTheme', lang)} trailing={<Toggle value={s.occasionTheme} onChange={(v) => updateSettings({ occasionTheme: v })} />} />
            <Separator />
            <Row label={tr('celebrate', lang)} description={tr('celebrateHint', lang)} trailing={<Toggle value={s.celebrate} onChange={(v) => updateSettings({ celebrate: v })} />} />
          </Section>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
            <T size="sm" color={t.secondary} layout={{ flex: 1 }}>{tr(picked === null ? 'occasionTryHint' : 'occasionPickedHint', lang)}</T>
            {picked !== null && <Chip compact icon="calendar" label={tr('occasionAuto', lang)} onPress={() => pickOccasion(null)} />}
          </View>
          {section(tr('occasionNepali', lang), list(true))}
          {section(tr('occasionWorld', lang), list(false))}
        </ScrollViewContent>
      </ScrollView>
      <EffectHost overlay />
    </View>
  )
}
