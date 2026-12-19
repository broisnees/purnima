import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/AppIcons'

@iOS({ language: 'swift', implementation: { className: 'HybridAppIcons' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridAppIcons' } })
export declare class AppIcons extends HybridObject {
  public constructor()
  currentIcon(): Promise<string>
  selectIcon(name: string): Promise<boolean>
  wallpaperStyle(): Promise<string>
  openWallpaper(name: string, runShortcut: boolean): Promise<boolean>
  /** Android: today's BS day as a status bar icon. `mode` is 'off', 'nepali' or 'latin'. iOS: no status bar API, resolves false. */
  setDayBadge(mode: string): Promise<boolean>
  /** The badge's current mode; it can be turned off from the notification itself. */
  dayBadgeMode(): Promise<string>
}
