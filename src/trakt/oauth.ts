import { bytesToBase64Url, bytesToHex, hexToBytes, randomBytes, sha256, timingSafeEqualBytes } from '../domain/sha256'

export const TRAKT_STATE_COOKIE = 'traktio_trakt_state'
export const TRAKT_VERIFIER_COOKIE = 'traktio_trakt_verifier'
export const TRAKT_STATE_MAX_AGE = 10 * 60

export function createOAuthState(): string {
  return bytesToHex(randomBytes(32))
}

export function createCodeVerifier(): string {
  return bytesToBase64Url(randomBytes(32))
}

export function createCodeChallenge(verifier: string): string {
  return bytesToBase64Url(sha256(verifier))
}

export function isValidOAuthState(expected: string | undefined, actual: string | undefined): boolean {
  if (!expected || !actual || !/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9]{64}$/.test(actual)) {
    return false
  }
  return timingSafeEqualBytes(hexToBytes(expected), hexToBytes(actual))
}