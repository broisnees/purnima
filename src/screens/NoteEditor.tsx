import { useEffect, useRef, useState } from 'react'
import { TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { dateToDay, todayDay } from '../lib/bs'
import { dayLabel, formatTime } from '../lib/format'
import { plural, tr } from '../lib/i18n'
import { deleteNote, discardIfEmpty, getNote, restoreNote, togglePin, updateNoteText, useNotesVersion } from '../state/notes'
import { haptic } from '../ui/feedback'
import { showToast } from '../ui/toast'
import { useSettings } from '../state/settings'
import { Header, IconButton, Page, useKeyboard } from '../ui/components'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import type { RootNav, RootRoutes } from './routes'

const SAVE_DELAY_MS = 400

/** Opens straight into typing. Saves while you type (debounced) and when you leave. */
export function NoteEditor({ route }: { route: { params: RootRoutes['Note'] } }) {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  useNotesVersion()
  const { id } = route.params
  const note = getNote(id)
  const keyboard = useKeyboard((inset) => inset)
  const input = useRef<TextInputRef>(null)
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [chars, setChars] = useState(note?.text.length ?? 0)

  const flush = () => {
    clearTimeout(timer.current)
    if (pending.current !== null) {
      updateNoteText(id, pending.current)
      pending.current = null
    }
  }

  useEffect(() => {
    if ((note?.text ?? '') === '') setTimeout(() => input.current?.focus(), 200)
    return () => {
      flush()
      discardIfEmpty(id)
    }
  }, [])

  const updated = note?.updated ?? Date.now()
  const d = dateToDay(new Date(updated))
  const when = `${dayLabel(d, todayDay(), lang, primary)} · ${formatTime(updated, lang)}`

  const header = (
    <Header
      title={tr('note', lang)}
      subtitle={when}
      leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}
      actions={
        <>
          <IconButton icon={note?.pinned ? 'pinned' : 'pin'} color={note?.pinned ? t.primaryText : t.icon} onPress={() => { flush(); haptic('light'); togglePin(id) }} keepKeyboard />
          <IconButton icon="trash" onPress={() => {
            // Keep what was typed: Undo brings back the latest text, not the last debounced save.
            flush()
            const n = deleteNote(id)
            nav.goBack()
            if (n !== undefined && n.text.trim() !== '') showToast(tr('noteDeleted', lang), { label: tr('undo', lang), run: () => restoreNote(n) }, 'delete')
          }} />
        </>
      }
    />
  )

  return (
    <Page header={header}>
      <View layout={{ flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 + keyboard }}>
        <TextInput
          ref={input}
          multiline
          defaultValue={note?.text ?? ''}
          placeholder={tr('startWriting', lang)}
          layout={{ flex: 1 }}
          onTextChanged={(c) => {
            pending.current = c.text
            setChars(c.text.length)
            clearTimeout(timer.current)
            timer.current = setTimeout(flush, SAVE_DELAY_MS)
          }}
        />
        <T size="caption" color={t.muted} textAlign="end">{plural(chars, 'character', lang)}</T>
      </View>
    </Page>
  )
}
