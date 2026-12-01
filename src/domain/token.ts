import { timingSafeEqual } from 'node:crypto'

const TOKEN_BYTES = 16 // 128 random bits; 22 Base64URL characters.
const SHA256_HEX = /^[0-9a-f]{64}$/

export function generateToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES))).toString('base64url')
}

export function hashToken(token: string): string {
  return new Bun.CryptoHasher('sha256').update(token).digest('hex')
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
