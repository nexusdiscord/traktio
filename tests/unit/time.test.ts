import { describe, expect, it } from 'bun:test'
import { dayInTimeZone } from '../../src/domain/time'

describe('dayInTimeZone', () => {
  it('mengelompokkan tanggal mengikuti zona Asia/Jakarta', () => {
    expect(dayInTimeZone('2026-11-19T18:00:00.000Z', 'Asia/Jakarta')).toBe('2026-11-20')
  })

  it('mengelompokkan tanggal UTC', () => {
    expect(dayInTimeZone('2026-11-19T18:00:00.000Z', 'UTC')).toBe('2026-11-19')
  })
})
