import { useEffect, useRef, useState } from 'react'
import { Image, ScrollView, ScrollViewContent, TextInput, View, Keyboard, type TextInputRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import type { OrgProfile } from '../../shared/api'
import { DEFAULT_SERVER } from '../config'
import { plural, relativeMinutes, tr, type Lang, type StringKey } from '../lib/i18n'
import { updateSettings, useSettings } from '../state/settings'
import {
  cachedDirectory, follow, followedOrgs, getSyncStatus, joinWithCode, orgLogo, resetCursors, searchDirectory, syncNow, unfollow, useSyncVersion,
} from '../state/sync'
import { Header, IconButton, Page, Section, Separator, useKeyboard } from '../ui/components'
import { haptic } from '../ui/feedback'
import { Icon } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import { showToast } from '../ui/toast'
import type { RootNav } from './routes'

function ago(ms: number, lang: Lang): string {
  if (ms === 0) return '-'
  const min = Math.floor((Date.now() - ms) / 60_000)
  if (min < 1) return tr('justNow', lang).toLowerCase()
  if (min < 24 * 60) return relativeMinutes(-min, lang)
  return new Date(ms).toLocaleDateString()
}

/** The organisation's logo, or its initial on its colour until a logo arrives. */
export function OrgBadge({ org, slug, size = 40 }: { org?: OrgProfile; slug: string; size?: number }) {
  const logo = orgLogo(slug)
  const color = org?.color ?? '#71717b'
  if (logo !== undefined) {
    return (
      <View layout={{ width: size, height: size, overflow: 'hidden' }} style={{ cornerRadius: size * 0.3 }}>
        <Image image={logo} resizeMode="cover" recyclingKey={`${slug}:${org?.logo ?? ''}`} layout={{ width: size, height: size }} />
      </View>
    )
  }
  return (
    <View layout={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} style={{ background: color, cornerRadius: size * 0.3 }}>
      <T size={size * 0.42} weight="bold" color="#ffffff">{(org?.name ?? slug).slice(0, 1).toUpperCase()}</T>
    </View>
  )
}

/**
 * Follow schools, offices and local bodies. Their holidays and events join the calendar and stay
 * on the phone; a join code reaches a private calendar, the directory lists public ones.
 */
export function CalendarsScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const settings = useSettings()
  const { lang } = settings
  useSyncVersion()
  const status = getSyncStatus()
  const keyboard = useKeyboard((inset) => inset)
  const followed = followedOrgs()

  const [code, setCode] = useState('')
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState('')
  const codeInput = useRef<TextInputRef>(null)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly OrgProfile[]>(() => cachedDirectory())
  const [searchError, setSearchError] = useState(false)
  // Debounced directory search: one request per pause in typing, newest wins. Offline keeps cached list.
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => {
      searchDirectory(query)
        .then((orgs) => { if (live) { setResults(orgs); setSearchError(false) } })
        .catch(() => {
          if (!live) return
          setSearchError(true)
          const q = query.trim().toLowerCase()
          const cached = cachedDirectory()
          setResults(q === '' ? cached : cached.filter((o) => o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q)))
        })
    }, query === '' ? 0 : 300)
    return () => { live = false; clearTimeout(timer) }
  }, [query])

  useEffect(() => void syncNow(), [])

  const join = () => {
    if (joining || code.replace(/[^a-z0-9]/gi, '').length < 4) {
      haptic('warning')
      return
    }
    setJoining(true)
    setError('')
    joinWithCode(code)
      .then((org) => {
        haptic('success')
        codeInput.current?.setText('')
        setCode('')
        void Keyboard.dismiss({ animated: true })
        showToast(tr('joined', lang, org.name), undefined, 'follow')
      })
      .catch((e: unknown) => {
        haptic('warning')
        const msg = e instanceof Error ? e.message : ''
        setError(/not found|404/i.test(msg) ? tr('codeNotFound', lang) : msg || tr('codeNotFound', lang))
      })
      .finally(() => setJoining(false))
  }

  const statusLine = status.syncing
    ? tr('syncing', lang)
    : status.error !== '' ? tr('offline', lang) : `${tr('syncedAt', lang)} ${ago(status.lastSync, lang)}`

  const header = (
    <Header
      title={tr('calendars', lang)}
      subtitle={statusLine}
      leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}
      actions={<IconButton icon="cloud-download" onPress={() => void syncNow(true)} />}
    />
  )

  const followedSlugs = new Set(followed.map((f) => f.slug))

  return (
    <Page header={header}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false} onScroll={() => { if (keyboard > 0) void Keyboard.dismiss({ animated: true }) }}>
        <ScrollViewContent layout={{ padding: 16, gap: 20, paddingBottom: 40 + keyboard }}>
          <T size="sm" color={t.secondary} layout={{ paddingHorizontal: 4 }}>{tr('calendarsHint', lang)}</T>

          <Section title={tr('joinCode', lang)} footer={error !== '' ? error : undefined}>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 8, minHeight: 60 }}>
              <Icon name="users" size={20} color={t.iconMuted} />
              <TextInput
                ref={codeInput}
                placeholder={tr('codeOrLink', lang)}
                // A pasted invite link stays as typed; a code is uppercased and trimmed to its characters.
                onBeforeTextChange={(e) => (/[/:_]/.test(e.proposedText) ? e.proposedText.trim().slice(0, 200) : e.proposedText.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12))}
                onTextChanged={(c) => { setCode(c.text); if (error !== '') setError('') }}
                layout={{ flex: 1, height: 44 }}
              />
              <Pressable
                onPress={join}
                keepKeyboard
                haptic={false}
                pressScale={0.92}
                layout={{ minHeight: 40, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}
                style={{ background: code.length >= 4 ? t.primary : t.selected, cornerRadius: 20, opacity: joining ? 0.6 : 1 }}
              >
                <T size="sm" weight="semibold" color={code.length >= 4 ? t.onPrimary : t.secondary}>{joining ? tr('syncing', lang) : tr('join', lang)}</T>
              </Pressable>
            </View>
          </Section>

          {followed.length > 0 && (
            <Section title={tr('following', lang)}>
              {followed.map((f, i) => (
                <View key={f.slug}>
                  {i > 0 && <Separator inset={70} />}
                  <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16, paddingRight: 6, minHeight: 64 }}>
                    <OrgBadge org={f.profile} slug={f.slug} />
                    <View layout={{ flex: 1 }}>
                      <T weight="semibold" color={t.foreground} numberOfLines={1}>{f.profile?.name ?? f.slug}</T>
                      <T size="sm" color={t.secondary} numberOfLines={1}>
                        {`${f.profile !== undefined ? tr(`kind_${f.profile.kind}` as StringKey, lang) : '…'} · ${plural(f.events, 'event', lang)}`}
                      </T>
                    </View>
                    <IconButton icon="x" iconSize={18} color={t.iconMuted} onPress={() => {
                      unfollow(f.slug)
                      if (f.profile !== undefined) {
                        const profile = f.profile
                        showToast(`${tr('unfollow', lang)}: ${profile.name}`, { label: tr('undo', lang), run: () => follow(profile) }, 'skip')
                      }
                    }} />
                  </View>
                </View>
              ))}
            </Section>
          )}

          <Section title={tr('directory', lang)}>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, minHeight: 52 }}>
              <Icon name="search" size={18} color={t.iconMuted} />
              <TextInput placeholder={tr('searchCalendars', lang)} onTextChanged={(c) => setQuery(c.text)} layout={{ flex: 1, height: 44 }} />
            </View>
            {searchError && (
              <>
                <Separator />
                <T size="sm" color={t.secondary} layout={{ padding: 16 }}>{tr('offline', lang)}</T>
              </>
            )}
            {results.map((org) => {
              const on = followedSlugs.has(org.slug)
              return (
                <View key={org.slug}>
                  <Separator inset={70} />
                  <Pressable onPress={() => { if (!on) { haptic('success'); follow(org) } }} pressScale={0.985} layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16, paddingRight: 16, minHeight: 64 }}>
                    <OrgBadge org={org} slug={org.slug} />
                    <View layout={{ flex: 1 }}>
                      <T weight="semibold" color={t.foreground} numberOfLines={1}>{org.name}</T>
                      <T size="sm" color={t.secondary} numberOfLines={1}>{org.about ?? tr(`kind_${org.kind}` as StringKey, lang)}</T>
                    </View>
                    {on
                      ? <Icon name="circle-check" size={22} color={t.success} />
                      : <T size="sm" weight="semibold" color={t.primaryText}>{tr('follow', lang)}</T>}
                  </Pressable>
                </View>
              )
            })}
          </Section>

        </ScrollViewContent>
      </ScrollView>
    </Page>
  )
}

