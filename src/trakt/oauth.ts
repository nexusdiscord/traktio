import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export const TRAKT_STATE_COOKIE = 'traktio_trakt_state'
export const TRAKT_VERIFIER_COOKIE = 'traktio_trakt_verifier'
export const TRAKT_STATE_MAX_AGE = 10 * 60

export function createOAuthState(): string {
  return randomBytes(32).toString('hex')
}

export function createCodeVerifier(): string {
  return randomBytes(32).toString('base64url')
}

export function createCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

export function isValidOAuthState(expected: string | undefined, actual: string | undefined): boolean {
  if (!expected || !actual || !/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9]{64}$/.test(actual)) {
    return false
  }
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'))
}
