import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Alarms'

/** What can stop a reminder from ringing on time. */
export interface AlarmHealth {
  /** The user allows notifications (always true before Android 13). */
  readonly notifications: boolean
  /** Exact alarms are allowed, so reminders fire on the minute even in Doze. */
  readonly exact: boolean
  /** The app is exempt from battery optimisation, which some OEMs use to drop alarms. */
  readonly unrestricted: boolean
}

/**
 * Reminder alarms owned by native code. JavaScript hands over each reminder's upcoming fire
 * times; native code arms the next one, posts the notification, handles Done and Snooze from
 * the notification, and re-arms everything after a reboot, an update or a clock change, all
 * without starting JavaScript.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridAlarms' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridAlarms' } })
export declare class Alarms extends HybridObject {
  public constructor()
  /** Replaces a reminder's schedule. `times` are epoch ms; past ones are dropped. */
  /** `alarm`: ring on the alarm stream until Stop or Snooze, armed as an alarm clock. */
  setReminder(id: string, title: string, body: string, times: number[], alarm: boolean): void
  cancelReminder(id: string): void
  /** Cancels every native reminder whose id is not in `ids`. */
  retainOnly(ids: string[]): void
  /** Events since the last call as a JSON array of `{ type, id, at }`; `type` is fired, done or snooze. */
  drainEvents(): string
  health(): AlarmHealth
  requestNotifications(): Promise<boolean>
  openExactAlarmSettings(): void
  requestBatteryExemption(): void
  /** Called when an event arrives while JavaScript runs, and when the app comes to the foreground. */
  setListener(listener: (() => void) | undefined): void
  /** Notification button and channel names in the app's language. */
  setLabels(done: string, snooze: string, channel: string): void
  /** Posts a test reminder after `delayMs`, through the same alarm path as a real one. */
  test(title: string, body: string, delayMs: number): void
}
