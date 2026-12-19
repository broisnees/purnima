/** Dev-only timing for the numbers I quote in perf notes. Release builds skip the clock. */

declare const __DEV__: boolean

export function timed<T>(label: string, fn: () => T): T {
  if (!__DEV__) return fn()
  const start = performance.now()
  const out = fn()
  console.log(`[perf] ${label} ${(performance.now() - start).toFixed(2)} ms`)
  return out
}
