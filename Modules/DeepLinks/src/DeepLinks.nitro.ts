import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/DeepLinks'

/** The links other apps open in this one: `purnima://…`, and on Android its web pages too. */
@iOS({ language: 'swift', implementation: { className: 'HybridDeepLinks' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridDeepLinks' } })
export declare class DeepLinks extends HybridObject {
  public constructor()
  /** The link that opened the app or arrived since, once. Empty when there is none. */
  take(): string
  /** Called when a link arrives while the app runs; `take` hands it over. */
  setListener(listener: (() => void) | undefined): void
}
