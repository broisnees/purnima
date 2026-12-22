/** My own marks: the names to choose from, and the bar under the grid while I mark days. */

import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { Keyboard, List, ListDataSource, TextInput, View, type ListRenderers, type TextInputRef } from 'nitro-ui-renderer'
import { digits, tr, type Lang } from '../lib/i18n'
import { addMark, removeMarkWithUndo, setMarking, useMarks, type Mark } from '../state/marks'
import { IconButton, useKeyboardLiftInTab } from './components'
import { Icon, type IconName } from './Icon'
import { Pressable } from './Pressable'
import { T, TypeContext } from './T'
import { DARK, LIGHT, inkOf, useTheme } from './theme'

/** The names in one row that scrolls, mine to add first and then the newest. `on` are the chosen ones; a hold removes a name. */
export function MarkNames({ on, onPick, lang, inset = 16, onNaming }: {
  on: (id: string) => boolean
  onPick: (id: string) => void
  lang: Lang
  /** The page margin around it; the row runs to the edges. */
  inset?: number
  /** The name field opened or closed, so a page can make room for the keyboard. */
  onNaming?: (naming: boolean) => void
}) {
  const t = useTheme()
  const marks = useMarks()
  const [naming, setNaming] = useState(false)
  const input = useRef<TextInputRef>(null)
  const text = useRef('')
  const { scale, system } = useContext(TypeContext)
  const live = useRef(onPick)
  live.current = onPick
  const rows = () => [
    { type: 'name' as const, key: 'new', data: { label: tr('markNew', lang), icon: 'plus' as const, picked: false, dark: t.dark, press: () => { input.current = null; setNaming(true); onNaming?.(true) } } },
    ...marks.map((m) => ({
      type: 'name' as const, key: m.id,
      data: { label: lang === 'ne' ? m.ne : m.en, color: m.color, icon: m.icon as IconName | undefined, picked: on(m.id), dark: t.dark, press: () => live.current(m.id), hold: () => removeMarkWithUndo(m.id, lang) },
    })),
  ]
  const [source] = useState(() => {
    const s = new ListDataSource<NameRows>({ isContentEqualByType: { name: (a, b) => a.data.label === b.data.label && a.data.picked === b.data.picked && a.data.dark === b.data.dark } })
    s.replaceData(rows())
    return s
  })
  useLayoutEffect(() => { source.replaceData(rows()) })
  const add = () => {
    const name = text.current.replace(/\s+/g, ' ').trim()
    text.current = ''
    setNaming(false)
    onNaming?.(false)
    void Keyboard.dismiss({ animated: true })
    if (name !== '') onPick(addMark(name))
  }
  if (naming) {
    return (
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingLeft: 14, paddingRight: 4, borderWidth: 1 }} style={{ borderColor: t.separator, cornerRadius: 10 }}>
        <TextInput
          ref={(v) => {
            if (v !== null && input.current === null) setTimeout(() => v.focus(), 60)
            input.current = v
          }}
          placeholder={tr('markName', lang)}
          layout={{ flex: 1, height: 42 }}
          onTextChanged={(c) => { text.current = c.text }}
          onBeforeTextChange={(e) => {
            if (!e.proposedText.includes('\n')) return e.proposedText
            // Return adds it, once this edit has settled.
            setTimeout(add, 0)
            return e.text
          }}
        />
        <Pressable onPress={add} haptic="light" layout={{ minHeight: 42, paddingHorizontal: 12, justifyContent: 'center' }}>
          <T size="sm" weight="semibold" color={t.primaryText}>{tr('markAdd', lang)}</T>
        </Pressable>
      </View>
    )
  }
  return (
    <List dataSource={source} renderers={renderers} horizontal showsHorizontalScrollIndicator={false}
      layout={{ flex: 0, height: CIRCLE + 6 + Math.ceil(17 * scale * Math.min(system, 1.1)), marginHorizontal: -inset }} contentPadding={{ left: inset - 8, right: inset - 8 }} />
  )
}

