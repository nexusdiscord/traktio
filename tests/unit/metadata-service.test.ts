import type Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getItem, upsertItem } from '../../src/db/items'
import { createMetadataService } from '../../src/metadata/service'
import type { MetaInfo } from '../../src/metadata/types'

let db: Database.Database
const now = new Date('2026-11-19T10:00:00.000Z')
const fetched = (fetchedAt: string): MetaInfo => ({
  metaId: 'tt0898266',
  type: 'series',
  name: 'The Big Bang Theory',
  poster: 'https://img/p.jpg',
  background: null,
  releaseInfo: '2007-',
  videos: [{ id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1 }],
  fetchedAt,
})

beforeEach(() => {
  db = openDatabase(':memory:')
  migrate(db)
})

afterEach(() => {
  db.close()
  vi.useRealTimers()
})

describe('metadata service', () => {
  it('mengisi cache lalu menggunakannya tanpa fetch ulang', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const fetcher = vi.fn(async () => fetched(now.toISOString()))
    const service = createMetadataService(db, fetcher)

    expect(await service.ensure('series', 'tt0898266')).toEqual(fetched(now.toISOString()))
    expect(await service.ensure('series', 'tt0898266')).toEqual(fetched(now.toISOString()))
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(getItem(db, 'tt0898266')).toEqual(fetched(now.toISOString()))
  })

  it('memperbarui cache yang lebih tua dari tujuh hari', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const old = fetched('2026-11-11T09:59:59.999Z')
    const fresh = fetched(now.toISOString())
    const fetcher = vi.fn(async () => fresh)
    const service = createMetadataService(db, fetcher)
    upsertItem(db, old)

    expect(await service.ensure('series', 'tt0898266')).toEqual(fresh)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('mengembalikan cache bila fetch ulang gagal', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const old = fetched('2026-11-11T09:59:59.999Z')
    const fetcher = vi.fn(async () => null)
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const service = createMetadataService(db, fetcher, logger)
    upsertItem(db, old)

    expect(await service.ensure('series', 'tt0898266')).toEqual(old)
    expect(logger.warn).toHaveBeenCalledWith('Cinemeta metadata lookup failed', {
      type: 'series',
      metaId: 'tt0898266',
    })
  })
})
