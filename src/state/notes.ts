import { useSyncExternalStore } from 'react'
import { Signal, newId, notesStore } from './storage'

export interface Note {
  readonly id: string
  readonly text: string
  readonly pinned: boolean
  readonly created: number
  readonly updated: number
}

// Parsed on first use, not at import: the calendar opens without paying for every note.
let loaded: Map<string, Note> | null = null
function store(): Map<string, Note> {
  if (loaded !== null) return loaded
  loaded = new Map()
  for (const key of notesStore.getAllKeys()) {
    try {
      const n = JSON.parse(notesStore.getString(key) ?? '') as Note
      if (n && typeof n.text === 'string') loaded.set(n.id, n)
    } catch {}
  }
  return loaded
}

const signal = new Signal()
let sorted: readonly Note[] | null = null

/** Pinned first, then most recently edited. Rebuilt only after a change. */
export function allNotes(): readonly Note[] {
  if (sorted === null) {
    sorted = [...store().values()].sort((a, b) => (a.pinned === b.pinned ? b.updated - a.updated : a.pinned ? -1 : 1))
  }
  return sorted
}

export function getNote(id: string): Note | undefined {
  return store().get(id)
}

function put(n: Note) {
  store().set(n.id, n)
  notesStore.set(n.id, JSON.stringify(n))
  sorted = null
  signal.emit()
}

export function createNote(text = ''): Note {
  const now = Date.now()
  const n: Note = { id: newId(), text, pinned: false, created: now, updated: now }
  // An empty draft is kept in memory only; it is written once it has text.
  store().set(n.id, n)
  sorted = null
  if (text !== '') put(n)
  return n
}

export function updateNoteText(id: string, text: string) {
  const n = store().get(id)
  if (n === undefined || n.text === text) return
  put({ ...n, text, updated: Date.now() })
}

export function togglePin(id: string) {
  const n = store().get(id)
  if (n !== undefined) put({ ...n, pinned: !n.pinned })
}

/** Deletes a note and returns it, so the caller can offer Undo. */
export function deleteNote(id: string): Note | undefined {
  const n = store().get(id)
  if (n === undefined || !store().delete(id)) return undefined
  notesStore.remove(id)
  sorted = null
  signal.emit()
  return n
}

/** Puts a deleted note back exactly as it was (Undo). Idempotent. */
export function restoreNote(n: Note) {
  if (store().has(n.id)) return
  put(n)
}

/** Drops a note that was opened but never written to. */
export function discardIfEmpty(id: string) {
  const n = store().get(id)
  if (n !== undefined && n.text.trim() === '') deleteNote(id)
}

export function useNotesVersion(): number {
  return useSyncExternalStore(signal.subscribe, signal.getVersion)
}

export function noteTitle(text: string): string {
  const line = text.trimStart().split('\n', 1)[0] ?? ''
  return line.length > 80 ? line.slice(0, 80) : line
}

export function notePreview(text: string): string {
  const t = text.trimStart()
  const nl = t.indexOf('\n')
  if (nl < 0) return ''
  return t.slice(nl + 1, nl + 200).replace(/\s+/g, ' ').trim()
}
