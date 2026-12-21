/**
 * The web calendar page. One month renders in a single pass into one innerHTML write; selecting a
 * day only flips two cells and redraws the side panel. Festival write-ups load in their own chunk.
 */
import { dayToAd, dayToBs, todayDay } from '../../../src/lib/bs'
import { tithiName } from '../../../src/lib/astro'
import type { Festival } from '../../../src/lib/festivals'
import { AD_MONTHS, BS_MONTHS, digits, tr, WEEKDAYS, WEEKDAYS_SHORT } from '../../../src/lib/i18n'
import {
  addMonths, dayDetail, dayHash, inRange, type Lang, month, monthOf, type MonthModel, type MonthRef, parseDayHash,
  type Primary, WEEK_START, yearRange,
} from './data'

type Explain = typeof import('../../../src/lib/explain')

const WEB = {
  today: { en: 'Today', ne: 'आज' },
  prev: { en: 'Previous month', ne: 'अघिल्लो महिना' },
  next: { en: 'Next month', ne: 'अर्को महिना' },
  month: { en: 'Month', ne: 'महिना' },
  year: { en: 'Year', ne: 'वर्ष' },
  calendar: { en: 'Calendar', ne: 'पात्रो' },
  language: { en: 'Language', ne: 'भाषा' },
  install: { en: 'Install', ne: 'इन्स्टल' },
  go: { en: 'Go', ne: 'जाऊ' },
  chooseMonth: { en: 'Choose month and year', ne: 'महिना र वर्ष छान्नुहोस्' },
  goToDate: { en: 'Go to date, YYYY-MM-DD', ne: 'मितिमा जानुहोस्, YYYY-MM-DD' },
  theme: { en: 'Theme', ne: 'रङ' },
  light: { en: 'Light', ne: 'उज्यालो' },
  dark: { en: 'Dark', ne: 'अँध्यारो' },
  system: { en: 'Match system', ne: 'फोन जस्तै' },
  observances: { en: 'Observances', ne: 'पर्व र दिवस' },
  none: { en: 'No festivals or observances', ne: 'कुनै पर्व वा दिवस छैन' },
  times: { en: 'Tithi times · Nepal time', ne: 'तिथिको समय · नेपाल समय' },
  publicHoliday: { en: 'Public holiday', ne: 'सार्वजनिक बिदा' },
  weekend: { en: 'Weekly holiday', ne: 'साप्ताहिक बिदा' },
  todayTag: { en: 'Today', ne: 'आज' },
  note: {
    en: 'Tithi labels for 2067 to 2083 BS follow the published calendar. Other years are calculated for sunrise in Kathmandu. Tithi times are calculated to the minute in Nepal time. Future holidays may change.',
    ne: '२०६७ देखि २०८३ सालसम्मका तिथि प्रकाशित पात्रो अनुसार छन्। अन्य वर्षका तिथि काठमाडौंको सूर्योदयका आधारमा गणना गरिएका छन्। तिथिको समय नेपाल समयअनुसार मिनेटसम्म गणना गरिएको हो। आगामी बिदा फेरिन सक्छन्।',
  },
} as const
const w = (key: keyof typeof WEB) => WEB[key][state.lang]

const SETTINGS = 'purnima.calendar'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const els = {
  rows: $<HTMLDivElement>('rows'),
  wk: $<HTMLDivElement>('wk'),
  panel: $<HTMLElement>('panel'),
  title: $<HTMLHeadingElement>('title'),
  pick: $<HTMLButtonElement>('pick'),
  pickLabel: $<HTMLSpanElement>('pickLabel'),
  picker: $<HTMLDivElement>('picker'),
  pickYear: $<HTMLInputElement>('pickYear'),
  pickMonths: $<HTMLDivElement>('pickMonths'),
  pickDate: $<HTMLInputElement>('pickDate'),
  pickGo: $<HTMLFormElement>('pickGo'),
  pickToday: $<HTMLButtonElement>('pickToday'),
  other: $<HTMLSpanElement>('other'),
  prev: $<HTMLButtonElement>('prev'),
  next: $<HTMLButtonElement>('next'),
  today: $<HTMLButtonElement>('today'),
  cal: $<HTMLDivElement>('cal'),
  lang: $<HTMLDivElement>('lang'),
  install: $<HTMLButtonElement>('install'),
  theme: $<HTMLDivElement>('theme'),
}

