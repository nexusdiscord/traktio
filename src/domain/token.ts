import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const TOKEN_BYTES = 32
const SHA256_HEX = /^[0-9a-f]{64}$/

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function verifyTokenHash(token: string, hash: string): boolean {
  if (typeof token !== 'string' || typeof hash !== 'string') {
    return false
  }
  // Only a canonical lowercase SHA-256 hex digest is a valid stored hash.
  if (!SHA256_HEX.test(hash)) {
    return false
  }

  const expected = Buffer.from(hashToken(token), 'hex')
  const actual = Buffer.from(hash, 'hex')

  if (actual.length !== expected.length) {
    return false
  }

  return timingSafeEqual(actual, expected)
}
