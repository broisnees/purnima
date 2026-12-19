import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { List, ListDataSource, TextInput, View, type ListItem, type ListRenderers } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { dateToDay } from '../lib/bs'
import { dayLabel, formatTime } from '../lib/format'
import { digits, tr, type Lang } from '../lib/i18n'
import { allNotes, createNote, deleteNote, notePreview, noteTitle, restoreNote, togglePin, useNotesVersion } from '../state/notes'
import { once } from '../lib/once'
import { SwipeRow } from '../ui/SwipeRow'
import { showToast } from '../ui/toast'
import { useSettings } from '../state/settings'
import { Empty, Header, IconButton, KeyboardDismissLayer, Page } from '../ui/components'
import { Icon } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import type { RootNav } from './routes'

type Rows = {
  header: { title: string; dark: boolean }
  note: { id: string; title: string; preview: string; when: string; pinned: boolean; dark: boolean; first: boolean; last: boolean }
  empty: { title: string; body: string; dark: boolean }
}

const actions = { open: (_id: string) => {}, pin: (_id: string) => {}, remove: (_id: string) => {} }

const renderers: ListRenderers<Rows> = {
  header: ({ item }) => <SectionTitle title={item.data.title} />,
  note: ({ item }) => <NoteRow {...item.data} />,
  empty: ({ item }) => <Empty icon="notes" title={item.data.title} body={item.data.body} />,
}

function same<T extends object>(a: T, b: T): boolean {
  for (const k in a) if (a[k] !== b[k]) return false
  return true
}

/** Lowercased search haystacks, built once per note version (not per keystroke). */
const haystack = new WeakMap<object, string>()

export function NotesScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  const version = useNotesVersion()
  const [query, setQuery] = useState('')
  const [source] = useState(
    () => new ListDataSource<Rows>({
      isContentEqualByType: {
        header: (a, b) => same(a.data, b.data),
        note: (a, b) => same(a.data, b.data),
        empty: (a, b) => same(a.data, b.data),
      },
    }),
  )
  actions.open = (id) => once(() => nav.push('Note', { id }))
  actions.pin = (id) => {
    togglePin(id)
    showToast(allNotes().find((n) => n.id === id)?.pinned ? tr('notePinned', lang) : tr('noteUnpinned', lang), { label: tr('undo', lang), run: () => togglePin(id) }, 'pin')
  }
  actions.remove = (id) => {
    const n = deleteNote(id)
    if (n !== undefined) showToast(tr('noteDeleted', lang), { label: tr('undo', lang), run: () => restoreNote(n) }, 'delete')
  }

  const filled = useRef(false)
  // Layout effect: the list is filled before the first frame, so it never flashes empty; only later
  // changes animate.
  useLayoutEffect(() => {
    const now = Date.now()
    const today = dateToDay(new Date(now))
    const q = query.trim().toLowerCase()
    const all = allNotes().filter((n) => n.text.trim() !== '')
    const list = q === '' ? all : all.filter((n) => {
      let h = haystack.get(n)
      if (h === undefined) { h = n.text.toLowerCase(); haystack.set(n, h) }
      return h.includes(q)
    })
    const items: ListItem<Rows>[] = []
    const dark = t.dark
    const pinned = list.filter((n) => n.pinned)
    const rest = list.filter((n) => !n.pinned)
    const push = (group: typeof list) => group.forEach((n, i) => {
      const d = dateToDay(new Date(n.updated))
      items.push({
        type: 'note', key: n.id,
        data: {
          id: n.id, title: noteTitle(n.text), preview: notePreview(n.text),
          when: d === today ? formatTime(n.updated, lang) : dayLabel(d, today, lang, primary),
          pinned: n.pinned, dark, first: i === 0, last: i === group.length - 1,
        },
      })
    })
    if (pinned.length > 0) {
      items.push({ type: 'header', key: 'pinned', data: { title: `${tr('pinned', lang)} · ${digits(pinned.length, lang)}`, dark } })
      push(pinned)
    }
    if (rest.length > 0) {
      if (pinned.length > 0) items.push({ type: 'header', key: 'others', data: { title: tr('others', lang), dark } })
      push(rest)
    }
    if (list.length === 0) items.push({ type: 'empty', key: 'empty', data: { title: q === '' ? tr('noNotes', lang) : '—', body: q === '' ? tr('noNotesBody', lang) : '', dark } })
    source.replaceData(items, filled.current)
    filled.current = true
  }, [source, version, query, lang, primary, t.dark])

  const newNote = () => once(() => nav.push('Note', { id: createNote().id }))

  return (
    <Page header={<Header title={tr('notes', lang)} actions={<IconButton icon="settings" onPress={() => once(() => nav.push('Settings'))} />} />}>
      <View layout={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: 16, paddingRight: 8, gap: 10 }} style={{ background: t.groupedCard, cornerRadius: 24 }}>
          <Icon name="search" size={20} color={t.iconMuted} />
          <TextInput placeholder={tr('searchNotes', lang)} onTextChanged={(c) => setQuery(c.text)} layout={{ flex: 1, height: 44 }} />
        </View>
      </View>
      <View layout={{ flex: 1 }}>
        <List dataSource={source} renderers={renderers} layout={{ flex: 1 }} contentPadding={{ bottom: 96 }} showsVerticalScrollIndicator={false} />
        <KeyboardDismissLayer />
      </View>
      <Pressable
        onPress={newNote}
        haptic="light"
        pressScale={0.88}
        layout={{ position: 'absolute', right: 20, bottom: 20, width: 60, height: 60, alignItems: 'center', justifyContent: 'center' }}
        style={{ background: t.primary, cornerRadius: 20, boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 16, color: t.dark ? '#00000099' : '#1b4ed855' }] }}
      >
        <Icon name="pencil" size={26} color={t.onPrimary} />
      </Pressable>
    </Page>
  )
}

