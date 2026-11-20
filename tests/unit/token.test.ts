import { describe, expect, it } from 'vitest'
import { generateToken, hashToken, verifyTokenHash } from '../../src/domain/token'

describe('token', () => {
  it('menghasilkan 43 karakter base64url yang unik', () => {
    const a = generateToken(); const b = generateToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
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
})