type Theme = 'light' | 'dark' | 'system'
const lightQuery = matchMedia('(prefers-color-scheme: light)')
let theme: Theme = (() => {
  try {
    const t = (JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as { theme?: unknown }).theme
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system'
  }
})()

/** Applies my theme choice; "system" follows the device and keeps following it. */
function applyTheme() {
  const light = theme === 'light' || (theme === 'system' && lightQuery.matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  $<HTMLMetaElement>('theme-color').content = light ? '#fafafa' : '#0a0a0a'
  for (const b of els.theme.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === theme))
}
lightQuery.addEventListener('change', () => { if (theme === 'system') applyTheme() })
els.theme.addEventListener('click', (e) => {
  const v = (e.target as Element).closest('button')?.dataset.v as Theme | undefined
  if (v === undefined || v === theme) return
  theme = v
  applyTheme()
  save()
})
applyTheme()

function loadSettings(): { primary: Primary; lang: Lang } {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as { primary?: unknown; lang?: unknown }
    return {
      primary: s.primary === 'ad' ? 'ad' : 'bs',
      lang: s.lang === 'ne' || s.lang === 'en' ? s.lang : navigator.language.toLowerCase().startsWith('ne') ? 'ne' : 'en',
    }
  } catch {
    return { primary: 'bs', lang: 'en' }
  }
}

const settings = loadSettings()
const today0 = todayDay()
const state = {
  primary: settings.primary,
  lang: settings.lang,
  today: today0,
  selected: today0,
  ref: monthOf(today0, settings.primary) as MonthRef,
  model: null as MonthModel | null,
  /** Header text and pickers depend on (primary, lang) only, so they rebuild only when those change. */
  chrome: '',
  /** Direction of the next month change, for the slide: -1, 0 or 1. */
  dir: 0,
}
let explain: Explain | null = null

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'))
const monthName = (primary: Primary, m: number, lang: Lang) => (primary === 'bs' ? BS_MONTHS[lang][m - 1] : AD_MONTHS[lang][m - 1])!
const name = (f: Festival, lang: Lang) => (lang === 'ne' ? f.ne : f.en)

function fullDate(day: number, primary: Primary, lang: Lang): string {
  const p = primary === 'bs' ? dayToBs(day) : dayToAd(day)
  if (p === null) return ''
  return lang === 'ne' ? `${monthName(primary, p.m, lang)} ${digits(p.d, lang)}, ${digits(p.y, lang)}` : `${monthName(primary, p.m, lang)} ${p.d}, ${p.y}`
}

/** "Dec 2026 / Jan 2027" under a BS month, "Mangsir / Poush 2083" under an AD month. */
function otherSpan(model: MonthModel, primary: Primary, lang: Lang): string {
  const other: Primary = primary === 'bs' ? 'ad' : 'bs'
  const a = other === 'bs' ? dayToBs(model.first) : dayToAd(model.first)
  const b = other === 'bs' ? dayToBs(model.last) : dayToAd(model.last)
  if (a === null || b === null) return ''
  const label = (p: { y: number; m: number }, year: boolean) => `${monthName(other, p.m, lang)}${year ? ` ${digits(p.y, lang)}` : ''}`
  if (a.m === b.m && a.y === b.y) return label(a, true)
  return `${label(a, a.y !== b.y)} / ${label(b, true)}`
}