function SectionTitle({ title }: { title: string }) {
  const t = useTheme()
  return <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 6 }}>{title}</T>
}

function NoteRow({ id, title, preview, when, pinned, first, last }: Rows['note']) {
  const t = useTheme()
  const corners = first && last ? undefined : first ? (['topLeft', 'topRight'] as const) : last ? (['bottomLeft', 'bottomRight'] as const) : ([] as const)
  return (
    <View layout={{ paddingHorizontal: 16, marginTop: first ? 8 : 0 }}>
      <SwipeRow
        resetKey={id}
        surface={t.groupedCard}
        cornerRadius={20}
        maskedCorners={corners === undefined ? undefined : [...corners]}
        start={{ icon: pinned ? 'pin' : 'pinned', color: '#ffffff', background: t.primary, run: () => actions.pin(id) }}
        end={{ icon: 'trash', color: '#ffffff', background: t.danger, run: () => actions.remove(id) }}
      >
      <Pressable
        onPress={() => actions.open(id)}
        onLongPress={() => actions.pin(id)}
        pressScale={0.985}
        layout={{ paddingHorizontal: 16, paddingVertical: 14, gap: 3 }}
      >
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T weight="semibold" color={t.foreground} numberOfLines={1} layout={{ flex: 1 }}>{title}</T>
          {pinned && <Icon name="pinned" size={16} color={t.primaryText} />}
        </View>
        <View layout={{ flexDirection: 'row', gap: 8 }}>
          <T size="sm" color={t.muted} numberOfLines={1}>{when}</T>
          {preview !== '' && <T size="sm" color={t.secondary} numberOfLines={1} layout={{ flex: 1 }}>{preview}</T>}
        </View>
      </Pressable>
      </SwipeRow>
      {!last && <View layout={{ height: 1, marginLeft: 16 }} style={{ background: t.separator }} />}
    </View>
  )
}

export type { Lang }
