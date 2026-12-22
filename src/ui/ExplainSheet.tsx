/**
 * What a tithi, festival or panchang word means, in a sheet: a title, one line, a few short
 * paragraphs and small fact rows.
 */

import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { patroDate } from '../lib/tithiRepeat'
import { tithiName } from '../lib/astro'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { orgProfile } from '../state/sync'
import { FESTIVALS, TERMS, TITHIS, festivalExplainer, type Explainer } from '../lib/explain'
import { festivalIcon } from '../lib/festivalIcons'
import { festivalKey, type Festival } from '../lib/festivals'
import { tr, type Lang } from '../lib/i18n'
import { Separator } from './components'
import { EventMark } from './EventMark'
import { Icon } from './Icon'
import { MoonGlyph } from './MoonGlyph'
import { presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

export type Topic =
  | { readonly kind: 'tithi'; readonly tithi: number; readonly note?: string }
  | { readonly kind: 'festival'; readonly f: Festival }
  | { readonly kind: 'term'; readonly key: string }

const TERM_TITLE: Record<string, { en: string; ne: string }> = {
  'tithi': { en: 'Tithi', ne: 'तिथि' },
  'paksha': { en: 'Paksha', ne: 'पक्ष' },
  'shukla': { en: 'Shukla paksha', ne: 'शुक्ल पक्ष' },
  'krishna': { en: 'Krishna paksha', ne: 'कृष्ण पक्ष' },
  'lunar-month': { en: 'Lunar month', ne: 'चान्द्र महिना' },
  'adhik-maas': { en: 'Adhik maas', ne: 'अधिक मास' },
  'sankranti': { en: 'Sankranti', ne: 'संक्रान्ति' },
  'purnima': { en: 'Purnima', ne: 'पूर्णिमा' },
  'aunsi': { en: 'Aunsi', ne: 'औंसी' },
  'ekadashi': { en: 'Ekadashi', ne: 'एकादशी' },
  'vriddhi': { en: 'Repeated tithi', ne: 'तिथि वृद्धि' },
  'kshaya': { en: 'Skipped tithi', ne: 'तिथि क्षय' },
  'sunrise-rule': { en: 'The sunrise rule', ne: 'उदया तिथि' },
  'bs': { en: 'Bikram Sambat', ne: 'विक्रम संवत्' },
  'nepal-sambat': { en: 'Nepal Sambat', ne: 'नेपाल संवत्' },
}

function entry(topic: Topic): Explainer | undefined {
  if (topic.kind === 'tithi') return TITHIS[topic.tithi]
  if (topic.kind === 'festival') {
    const b = basics(topic.f)
    const e = festivalExplainer(topic.f.en) ?? FESTIVALS[festivalKey(topic.f.en)]
    // Every event shows its own date and tithi first, then what is special about it.
    return e === undefined ? b : { ...e, facts: [...b.facts!.slice(0, 2), ...(e.facts ?? [])] }
  }
  return TERMS[topic.key]
}

function title(topic: Topic, lang: Lang): string {
  if (topic.kind === 'tithi') return tithiName(topic.tithi, lang === 'ne')
  if (topic.kind === 'festival') return lang === 'ne' ? topic.f.ne : topic.f.en
  return TERM_TITLE[topic.key]?.[lang] ?? topic.key
}

/** Every event explains at least its date, tithi, whether it is a holiday and who added it. */
function basics(f: Festival): Explainer {
  const both = (fn: (l: Lang) => string) => ({ en: fn('en'), ne: fn('ne') })
  const date = both((l) => `${weekdayName(f.day, l)}, ${bsLabel(f.day, l, true)} · ${adLabel(f.day, l, true)}`)
  const tithi = both(l => patroDate(f.day, l).full)
  const org = f.source !== undefined && f.source !== 'core' ? orgProfile(f.source)?.name : undefined
  const kind = f.worked === true ? { en: 'Public holiday, a working day for me', ne: 'सार्वजनिक बिदा, मेरो लागि कार्यदिन' }
    : f.holiday ? { en: 'Public holiday', ne: 'सार्वजनिक बिदा' } : { en: 'Observance', ne: 'पर्व' }
  const facts = [
    { label: { en: 'Date', ne: 'मिति' }, value: date },
    { label: { en: 'Tithi', ne: 'तिथि' }, value: tithi },
    { label: { en: 'Type', ne: 'प्रकार' }, value: kind },
    ...(org !== undefined ? [{ label: { en: 'From', ne: 'स्रोत' }, value: { en: org, ne: org } }] : []),
  ]
  const note = f.note ?? ''
  return { summary: note !== '' ? { en: note, ne: note } : kind, body: { en: [], ne: [] }, facts }
}

/** True when there is something to show, so a caller only makes a row tappable when it explains. */
export function canExplain(topic: Topic): boolean {
  return entry(topic) !== undefined
}

/** Rough height in points: about 40 characters a line, 22 points a line, plus the header and facts. */
function estimate(topic: Topic, lang: Lang): number {
  const e = entry(topic)
  if (e === undefined) return 0
  const text = [e.summary[lang], ...e.body[lang]]
  const lines = text.reduce((n, p) => n + Math.ceil(p.length / 40), 0)
  return 70 + lines * 22 + text.length * 14 + (e.facts?.length ?? 0) * 44
}

const MAX = 520

export function explain(topic: Topic, lang: Lang) {
  if (!canExplain(topic)) return
  // Short pages sit in a plain sheet; only pages taller than the sheet scroll.
  const scrolls = estimate(topic, lang) > MAX
  presentSheet(<ExplainSheet topic={topic} lang={lang} scrolls={scrolls} />, { scrolls })
}

function ExplainSheet({ topic, lang, scrolls }: { topic: Topic; lang: Lang; scrolls: boolean }) {
  const t = useTheme()
  const e = entry(topic)
  const paksha = topic.kind === 'tithi' ? `${tr(topic.tithi < 15 ? 'shukla' : 'krishna', lang)} ${tr('paksha', lang)}` : undefined

  const body = (
      <>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {topic.kind === 'tithi'
            ? (
              <View layout={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.groupedCard, cornerRadius: 16 }}>
                <MoonGlyph tithi={topic.tithi} size={40} dark={t.dark} sphere />
              </View>
            )
            : (
              <EventMark source={topic.kind === 'festival' ? topic.f.source : undefined} icon={topic.kind === 'festival' ? festivalIcon(topic.f) : 'book'}
                size={26} color={t.foreground} tile={{ size: 52, radius: 16, background: t.groupedCard }} />
            )}
          <View layout={{ flex: 1, gap: 2 }}>
            <T size="title" weight="bold">{title(topic, lang)}</T>
            {paksha !== undefined && <T size="sm" color={t.secondary}>{paksha}</T>}
          </View>
        </View>

        {e !== undefined && <T weight="medium">{e.summary[lang]}</T>}
        {topic.kind === 'tithi' && topic.note !== undefined && (
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 40 }} style={{ background: t.groupedCard, cornerRadius: 12 }}>
            <Icon name="clock" size={20} color={t.secondary} />
            <T size="sm" color={t.foreground} layout={{ flex: 1 }}>{topic.note}</T>
          </View>
        )}
        {e?.body[lang].map((p, i) => <T key={i} color={t.secondary}>{p}</T>)}

        {e?.facts !== undefined && e.facts.length > 0 && (
          <View style={{ background: t.groupedCard, cornerRadius: 16 }} layout={{ overflow: 'hidden' }}>
            {e.facts.map((fact, i) => (
              <View key={i}>
                {i > 0 && <Separator inset={14} />}
                <View layout={{ flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 11 }}>
                  <T size="sm" color={t.secondary} layout={{ width: '34%' }}>{fact.label[lang]}</T>
                  <T size="sm" weight="medium" layout={{ flex: 1 }}>{fact.value[lang]}</T>
                </View>
              </View>
            ))}
          </View>
        )}

      </>
  )
  const pad = { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 24, gap: 14 } as const
  if (!scrolls) return <View layout={pad}>{body}</View>
  return (
    <ScrollView layout={{ height: MAX, flex: 0 }} showsVerticalScrollIndicator={false}>
      <ScrollViewContent layout={{ ...pad, paddingBottom: 32 }}>{body}</ScrollViewContent>
    </ScrollView>
  )
}
