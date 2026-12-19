/** Font picker in a bottom sheet: search by name, grouped by style, each row drawn in its own face. */

import { useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View } from 'nitro-ui-renderer'
import { tr, type Lang, type StringKey } from '../lib/i18n'
import { updateSettings, useSettings } from '../state/settings'
import { Separator } from './components'
import { haptic } from './feedback'
import { Icon } from './Icon'
import { Pressable } from './Pressable'
import { dismissSheet, presentSheet } from './Sheet'
import { FONT_GROUPS, FONT_NAMES, T, type FontId } from './T'
import { RADIUS, useTheme } from './theme'

const GROUP_TITLES: Record<(typeof FONT_GROUPS)[number]['key'], StringKey> = { sans: 'fontSans', serif: 'fontSerif', display: 'fontDisplay' }

/** `nepali`: picks the font for Nepali text only, with 'Same as main font' first and no Latin-only faces. */
export function openFontSheet(lang: Lang, nepali = false) {
  presentSheet(<FontSheet lang={lang} nepali={nepali} />, { scrolls: true })
}

function FontSheet({ lang, nepali }: { lang: Lang; nepali: boolean }) {
  const t = useTheme()
  const { font: main, fontNe } = useSettings()
  const font = nepali ? fontNe : main
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const groups = FONT_GROUPS
    // DM Sans has no Devanagari of its own, so it is not a Nepali choice.
    .map((g) => ({ ...g, fonts: nepali ? g.fonts.filter((f) => f !== 'dm-sans') : g.fonts }))
    .map((g) => ({ ...g, fonts: q === '' ? g.fonts : g.fonts.filter((f) => FONT_NAMES[f].toLowerCase().includes(q)) }))
    .filter((g) => g.fonts.length > 0)
  const pick = (f: FontId | 'same') => {
    haptic('selection')
    if (nepali) updateSettings({ fontNe: f })
    else if (f !== 'same') updateSettings({ font: f })
    dismissSheet()
  }
  return (
    <View layout={{ paddingHorizontal: 16, gap: 10 }}>
      <T size="headline" weight="bold" layout={{ paddingHorizontal: 4 }}>{tr(nepali ? 'fontNe' : 'fontEn', lang)}</T>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 46 }}
        style={{ background: t.groupedCard, cornerRadius: RADIUS.card - 6 }}>
        <Icon name="search" size={18} color={t.iconMuted} />
        <TextInput placeholder={tr('fontSearch', lang)} onTextChanged={(c) => setQuery(c.text)} layout={{ flex: 1, height: 44 }} />
      </View>
      <ScrollView layout={{ height: 470, flex: 0 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ gap: 14, paddingBottom: 24 }}>
          {nepali && q === '' && (
            <Pressable onPress={() => pick('same')} pressScale={0.99}
              layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 }}
              style={{ background: t.groupedCard, cornerRadius: RADIUS.card - 6 }}>
              <T weight="medium" layout={{ flex: 1 }}>{tr('fontNeSame', lang)}</T>
              {fontNe === 'same' && <Icon name="check" size={20} color={t.primaryText} />}
            </Pressable>
          )}
          {groups.length === 0 && <T color={t.secondary} layout={{ padding: 16 }}>{tr('fontNone', lang)}</T>}
          {groups.map((g) => (
            <View key={g.key} layout={{ gap: 6 }}>
              <T size="sm" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 6 }}>{tr(GROUP_TITLES[g.key], lang)}</T>
              <View style={{ background: t.groupedCard, cornerRadius: RADIUS.card - 6 }} layout={{ overflow: 'hidden' }}>
                {g.fonts.map((f, i) => (
                  <View key={f}>
                    {i > 0 && <Separator inset={16} />}
                    <Pressable onPress={() => pick(f)} pressScale={0.99}
                      layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 64 }}>
                      <View layout={{ flex: 1, gap: 2 }}>
                        <T family={f} weight="medium" numberOfLines={1}>{FONT_NAMES[f]}</T>
                        <T family={f} size="sm" color={t.secondary} numberOfLines={1}>{f === 'system' ? tr('fontSystemHint', lang) : nepali ? 'नमस्ते · पुस ५, २०८३' : tr('fontSample', lang)}</T>
                      </View>
                      {font === f && <Icon name="check" size={20} color={t.primaryText} />}
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