/** The first letter with its vowel signs, so a Devanagari one is whole. */
const firstLetter = (name: string) => (name.match(/^\P{M}\p{M}*/u)?.[0] ?? '').toUpperCase()

/** A name of my own has no drawing, so it goes by its first letter. */
function Glyph({ icon, label, color }: { icon?: IconName; label: string; color: string }) {
  return icon !== undefined
    ? <Icon name={icon} size={22} color={color} />
    : <T size={18} maxScale={1} weight="bold" color={color} numberOfLines={1}>{firstLetter(label)}</T>
}
export function MarkGlyph({ mark, lang, color }: { mark: Mark; lang: Lang; color: string }) {
  return <Glyph icon={mark.icon as IconName | undefined} label={lang === 'ne' ? mark.ne : mark.en} color={color} />
}

const CIRCLE = 46

interface Name {
  readonly label: string
  /** Undefined on the one that adds a name. */
  readonly color?: string
  readonly icon?: IconName
  readonly picked: boolean
  readonly dark: boolean
  readonly press: () => void
  readonly hold?: () => void
}
type NameRows = { name: Name }

/** A round icon over its name, as wide as the name needs. */
const renderers: ListRenderers<NameRows> = {
  name: ({ item }) => {
    const { label, color, icon, picked, dark, press, hold } = item.data
    const t = dark ? DARK : LIGHT
    const ink = color === undefined ? t.foreground : picked ? '#ffffff' : inkOf(color, dark)
    return (
      <Pressable onPress={press} onLongPress={hold} haptic="selection" pressScale={0.92} layout={{ minWidth: 68, paddingHorizontal: 8, alignItems: 'center', gap: 6 }}>
        <View layout={{ width: CIRCLE, height: CIRCLE, alignItems: 'center', justifyContent: 'center', borderWidth: color === undefined ? 1.5 : 0 }}
          style={{ background: color === undefined ? undefined : picked ? color : t.selected, borderColor: t.iconMuted, cornerRadius: CIRCLE / 2 }}>
          <Glyph icon={icon} label={label} color={ink} />
        </View>
        <T size="caption" maxScale={1.1} weight={picked ? 'semibold' : 'medium'} color={picked ? t.foreground : t.secondary} numberOfLines={1} textAlign="center">{label}</T>
      </Pressable>
    )
  },
}

/** Shown while marking: which name the taps put on days, and the way out. */
export function MarkBar({ marking, lang, docked }: { marking: string; lang: Lang; /** At the bottom of the page, over the keyboard. */ docked: boolean }) {
  const t = useTheme()
  const lift = useKeyboardLiftInTab()
  const mark = useMarks().find((m) => m.id === marking)
  const n = mark?.days.length ?? 0
  return (
    <View layout={{ paddingHorizontal: docked ? 16 : 20, paddingTop: docked ? 6 : 8, paddingBottom: docked ? 14 + lift : 14, gap: 12 }} style={{ background: t.screen }}>
      {docked && <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1 }} style={{ background: t.separator }} />}
      <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
        <View layout={{ flex: 1 }}>
          <T weight="semibold" numberOfLines={1}>{mark === undefined ? tr('markTitle', lang) : n === 0 ? (lang === 'ne' ? mark.ne : mark.en) : `${lang === 'ne' ? mark.ne : mark.en} · ${digits(n, lang)} ${tr(n === 1 ? 'dayOne' : 'dayMany', lang)}`}</T>
          <T size="caption" color={t.muted} numberOfLines={2}>{tr('markHint', lang)}</T>
        </View>
        {mark !== undefined && <IconButton icon="trash" size={44} iconSize={22} color={t.iconMuted} onPress={() => removeMarkWithUndo(mark.id, lang)} />}
        <Pressable onPress={() => setMarking(null)} haptic="success" layout={{ minHeight: 44, paddingLeft: 12, justifyContent: 'center' }}>
          <T weight="semibold" color={t.primaryText}>{tr('markDone', lang)}</T>
        </Pressable>
      </View>
      <MarkNames on={(id) => id === marking} onPick={setMarking} lang={lang} inset={docked ? 16 : 20} />
    </View>
  )
}