function setChrome() {
  const key = `${state.primary}:${state.lang}`
  if (state.chrome === key) return
  state.chrome = key
  const { primary, lang } = state
  document.documentElement.lang = lang
  const months = primary === 'bs' ? BS_MONTHS[lang] : AD_MONTHS[lang]
  els.pickMonths.innerHTML = months.map((m, i) => `<button type="button" role="gridcell" data-m="${i + 1}">${esc(m)}</button>`).join('')
  els.pickDate.placeholder = primary === 'bs' ? '2083-09-09' : '2026-12-24'
  els.pickToday.textContent = w('today')
  $<HTMLButtonElement>('pickGoBtn').textContent = w('go')
  const days = WEEKDAYS_SHORT[lang]
  let head = ''
  for (let i = 0; i < 7; i++) {
    const d = (WEEK_START + i) % 7
    head += `<div role="columnheader" aria-label="${WEEKDAYS[lang][d]}">${days[d]}</div>`
  }
  els.wk.innerHTML = head
  els.today.textContent = w('today')
  els.prev.setAttribute('aria-label', w('prev'))
  els.next.setAttribute('aria-label', w('next'))
  els.pick.setAttribute('aria-label', w('chooseMonth'))
  els.pickYear.setAttribute('aria-label', w('year'))
  els.pickDate.setAttribute('aria-label', w('goToDate'))
  els.cal.setAttribute('aria-label', w('calendar'))
  els.lang.setAttribute('aria-label', w('language'))
  els.install.querySelector('span')!.textContent = w('install')
  els.theme.setAttribute('aria-label', w('theme'))
  for (const b of els.theme.querySelectorAll('button')) {
    const v = b.dataset.v as Theme
    b.setAttribute('aria-label', w(v))
    b.title = w(v)
    b.setAttribute('aria-pressed', String(v === theme))
  }
  for (const b of els.cal.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === primary))
  for (const b of els.lang.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === lang))
}

/** One pass over the month's cells into one string, then one DOM write. */
function renderMonth() {
  setChrome()
  const { primary, lang, ref, selected, today } = state
  const model = month(ref, primary)
  state.model = model
  const ne = lang === 'ne'
  const title = `${monthName(primary, ref.m, lang)} ${digits(ref.y, lang)}`
  els.title.textContent = title
  els.pickLabel.textContent = title
  const dir = state.dir
  state.dir = 0
  els.rows.classList.remove('go-next', 'go-prev')
  if (dir !== 0) {
    void els.rows.offsetWidth // restart the slide
    els.rows.classList.add(dir > 0 ? 'go-next' : 'go-prev')
  }
  els.other.textContent = otherSpan(model, primary, lang)
  document.title = `${title} · Purnima`

  const cells = model.cells
  const otherPrimary: Primary = primary === 'bs' ? 'ad' : 'bs'
  let html = ''
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]!
    if (i % 7 === 0) html += '<div class="row" role="row">'
    const red = c.holiday || c.weekend
    const sel = c.day === selected
    let cls = 'c'
    if (!c.inMonth) cls += ' out'
    if (red) cls += ' red'
    if (c.day === today) cls += ' today'
    const otherNum = c.otherFirst ? `<b>${esc(monthName(otherPrimary, c.otherMonth, lang).slice(0, ne ? 4 : 3))}</b> ${digits(c.other, lang)}` : digits(c.other, lang)
    let body = ''
    let label = `${fullDate(c.day, primary, lang)}, ${WEEKDAYS[lang][(WEEK_START + (i % 7)) % 7]}`
    if (c.inMonth) {
      const t = tithiName(c.tithi, ne)
      body = `<div class="t">${t}</div>`
      label += `. ${t}`
      if (c.events.length > 0) {
        body += '<ul class="ev">'
        for (const f of c.events) {
          const n = esc(name(f, lang))
          body += f.holiday ? `<li class="h">${n}</li>` : `<li>${n}</li>`
          label += `. ${n}`
        }
        body += '</ul>'
      }
      if (red) label += `. ${c.holiday ? w('publicHoliday') : w('weekend')}`
    }
    html += `<div class="${cls}" role="gridcell" data-day="${c.day}" tabindex="${sel ? 0 : -1}" aria-selected="${sel}" aria-label="${label}"><span class="n">${digits(c.num, lang)}</span><span class="o" aria-hidden="true">${otherNum}</span>${body}</div>`
    if (i % 7 === 6) html += '</div>'
  }
  els.rows.style.setProperty('--rows', String(cells.length / 7))
  els.rows.innerHTML = html
}

