import { describe, expect, it } from 'bun:test'
import { generateToken, hashToken, verifyTokenHash } from '../../src/domain/token'

describe('token', () => {
  it('generates 22 unique base64url characters from 128 random bits', () => {
    const a = generateToken(); const b = generateToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(a).not.toBe(b)
  })
  it('hash deterministik dan verifikasi benar', () => {
    const t = generateToken()
    expect(hashToken(t)).toBe(hashToken(t))
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/)
    expect(verifyTokenHash(t, hashToken(t))).toBe(true)
    expect(verifyTokenHash(t, hashToken('lain'))).toBe(false)
    expect(verifyTokenHash(t, 'bukan-hex')).toBe(false)
  })
  it('matches the standard SHA-256 vector for stored token hashes', () => {
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('menolak hash yang bukan tepat 64 digit hex lowercase', () => {
    const t = generateToken()
    const valid = hashToken(t)

    expect(verifyTokenHash(t, valid + 'ff')).toBe(false)
    expect(verifyTokenHash(t, valid.slice(0, 63))).toBe(false)
    expect(verifyTokenHash(t, valid.toUpperCase())).toBe(false)
    expect(verifyTokenHash(t, `${valid.slice(0, 60)}zzzz`)).toBe(false)
    expect(verifyTokenHash(t, `${valid.slice(0, 62)}0g`)).toBe(false)
    expect(verifyTokenHash(t, ` ${valid}`)).toBe(false)
  })
  it('menolak argumen yang bukan string', () => {
    expect(verifyTokenHash(undefined as unknown as string, hashToken('x'))).toBe(false)
    expect(verifyTokenHash('x', undefined as unknown as string)).toBe(false)
    expect(verifyTokenHash(null as unknown as string, null as unknown as string)).toBe(false)
  })
})
