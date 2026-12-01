import { describe, expect, it } from 'bun:test'
import { createMonotonicClock } from '../../src/domain/clock'

describe('createMonotonicClock', () => {
  it('memakai waktu dinding saat tidak ada tabrakan', () => {
    const clock = createMonotonicClock(() => new Date('2026-11-19T10:00:00.000Z'))

    expect(clock().toISOString()).toBe('2026-11-19T10:00:00.000Z')
  })

  it('selalu naik walau dipanggil beberapa kali dalam milidetik yang sama', () => {
    const clock = createMonotonicClock(() => new Date('2026-11-19T10:00:00.000Z'))

    const first = clock().toISOString()
    const second = clock().toISOString()
    const third = clock().toISOString()

    expect(Date.parse(second)).toBeGreaterThan(Date.parse(first))
    expect(Date.parse(third)).toBeGreaterThan(Date.parse(second))
    expect(first).toBe('2026-11-19T10:00:00.000Z')
  })

  it('kembali mengikuti waktu dinding begitu jam bergerak maju', () => {
    let now = new Date('2026-11-19T10:00:00.000Z')
    const clock = createMonotonicClock(() => now)

    clock()
    clock()
    now = new Date('2026-11-19T10:00:05.000Z')

    expect(clock().toISOString()).toBe('2026-11-19T10:00:05.000Z')
  })

  it('tidak memundurkan waktu bila jam sistem mundur', () => {
    let now = new Date('2026-11-19T10:00:00.000Z')
    const clock = createMonotonicClock(() => now)
    const first = clock().toISOString()

    now = new Date('2026-11-19T09:00:00.000Z')

    expect(Date.parse(clock().toISOString())).toBeGreaterThan(Date.parse(first))
  })
})
