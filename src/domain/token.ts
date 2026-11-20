import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const TOKEN_BYTES = 32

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

  const expected = Buffer.from(hashToken(token), 'hex')
  const actual = Buffer.from(hash, 'hex')

  if (actual.length !== expected.length) {
    return false
  }

  return timingSafeEqual(actual, expected)
}