function renderPanel() {
  const { selected: day, primary, lang } = state
  const model = state.model
  const cell = model?.cells.find((c) => c.day === day)
  const d = dayDetail(day, primary, lang, cell?.events ?? [])
  const other: Primary = primary === 'bs' ? 'ad' : 'bs'
  const now = Date.now()
  let tags = ''
  if (day === state.today) tags += `<span class="tag">${w('todayTag')}</span>`
  if (d.holiday) tags += `<span class="tag h">${w('publicHoliday')}</span>`
  if (d.weekend) tags += `<span class="tag h">${w('weekend')}</span>`
  let obs = ''
  for (const f of d.events) {
    const ex = explain?.festivalExplainer(f.en)
    const alt = lang === 'ne' ? f.en : f.ne
    obs += `<li${f.holiday ? ' class="h"' : ''}><b>${esc(name(f, lang))}</b>${alt !== name(f, lang) ? `<span lang="${lang === 'ne' ? 'en' : 'ne'}">${esc(alt)}</span>` : ''}${ex ? `<p>${esc(ex.summary[lang])}</p>` : ''}</li>`
  }
  let spans = ''
  for (const s of d.intervals) {
    const range = lang === 'ne' ? `${s.start} देखि ${s.end} सम्म` : `${s.start} to ${s.end}`
    spans += `<li${s.startMs <= now && now < s.endMs ? ' class="now"' : ''}><b>${esc(s.name)}</b><span>${esc(range)}</span></li>`
  }
  els.panel.innerHTML =
    `<p class="kicker">${d.weekday}</p><h2 id="day-title" tabindex="-1">${fullDate(day, primary, lang)}</h2>` +
    `<p class="sub">${fullDate(day, other, lang)}</p>${tags ? `<div class="tags">${tags}</div>` : ''}` +
    `<section><h3>${tr('tithiLabel', lang)}</h3><p class="tithi">${esc(d.tithi)}</p></section>` +
    `<section><h3>${w('observances')}</h3>${obs ? `<ul class="obs">${obs}</ul>` : `<p class="empty">${w('none')}</p>`}</section>` +
    `<section><h3>${w('times')}</h3><ol class="spans">${spans}</ol></section>` +
    `<p class="note">${w('note')}</p>`
}

function cellOf(day: number) {
  return els.rows.querySelector<HTMLElement>(`[data-day="${day}"]`)
}

function select(day: number, opts: { focus?: boolean; view?: MonthRef } = {}) {
  const prev = state.selected
  state.selected = day
  const model = state.model
  const view = opts.view ?? (model !== null && day >= model.first && day <= model.last ? null : monthOf(day, state.primary))
  if (view !== null && (model === null || view.y !== state.ref.y || view.m !== state.ref.m) && inRange(view, state.primary)) {
    state.ref = view
    renderMonth()
  } else if (prev !== day) {
    const a = cellOf(prev)
    if (a !== null) {
      a.setAttribute('aria-selected', 'false')
      a.tabIndex = -1
    }
    const b = cellOf(day)
    if (b !== null) {
      b.setAttribute('aria-selected', 'true')
      b.tabIndex = 0
    }
  }
  renderPanel()
  history.replaceState(null, '', `#${dayHash(day, state.primary)}`)
  if (opts.focus === true) cellOf(day)?.focus()
}

/** Moves the view by whole months and keeps the day of the month where it can. */
function shiftMonth(n: number, focus = false) {
  const ref = addMonths(state.ref, n)
  if (!inRange(ref, state.primary)) return
  state.dir = Math.sign(n)
  const model = month(ref, state.primary)
  const dom = state.model === null ? 1 : state.selected - state.model.first + 1
  select(model.first + Math.min(Math.max(dom, 1), model.last - model.first + 1) - 1, { focus, view: ref })
}

function save() {
  try {
    localStorage.setItem(SETTINGS, JSON.stringify({ primary: state.primary, lang: state.lang, theme }))
  } catch {}
}



function setPrimary(primary: Primary) {
  if (primary === state.primary) return
  state.primary = primary
  state.ref = monthOf(state.selected, primary)
  save()
  renderMonth()
  select(state.selected)
}

function setLang(lang: Lang) {
  if (lang === state.lang) return
  state.lang = lang
  save()
  renderMonth()
  renderPanel()
}

// Events: one delegated listener each, never one per cell.

els.rows.addEventListener('click', (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>('.c')
  if (cell === null) return
  select(Number(cell.dataset.day), { focus: true })
})

