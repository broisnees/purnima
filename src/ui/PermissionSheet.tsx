/**
 * One sheet for every permission the app needs: why it is needed before the system asks, and
 * the exact steps when the system will not ask again. Each flow re-checks when the app returns
 * from Settings, so the sheet never has to wait for an answer.
 */

import { View } from 'nitro-ui-renderer'
import { Platform } from 'nitro-ui-core'
import { tr, type Lang, type StringKey } from '../lib/i18n'
import { askLocation, locationAccess, openLocationSettings } from '../state/weather'
import { openExactAlarmSettings, requestNotifications } from '../state/reminders'
import { Button } from './components'
import { Icon, type IconName } from './Icon'
import { dismissSheet, presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

type Tone = 'primary' | 'warning'

interface Props {
  readonly icon: IconName
  readonly tone?: Tone
  readonly title: string
  readonly body: string
  readonly steps?: readonly string[]
  readonly note?: string
  readonly action: string
  readonly onAction: () => void
  readonly lang: Lang
}

const ios = Platform.OS === 'ios'

function PermissionSheet({ icon, tone = 'primary', title, body, steps, note, action, onAction, lang }: Props) {
  const t = useTheme()
  const fg = tone === 'warning' ? t.warning : t.primaryText
  const bg = tone === 'warning' ? t.warningSoft : t.primarySoft
  return (
    <View layout={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24, gap: 16 }}>
      <View layout={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }} style={{ background: bg, cornerRadius: 18 }}>
        <Icon name={icon} size={28} color={fg} />
      </View>
      <View layout={{ gap: 6 }}>
        <T size="title" weight="bold">{title}</T>
        <T color={t.secondary}>{body}</T>
      </View>
      {steps !== undefined && (
        <View layout={{ paddingVertical: 6, paddingHorizontal: 14 }} style={{ background: t.groupedCard, cornerRadius: 16 }}>
          {steps.map((s, i) => (
            <View key={i} layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <View layout={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }} style={{ background: bg, cornerRadius: 13 }}>
                <T size="footnote" weight="bold" color={fg}>{String(i + 1)}</T>
              </View>
              <T size="sm" weight="medium" layout={{ flex: 1 }}>{s}</T>
            </View>
          ))}
        </View>
      )}
      {note !== undefined && (
        <View layout={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Icon name="info-circle" size={18} color={t.secondary} />
          <T size="sm" color={t.secondary} layout={{ flex: 1 }}>{note}</T>
        </View>
      )}
      <View layout={{ gap: 10, paddingTop: 4 }}>
        <Button label={action} onPress={() => dismissSheet(onAction)} />
        <Button label={tr('permNotNow', lang)} tone="secondary" onPress={() => dismissSheet()} />
      </View>
    </View>
  )
}

const steps = (lang: Lang, ...keys: StringKey[]) => keys.map((k) => tr(k, lang))

/** The weather card's tap when there is no location: explains, then asks or points to Settings. */
export function presentLocationSheet(lang: Lang) {
  const access = locationAccess()
  if (access === 'granted') {
    void askLocation(lang)
    return
  }
  if (access === 'ask') {
    presentSheet(<PermissionSheet lang={lang} icon="world" title={tr('locAskTitle', lang)} body={tr('locAskBody', lang)}
      note={tr(ios ? 'locAskNextIos' : 'locAskNext', lang)} action={tr('permContinue', lang)} onAction={() => void askLocation(lang)} />)
  } else if (access === 'blocked') {
    presentSheet(<PermissionSheet lang={lang} icon="world" tone="warning" title={tr('locBlockedTitle', lang)} body={tr('locBlockedBody', lang)}
      steps={ios ? steps(lang, 'permStepOpen', 'locStepIos', 'locStepIosChoose') : steps(lang, 'permStepOpen', 'locStepAndroid', 'locStepAndroidChoose')}
      action={tr('permOpenSettings', lang)} onAction={() => openLocationSettings(false)} />)
  } else {
    presentSheet(<PermissionSheet lang={lang} icon="world" tone="warning" title={tr('locOffTitle', lang)} body={tr('locOffBody', lang)}
      action={tr('locOffButton', lang)} onAction={() => openLocationSettings(true)} />)
  }
}

/** A location was allowed but the phone gave none in time. */
/** A store update finished downloading: restart into it now or keep using this version. */
export function presentUpdateReadySheet(lang: Lang, restart: () => void) {
  presentSheet(
    <PermissionSheet
      icon="cloud-download"
      title={tr('updReadyTitle', lang)}
      body={tr('updReadyBody', lang)}
      action={tr('updRestart', lang)}
      onAction={restart}
      lang={lang}
    />,
  )
}

export function presentNoFixSheet(lang: Lang) {
  presentSheet(<PermissionSheet lang={lang} icon="world" tone="warning" title={tr('locNoFixTitle', lang)} body={tr('locNoFixBody', lang)}
    action={tr('permTryAgain', lang)} onAction={() => void askLocation(lang)} />)
}

/** Before the notification prompt, or before Settings when the phone no longer asks. */
export function presentNotificationSheet(lang: Lang) {
  presentSheet(<PermissionSheet lang={lang} icon="bell-ringing" title={tr('notifAskTitle', lang)} body={tr('notifAskBody', lang)}
    note={tr('notifAskNote', lang)} action={tr('notifAskButton', lang)} onAction={() => void requestNotifications()} />)
}

/** Android's exact-alarm switch lives only in Settings: say which switch before opening it. */
export function presentExactAlarmSheet(lang: Lang) {
  presentSheet(<PermissionSheet lang={lang} icon="alarm" tone="warning" title={tr('exactAskTitle', lang)} body={tr('exactAskBody', lang)}
    steps={steps(lang, 'permStepOpen', 'exactStep')} action={tr('permOpenSettings', lang)} onAction={openExactAlarmSettings} />)
}
