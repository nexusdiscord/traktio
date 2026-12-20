import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getItem, upsertItem } from '../../src/db/items'
import { setMetaMark } from '../../src/db/library'
import { upsertProgress } from '../../src/db/progress'
import { backfillItemTmdbIds } from '../../src/domain/tmdbBackfill'
import type { Logger } from '../../src/logger'

const logger: Logger = { info: () => undefined, warn: () => undefined, error: () => undefined }

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(() => db?.close())

function cacheItem(metaId: string, tmdbId?: number) {
  upsertItem(db, {
    metaId,
    type: 'movie',
    name: metaId,
    poster: null,
    background: null,
    releaseInfo: null,
    videos: null,
    ...(tmdbId !== undefined ? { tmdbId } : {}),
    fetchedAt: '2026-12-01T00:00:00.000Z',
  })
}

function watch(metaId: string) {
  upsertProgress(db, {
    tokenId: 1,
    videoId: metaId,
    metaId,
    type: 'movie',
    season: null,
    episode: null,
    episodeTitle: null,
    positionMs: 0,
    durationMs: 0,
    state: 'watched',
    updatedAt: '2026-12-02T00:00:00.000Z',
  })
}

describe('backfillItemTmdbIds', () => {
  it('fills missing TMDB ids for watched titles and skips mapped ones', async () => {
    cacheItem('tt1')
    cacheItem('tt2', 22)
    watch('tt1')
    watch('tt2')
    const calls: string[] = []

    const updated = await backfillItemTmdbIds({
      db,
      logger,
      resolve: async (type, metaId) => {
        calls.push(`${type}:${metaId}`)
        return 11
      },
    })

    expect(updated).toBe(1)
    expect(calls).toEqual(['movie:tt1'])
    expect(getItem(db, 'tt1')?.tmdbId).toBe(11)
    expect(getItem(db, 'tt2')?.tmdbId).toBe(22)
  })

  it('includes marked titles and tolerates failed lookups', async () => {
    cacheItem('tt3')
    setMetaMark(db, 1, 'tt3', 'watched', '2026-12-02T00:00:00.000Z')

    const updated = await backfillItemTmdbIds({
      db,
      logger,
      resolve: async () => null,
    })

    expect(updated).toBe(0)
    expect(getItem(db, 'tt3')?.tmdbId).toBeUndefined()
  })
})
