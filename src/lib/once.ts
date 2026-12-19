let until = 0

/**
 * Runs `fn` unless another guarded action ran in the last `ms`. A double tap on Save or New
 * pushes one screen and saves once (idempotent), instead of stacking two.
 */
export function once(fn: () => void, ms = 450) {
  const now = Date.now()
  if (now < until) return
  until = now + ms
  fn()
}
