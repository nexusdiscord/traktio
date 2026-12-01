import { describe, expect, it } from 'bun:test'
import { createRateLimiter } from '../../src/web/rateLimit'

describe('createRateLimiter', () => {
  it('mengizinkan sampai limit lalu menolak dalam jendela waktu', () => {
    const allow = createRateLimiter(2, 1000)

    expect(allow('ip', 0)).toBe(true)
    expect(allow('ip', 10)).toBe(true)
    expect(allow('ip', 20)).toBe(false)
    expect(allow('ip', 1001)).toBe(true)
  })

  it('memisahkan kunci dan tidak saling memengaruhi', () => {
    const allow = createRateLimiter(1, 1000)

    expect(allow('a', 0)).toBe(true)
    expect(allow('b', 0)).toBe(true)
    expect(allow('a', 10)).toBe(false)
    expect(allow('b', 10)).toBe(false)
  })

  it('membuang kunci yang sudah kedaluwarsa agar memori tidak tumbuh tanpa batas', () => {
    const allow = createRateLimiter(1, 1000)

    for (let i = 0; i < 500; i++) {
      expect(allow(`ip-${i}`, 0)).toBe(true)
    }
    expect(allow('ip-fresh', 2000)).toBe(true)

    const size = (allow as unknown as { size: () => number }).size()
    expect(size).toBeLessThanOrEqual(1)
  })
})
