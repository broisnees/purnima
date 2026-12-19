/**
 * Build-time configuration: the sync server and the calendars a fresh install follows.
 */

/** The Purnima sync server. Empty turns syncing off; users can still set one in Settings. */
export const DEFAULT_SERVER = 'https://thithi.jotko.workers.dev'

/** Organisation slugs followed on first launch, for white-label builds. */
export const DEFAULT_ORGS: readonly string[] = []
