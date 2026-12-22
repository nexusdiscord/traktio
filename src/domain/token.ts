import { bytesToHex, bytesToBase64Url, hexToBytes, randomBytes, sha256Hex, timingSafeEqualBytes } from './sha256'

const TOKEN_BYTES = 16 // 128 random bits; 22 Base64URL characters.
const SHA256_HEX = /^[0-9a-f]{64}$/

export function generateToken(): string {
  return bytesToBase64Url(randomBytes(TOKEN_BYTES))
}

export function hashToken(token: string): string {
  return sha256Hex(token)
}

export function verifyTokenHash(token: string, hash: string): boolean {
  if (typeof token !== 'string' || typeof hash !== 'string') {
    return false
  }
  // Only a canonical lowercase SHA-256 hex digest is a valid stored hash.
  if (!SHA256_HEX.test(hash)) {
    return false
  }

  return timingSafeEqualBytes(hexToBytes(hashToken(token)), hexToBytes(hash))
}

export { bytesToHex }