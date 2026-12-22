/** Asks before a link follows a calendar: whose it is, then Follow. */

import { useEffect, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import type { OrgProfile } from '../../shared/api'
import { tr, type Lang, type StringKey } from '../lib/i18n'
import { follow, joinWithCode, peekFollowLink, type FollowLink } from '../state/sync'
import { Button } from './components'
import { haptic } from './feedback'
import { Icon } from './Icon'
import { OrgBadge } from './OrgBadge'
import { dismissSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'
import { showToast } from './toast'

type State = 'loading' | 'ready' | 'busy' | 'gone' | 'offline'

/** The server answers with its own words; anything else means it was never reached. */
const failure = (e: unknown): State => (/not valid|already used|not found|no organi|expired|404/i.test(e instanceof Error ? e.message : '') ? 'gone' : 'offline')

export function FollowSheet({ link, lang }: { link: FollowLink; lang: Lang }) {
  const t = useTheme()
  const [org, setOrg] = useState<OrgProfile | null>(null)
  const [state, setState] = useState<State>(link.kind === 'code' ? 'ready' : 'loading')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (link.kind === 'code') return
    let live = true
    peekFollowLink(link)
      .then((o) => { if (live) { setOrg(o); setState('ready') } })
      .catch((e: unknown) => { if (live) setState(failure(e)) })
    return () => { live = false }
  }, [link, tries])

  const accept = () => {
    if (state !== 'ready') return
    setState('busy')
    const run = link.kind === 'org' && org !== null ? Promise.resolve(org).then((o) => { follow(o); return o }) : joinWithCode(link.id)
    run
      .then((o) => {
        haptic('success')
        dismissSheet(() => showToast(tr('joined', lang, o.name), undefined, 'follow'))
      })
      .catch((e: unknown) => {
        haptic('warning')
        setState(failure(e))
      })
  }

  const failed = state === 'gone' || state === 'offline'
  const title = state === 'gone' ? tr('followGone', lang) : state === 'offline' ? tr('followOffline', lang)
    : org !== null ? tr('followAsk', lang, org.name) : tr('followAskCode', lang)
  const body = state === 'gone' ? tr('followGoneBody', lang) : state === 'offline' ? tr('followOfflineBody', lang) : tr('followAskBody', lang)
  const sub = org !== null ? tr(`kind_${org.kind}` as StringKey, lang) : link.kind === 'code' ? link.id : state === 'loading' ? tr('syncing', lang) : ''
  return (
    <View layout={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 16 }}>
      {org !== null && !failed
        ? <OrgBadge org={org} slug={org.slug} size={56} />
        : (
          <View layout={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.groupedCard, cornerRadius: 17 }}>
            <Icon name={failed ? 'info-circle' : 'building-community'} size={30} color={t.iconMuted} />
          </View>
        )}
      <View layout={{ gap: 4 }}>
        <T size="title" weight="bold">{title}</T>
        {sub !== '' && <T size="sm" color={t.muted}>{sub}</T>}
        <T color={t.secondary} layout={{ marginTop: 6 }}>{body}</T>
      </View>
      <View layout={{ gap: 10 }}>
        {state === 'offline'
          ? <Button label={tr('tryAgain', lang)} onPress={() => { setState(link.kind === 'code' ? 'ready' : 'loading'); setTries(tries + 1) }} />
          : state !== 'gone' && <Button label={tr(state === 'ready' ? 'follow' : 'syncing', lang)} onPress={accept} />}
        <Button label={tr('permNotNow', lang)} tone="secondary" onPress={() => dismissSheet()} />
      </View>
    </View>
  )
}
