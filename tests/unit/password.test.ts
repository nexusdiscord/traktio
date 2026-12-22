import { describe, expect, it } from 'bun:test'
import { hashPassword, verifyPassword } from '../../src/web/password'

describe('portable password hashing', () => {
  it('uses the PBKDF2 format and verifies the original password', async () => {
    const hash = await hashPassword('rahasia')

    expect(hash).toMatch(/^pbkdf2-sha256\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/)
    expect(hash).not.toContain('rahasia')
    expect(await verifyPassword('rahasia', hash)).toBe(true)
    expect(await verifyPassword('salah', hash)).toBe(false)
    expect(await verifyPassword('', hash)).toBe(false)
    expect(await verifyPassword(undefined, hash)).toBe(false)
  })

  it('rejects malformed hashes without throwing', async () => {
    expect(await verifyPassword('rahasia', 'not-a-hash')).toBe(false)
    expect(await verifyPassword('rahasia', 'pbkdf2-sha256$bad$salt$hash')).toBe(false)
  })

  it('stores custom iteration counts in the hash and verifies with them', async () => {
    const hash = await hashPassword('rahasia', 1_000)

    expect(hash).toMatch(/^pbkdf2-sha256\$1000\$/)
    expect(await verifyPassword('rahasia', hash)).toBe(true)
    expect(await verifyPassword('salah', hash)).toBe(false)
  })
})