/**
 * Days I name myself: exams, leave, a trip. A mark is a name with a colour and the days it is on. They join the
 * calendar as events of the source `mine`, so every view, the search and the day card show them like the rest.
 */

import { useSyncExternalStore } from 'react'
import type { Festival } from '../lib/festivals'
import { tr, type Lang } from '../lib/i18n'
import { setMine } from '../lib/remote'
import { showToast } from '../ui/toast'
import { Signal, newId, settingsStore } from './storage'
import { calendarDataChanged } from './sync'

export interface Mark {
  readonly id: string
  readonly en: string
  readonly ne: string
  readonly color: string
  readonly icon?: string
  readonly days: readonly number[]
}

const KEY = 'marks'
const COLORS = ['#7c3aed', '#0891b2', '#e8590c', '#d6336c', '#2563eb', '#0e9f6e', '#ca8a04'] as const

/** Ready to use, so the first exam takes two taps. */
const START: readonly Mark[] = [
  { id: 'exam', en: 'Exam', ne: 'परीक्षा', color: COLORS[0], icon: 'pencil', days: [] },
  { id: 'leave', en: 'Leave', ne: 'बिदा', color: COLORS[1], icon: 'coffee', days: [] },
  { id: 'trip', en: 'Trip', ne: 'यात्रा', color: COLORS[2], icon: 'plane', days: [] },
  { id: 'deadline', en: 'Deadline', ne: 'अन्तिम मिति', color: COLORS[3], icon: 'flag', days: [] },
]

function load(): readonly Mark[] {
  try {
    const raw = JSON.parse(settingsStore.getString(KEY) ?? 'null') as unknown
    return Array.isArray(raw) ? (raw as Mark[]).filter((m) => typeof m.id === 'string' && Array.isArray(m.days)) : START
  } catch {
    return START
  }
}

let marks = load()
const signal = new Signal()

function publish() {
  const out = new Map<number, Festival[]>()
  for (const m of marks) {
    for (const day of m.days) {
      const f: Festival = { day, en: m.en, ne: m.ne, holiday: false, source: 'mine', id: `mine.${m.id}`, icon: m.icon, color: m.color }
      const list = out.get(day)
      if (list === undefined) out.set(day, [f])
      else list.push(f)
    }
  }
  setMine(out)
}
publish()

function set(next: readonly Mark[]) {
  marks = next
  settingsStore.set(KEY, JSON.stringify(next))
  publish()
  signal.emit()
  calendarDataChanged()
}

const read = () => marks
export function useMarks(): readonly Mark[] {
  return useSyncExternalStore(signal.subscribe, read)
}

/** Puts the mark on a day, or takes it off again. */
export function toggleMark(id: string, day: number) {
  set(marks.map((m) => (m.id !== id ? m : { ...m, days: m.days.includes(day) ? m.days.filter((d) => d !== day) : [...m.days, day].sort((a, b) => a - b) })))
}

/** Puts the mark on every day from one to another, or takes it off them. */
export function markDays(id: string, first: number, last: number, on: boolean) {
  set(marks.map((m) => {
    if (m.id !== id) return m
    const days = m.days.filter((d) => d < first || d > last)
    if (on) for (let d = first; d <= last; d++) days.push(d)
    return { ...m, days: days.sort((a, b) => a - b) }
  }))
}

/** Takes the mark off these days; the name stays for the next time. */
export function clearDaysWithUndo(id: string, first: number, last: number, lang: Lang) {
  const before = marks
  const m = before.find((x) => x.id === id)
  if (m === undefined) return
  markDays(id, first, last, false)
  showToast(`${lang === 'ne' ? m.ne : m.en}: ${tr('markRemoved', lang)}`, { label: tr('undo', lang), run: () => set(before) }, 'info')
}

/** The mark behind an event of the source `mine`. */
export const markIdOf = (festivalId: string | undefined) => (festivalId?.startsWith('mine.') ? festivalId.slice(5) : undefined)

export interface MarkRun {
  readonly mark: Mark
  readonly first: number
  readonly last: number
}

/** Days in a row under one name are one event. The ones that touch these days, in date order. */
export function markRuns(list: readonly Mark[], from: number, to: number): MarkRun[] {
  const out: MarkRun[] = []
  for (const mark of list) {
    let i = 0
    while (i < mark.days.length) {
      let j = i
      while (j + 1 < mark.days.length && mark.days[j + 1] === mark.days[j]! + 1) j++
      if (mark.days[j]! >= from && mark.days[i]! <= to) out.push({ mark, first: mark.days[i]!, last: mark.days[j]! })
      i = j + 1
    }
  }
  return out.sort((a, b) => a.first - b.first)
}

/** A new name, or the one that already has it. It goes before the others. The colour is the next one not in use. */
export function addMark(name: string): string {
  const title = name.trim()
  const same = marks.find((m) => m.en.toLowerCase() === title.toLowerCase() || m.ne === title)
  if (same !== undefined) return same.id
  const id = newId()
  const color = COLORS.find((c) => marks.every((m) => m.color !== c)) ?? COLORS[marks.length % COLORS.length]!
  set([{ id, en: title, ne: title, color, days: [] }, ...marks])
  return id
}

export function removeMarkWithUndo(id: string, lang: Lang) {
  const before = marks
  const gone = before.find((m) => m.id === id)
  if (gone === undefined) return
  set(before.filter((m) => m.id !== id))
  if (marking === id) setMarking(marks[0]?.id ?? '')
  showToast(`${lang === 'ne' ? gone.ne : gone.en}: ${tr('markRemoved', lang)}`, { label: tr('undo', lang), run: () => set(before) }, 'info')
}

// Marking many days: while a mark is chosen, a tap on the grid marks the day instead of opening it.
let marking: string | null = null
const markingSignal = new Signal()
const readMarking = () => marking
export function setMarking(id: string | null) {
  marking = id
  markingSignal.emit()
}
export function startMarking() {
  setMarking(marks[0]?.id ?? '')
}
/** The mark a tap puts on a day now; null when not marking. */
export function useMarking(): string | null {
  return useSyncExternalStore(markingSignal.subscribe, readMarking)
}
