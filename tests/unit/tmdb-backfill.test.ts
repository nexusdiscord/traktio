import type { Database } from '../../src/db'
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

afterEach(async () => db?.close())

async function cacheItem(metaId: string, tmdbId?: number) {
  await upsertItem(db, {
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

async function watch(metaId: string) {
  await upsertProgress(db, {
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
    await cacheItem('tt1')
    await cacheItem('tt2', 22)
    await watch('tt1')
    await watch('tt2')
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
    expect((await getItem(db, 'tt1'))?.tmdbId).toBe(11)
    expect((await getItem(db, 'tt2'))?.tmdbId).toBe(22)
  })

  it('includes marked titles and tolerates failed lookups', async () => {
    await cacheItem('tt3')
    await setMetaMark(db, 1, 'tt3', 'watched', '2026-12-02T00:00:00.000Z')

    const updated = await backfillItemTmdbIds({
      db,
      logger,
      resolve: async () => null,
    })

    expect(updated).toBe(0)
    expect((await getItem(db, 'tt3'))?.tmdbId).toBeUndefined()
  })
})