els.rows.addEventListener('keydown', (e) => {
  const day = state.selected
  const col = state.model === null ? 0 : (day - state.model.cells[0]!.day) % 7
  let next: number | null = null
  switch (e.key) {
    case 'ArrowLeft': next = day - 1; break
    case 'ArrowRight': next = day + 1; break
    case 'ArrowUp': next = day - 7; break
    case 'ArrowDown': next = day + 7; break
    case 'Home': next = e.ctrlKey ? (state.model?.first ?? day) : day - col; break
    case 'End': next = e.ctrlKey ? (state.model?.last ?? day) : day + 6 - col; break
    case 'PageUp': e.preventDefault(); shiftMonth(e.shiftKey ? -12 : -1, true); return
    case 'PageDown': e.preventDefault(); shiftMonth(e.shiftKey ? 12 : 1, true); return
    case 'Enter':
    case ' ':
      e.preventDefault()
      $<HTMLElement>('day-title')?.focus()
      return
    default: return
  }
  e.preventDefault()
  if (inRange(monthOf(next, state.primary), state.primary)) select(next, { focus: true })
})

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target as HTMLElement
  if (t.closest('select, input, textarea')) return
  if (e.key === 't' || e.key === 'T') select(todayDay(), { focus: els.rows.contains(t) })
  else if (!els.rows.contains(t) && (e.key === '[' || e.key === ']')) shiftMonth(e.key === '[' ? -1 : 1)
  else if (!els.rows.contains(t) && (e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); shiftMonth(e.key === 'PageUp' ? -1 : 1) }
})

els.prev.addEventListener('click', () => shiftMonth(-1))
els.next.addEventListener('click', () => shiftMonth(1))
els.today.addEventListener('click', () => {
  state.today = todayDay()
  state.dir = Math.sign(state.today - state.selected)
  select(state.today)
})
// ---- month and year finder ----
let pickY = 0
const toLatin = (v: string) => v.replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966)).trim()
function paintPicker() {
  const [y0, y1] = yearRange(state.primary)
  els.pickYear.value = digits(pickY, state.lang)
  els.pickYear.classList.remove('bad')
  $<HTMLButtonElement>('pyPrev').disabled = pickY <= y0
  $<HTMLButtonElement>('pyNext').disabled = pickY >= y1
  const now = monthOf(todayDay(), state.primary)
  for (const b of els.pickMonths.querySelectorAll<HTMLButtonElement>('button')) {
    const m = Number(b.dataset.m)
    b.setAttribute('aria-selected', String(pickY === state.ref.y && m === state.ref.m))
    b.classList.toggle('now', pickY === now.y && m === now.m)
    b.disabled = !inRange({ y: pickY, m }, state.primary)
  }
}
function openPicker() {
  pickY = state.ref.y
  paintPicker()
  els.pickDate.value = ''
  els.pickDate.classList.remove('bad')
  const r = els.pick.getBoundingClientRect()
  els.picker.style.top = `${r.bottom + 8}px`
  els.picker.style.left = `${Math.max(12, r.left)}px`
  els.picker.hidden = false
  els.pick.setAttribute('aria-expanded', 'true')
  els.pickMonths.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus()
}
function closePicker(focus = true) {
  if (els.picker.hidden) return
  els.picker.hidden = true
  els.pick.setAttribute('aria-expanded', 'false')
  if (focus) els.pick.focus()
}
function goTo(ref: MonthRef) {
  if (!inRange(ref, state.primary)) return
  shiftMonth((ref.y - state.ref.y) * 12 + (ref.m - state.ref.m))
}
els.pick.addEventListener('click', () => (els.picker.hidden ? openPicker() : closePicker()))
$<HTMLButtonElement>('pyPrev').addEventListener('click', () => { pickY--; paintPicker() })
$<HTMLButtonElement>('pyNext').addEventListener('click', () => { pickY++; paintPicker() })
els.pickYear.addEventListener('change', () => {
  const y = Number(toLatin(els.pickYear.value))
  const [y0, y1] = yearRange(state.primary)
  if (!Number.isInteger(y) || y < y0 || y > y1) { els.pickYear.classList.add('bad'); return }
  pickY = y
  paintPicker()
})
els.pickYear.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); pickY += e.key === 'ArrowUp' ? 1 : -1; paintPicker() }
  if (e.key === 'Enter') { e.preventDefault(); els.pickYear.dispatchEvent(new Event('change')) }
})
els.pickMonths.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-m]')
  if (b === null || b.disabled) return
  goTo({ y: pickY, m: Number(b.dataset.m) })
  closePicker()
})
els.pickMonths.addEventListener('keydown', (e) => {
  const k = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 } as Record<string, number>)[e.key]
  if (k === undefined) return
  e.preventDefault()
  const all = [...els.pickMonths.querySelectorAll<HTMLButtonElement>('button')]
  const i = all.indexOf(document.activeElement as HTMLButtonElement)
  all[Math.min(11, Math.max(0, (i < 0 ? 0 : i) + k))]?.focus()
})
els.pickGo.addEventListener('submit', (e) => {
  e.preventDefault()
  const hit = parseDayHash(`${state.primary}:${toLatin(els.pickDate.value).replace(/[/. ]/g, '-')}`)
  if (hit === null) { els.pickDate.classList.add('bad'); return }
  closePicker(false)
  state.dir = Math.sign(hit.day - state.selected)
  select(hit.day, { focus: true })
})
els.pickToday.addEventListener('click', () => {
  closePicker(false)
  state.today = todayDay()
  state.dir = Math.sign(state.today - state.selected)
  select(state.today, { focus: true })
})
els.picker.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closePicker() } })
document.addEventListener('pointerdown', (e) => {
  const t = e.target as Node
  if (!els.picker.hidden && !els.picker.contains(t) && !els.pick.contains(t)) closePicker(false)
})
addEventListener('resize', () => closePicker(false))

