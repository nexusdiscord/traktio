import type { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, it, setSystemTime, vi } from 'bun:test'
import { openDatabase } from '../../src/db'
import { recordEvent } from '../../src/db/events'
import { migrate } from '../../src/db/migrate'
import { startEventRetention } from '../../src/retention'

let db: Database
const now = new Date('2026-11-23T00:00:00.000Z')

function event(createdAt: string): void {
  recordEvent(db, {
    tokenId: 1,
    resource: 'player',
    action: 'stop',
    type: 'movie',
    metaId: 'tt1',
    videoId: 'tt1',
    positionMs: 1,
    durationMs: 2,
    createdAt,
  })
}

beforeEach(async () => {
  vi.useFakeTimers()
  setSystemTime(now)
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(() => {
  vi.useRealTimers()
  db.close()
})

describe('event retention scheduling', () => {
  it('mempruning event lama segera saat startup, bukan menunggu interval', () => {
    event('2026-05-01T00:00:00.000Z')
    event('2026-11-22T00:00:00.000Z')

    const retention = startEventRetention(db, { info: vi.fn(), warn: vi.fn(), error: vi.fn() })

    expect(db.query('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 1 })
    retention.stop()
  })

  it('mengulang pruning setiap 24 jam', () => {
    // Older than the startup cutoff (2026-08-25) but inside the next day's cutoff (2026-08-26).
    event('2026-08-25T12:00:00.000Z')
    const retention = startEventRetention(db, { info: vi.fn(), warn: vi.fn(), error: vi.fn() })
    expect(db.query('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 1 })

    vi.advanceTimersByTime(24 * 60 * 60 * 1000)

    expect(db.query('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 0 })
    retention.stop()
  })

  it('mencatat kegagalan pruning tanpa menghentikan proses', () => {
    const brokenDb = {
      query: () => { throw new Error('db read-only') },
    } as unknown as Database
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }

    const retention = startEventRetention(brokenDb, logger)

    expect(logger.error).toHaveBeenCalledWith('event retention failed', {
      error: 'db read-only',
    })
    retention.stop()
  })

  it('berhenti menjadwalkan setelah stop', () => {
    const retention = startEventRetention(db, { info: vi.fn(), warn: vi.fn(), error: vi.fn() })
    retention.stop()

    event('2026-05-01T00:00:00.000Z')
    vi.advanceTimersByTime(48 * 60 * 60 * 1000)

    expect(db.query('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 1 })
  })
})
