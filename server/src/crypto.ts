import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

/** Admin tokens: 32 random bytes, base64url, prefixed so they are recognisable in logs and leaks. */
export function newToken(): string {
  return 'tho_' + randomBytes(32).toString('base64url')
}

export function newId(): string {
  return randomBytes(12).toString('base64url')
}

/** Constant-time comparison of two hex digests. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex')
  const y = Buffer.from(b, 'hex')
  return x.length === y.length && timingSafeEqual(x, y)
}

// No I, L, O, U, 0 or 1: nothing that reads as another character when typed from a poster.
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'

/** Eight characters, stored without the dash. */
export function newJoinCode(): string {
  let out = ''
  while (out.length < 8) {
    // 240 = 8 * 30: rejecting bytes above it keeps every character equally likely.
    for (const b of randomBytes(16)) if (b < 240 && out.length < 8) out += ALPHABET[b % ALPHABET.length]
  }
  return out
}

/** `k7qf-3mxp`, `K7QF 3MXP` and `K7QF3MXP` all look up the same code. */
export function normalizeJoinCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function formatJoinCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`
}
