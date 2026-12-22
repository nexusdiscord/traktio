import { base64UrlToBytes, bytesToBase64Url, randomBytes, timingSafeEqualBytes } from '../domain/sha256'

const ITERATIONS = 100_000
const SALT_BYTES = 16
const KEY_BITS = 256

function importKey(password: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    await importKey(password),
    KEY_BITS,
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password: string, iterations = ITERATIONS): Promise<string> {
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error('PBKDF2 iterations must be a positive integer')
  }
  const salt = randomBytes(SALT_BYTES)
  const derived = await derive(password, salt, iterations)
  return `pbkdf2-sha256$${iterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(derived)}`
}

export async function verifyPassword(password: unknown, expectedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0 || typeof expectedHash !== 'string') {
    return false
  }

  const parts = expectedHash.split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false
  const iterations = Number.parseInt(parts[1]!, 10)
  if (!Number.isInteger(iterations) || iterations <= 0) return false

  try {
    const salt = base64UrlToBytes(parts[2]!)
    const expected = base64UrlToBytes(parts[3]!)
    const derived = await derive(password, salt, iterations)
    return timingSafeEqualBytes(derived, expected)
  } catch {
    return false
  }
}