/**
 * Long press on a day in the timeline or lunar list: add a reminder, a routine or a note for it.
 */

import { View } from 'nitro-ui-renderer'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { tr, type Lang } from '../lib/i18n'
import { Row, Separator } from './components'
import { haptic } from './feedback'
import { dismissSheet, presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

export interface DayActionHandlers {
  readonly reminder: (day: number) => void
  readonly routine: (day: number) => void
  readonly note: (day: number) => void
}

export function openDayActions(day: number, lang: Lang, primary: 'bs' | 'ad', on: DayActionHandlers) {
  haptic('medium')
  presentSheet(<DayActions day={day} lang={lang} primary={primary} on={on} />)
}

function DayActions({ day, lang, primary, on }: { day: number; lang: Lang; primary: 'bs' | 'ad'; on: DayActionHandlers }) {
  const t = useTheme()
  const main = primary === 'bs' ? bsLabel(day, lang, true) : adLabel(day, lang, true)
  const other = primary === 'bs' ? adLabel(day, lang, true) : bsLabel(day, lang, true)
  const rows = [
    { icon: 'bell', label: tr('addReminder', lang), run: on.reminder },
    { icon: 'alarm', label: tr('addRoutine', lang), run: on.routine },
    { icon: 'notes', label: tr('addNote', lang), run: on.note },
  ] as const
  return (
    <View layout={{ paddingHorizontal: 16, gap: 10 }}>
      <View layout={{ paddingHorizontal: 4, paddingVertical: 6 }}>
        <T size="headline" weight="bold">{`${weekdayName(day, lang)}, ${main}`}</T>
        <T size="sm" color={t.secondary}>{other}</T>
      </View>
      <View style={{ background: t.groupedCard, cornerRadius: 16 }} layout={{ overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <View key={r.label}>
            {i > 0 && <Separator inset={66} />}
            <Row icon={r.icon} iconColor={t.foreground} iconBackground="#00000000" label={r.label} onPress={() => dismissSheet(() => r.run(day))} />
          </View>
        ))}
      </View>
    </View>
  )
}
