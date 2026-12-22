import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it, setSystemTime, vi } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getItem, upsertItem } from '../../src/db/items'
import { createMetadataService } from '../../src/metadata/service'
import type { MetaInfo } from '../../src/metadata/types'

let db: Database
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

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => {
  db.close()
  vi.useRealTimers()
})

describe('metadata service', () => {
  it('mengisi cache lalu menggunakannya tanpa fetch ulang', async () => {
    vi.useFakeTimers()
    setSystemTime(now)
    const fetcher = vi.fn(async () => fetched(now.toISOString()))
    const service = createMetadataService(db, fetcher)

    expect(await service.ensure('series', 'tt0898266')).toEqual(fetched(now.toISOString()))
    expect(await service.ensure('series', 'tt0898266')).toEqual(fetched(now.toISOString()))
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(await getItem(db, 'tt0898266')).toEqual(fetched(now.toISOString()))
  })

  it('memperbarui cache yang lebih tua dari tujuh hari', async () => {
    vi.useFakeTimers()
    setSystemTime(now)
    const old = fetched('2026-11-11T09:59:59.999Z')
    const fresh = fetched(now.toISOString())
    const fetcher = vi.fn(async () => fresh)
    const service = createMetadataService(db, fetcher)
    await upsertItem(db, old)

    expect(await service.ensure('series', 'tt0898266')).toEqual(fresh)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('mengembalikan cache bila fetch ulang gagal', async () => {
    vi.useFakeTimers()
    setSystemTime(now)
    const old = fetched('2026-11-11T09:59:59.999Z')
    const fetcher = vi.fn(async () => null)
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const service = createMetadataService(db, fetcher, logger)
    await upsertItem(db, old)

    expect(await service.ensure('series', 'tt0898266')).toEqual(old)
    expect(logger.warn).toHaveBeenCalledWith('Cinemeta metadata lookup failed', {
      type: 'series',
      metaId: 'tt0898266',
    })
  })

  it('mempertahankan jadwal dan still cache saat fetch baru hanya menyediakan Cinemeta', async () => {
    vi.useFakeTimers()
    setSystemTime(now)
    const old = {
      ...fetched('2026-11-11T09:59:59.999Z'),
      rating: 8.2,
      videos: [{
        id: 'tt0898266:1:1',
        title: 'Pilot',
        season: 1,
        episode: 1,
        stillUrl: 'https://image.tmdb.org/t/p/w780/pilot.jpg',
        rating: 7.5,
        overview: 'Cached episode synopsis.',
      }],
      nextEpisode: {
        season: 1,
        episode: 2,
        title: 'The Next One',
        airDate: '2026-12-08',
        stillUrl: null,
      },
      details: {
        overview: 'Cached synopsis.',
        genres: ['Comedy'],
        runtime: 22,
        releaseDate: '2007-09-24',
        directors: [{ tmdbId: 1, name: 'Chuck Lorre', profileUrl: null }],
        cast: [],
        productionCompanies: [],
        productionCountries: [],
      },
    }
    await upsertItem(db, old)
    const fresh = fetched(now.toISOString())
    const service = createMetadataService(db, vi.fn(async () => fresh))

    expect(await service.ensure('series', 'tt0898266')).toEqual({
      ...fresh,
      rating: 8.2,
      videos: [{ ...fresh.videos![0], stillUrl: 'https://image.tmdb.org/t/p/w780/pilot.jpg', rating: 7.5, overview: 'Cached episode synopsis.' }],
      nextEpisode: old.nextEpisode,
      details: old.details,
    })
  })

  it('mengisi metadata TMDB yang belum pernah dicek meski cache Cinemeta masih segar', async () => {
    vi.useFakeTimers()
    setSystemTime(now)
    const old = fetched(now.toISOString())
    await upsertItem(db, old)
    const enriched = { ...fetched(now.toISOString()), tmdbCheckedAt: now.toISOString() }
    const fetcher = vi.fn(async () => enriched)
    const service = createMetadataService(db, fetcher, undefined, {
      shouldRefreshCached: (cached) => !cached.tmdbCheckedAt,
    })

    expect(await service.ensure('series', 'tt0898266')).toEqual(enriched)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect((await getItem(db, 'tt0898266'))?.tmdbCheckedAt).toBe(now.toISOString())
  })
})