// ---- swipe between months on touch screens ----
let touch: { x: number; y: number; t: number } | null = null
els.rows.addEventListener('touchstart', (e) => {
  const p = e.touches[0]
  touch = e.touches.length === 1 && p !== undefined ? { x: p.clientX, y: p.clientY, t: e.timeStamp } : null
}, { passive: true })
els.rows.addEventListener('touchend', (e) => {
  const p = e.changedTouches[0]
  if (touch === null || p === undefined) return
  const dx = p.clientX - touch.x
  const dy = p.clientY - touch.y
  const fast = e.timeStamp - touch.t < 600
  touch = null
  if (fast && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx < 0 ? 1 : -1)
}, { passive: true })
els.cal.addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.v
  if (v === 'bs' || v === 'ad') setPrimary(v)
})
els.lang.addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.v
  if (v === 'en' || v === 'ne') setLang(v)
})

addEventListener('hashchange', () => {
  const hit = parseDayHash(location.hash)
  if (hit === null || (hit.day === state.selected && hit.primary === state.primary)) return
  if (hit.primary !== state.primary) {
    state.primary = hit.primary
    state.ref = monthOf(hit.day, hit.primary)
    state.selected = hit.day
    renderMonth()
    renderPanel()
  } else select(hit.day)
})

// The date only changes at midnight; check when the page comes back instead of polling.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  const now = todayDay()
  if (now === state.today) return
  state.today = now
  renderMonth()
  renderPanel()
})

let installEvent: (Event & { prompt(): Promise<void> }) | null = null
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvent = e as typeof installEvent
  els.install.hidden = false
})
els.install.addEventListener('click', () => {
  void installEvent?.prompt()
  installEvent = null
  els.install.hidden = true
})
addEventListener('appinstalled', () => {
  els.install.hidden = true
})

// First paint.

const initial = parseDayHash(location.hash)
if (initial !== null) {
  state.primary = initial.primary
  state.selected = initial.day
  state.ref = monthOf(initial.day, initial.primary)
}
renderMonth()
renderPanel()

// Write-ups and the service worker wait until the month is on screen. Importing the chunk now also
// means a later service worker update never leaves this tab without a file it still needs.
const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200))
idle(() => {
  void import('../../../src/lib/explain').then((m) => {
    explain = m
    renderPanel()
  })
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/calendar-sw.js', { scope: '/calendar' }).catch(() => {})
})
