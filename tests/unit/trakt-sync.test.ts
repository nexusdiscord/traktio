import { afterEach, describe, expect, it } from 'bun:test'
import { getProgress, listContinueWatching, upsertProgress } from '../../src/db/progress'
import { getItem } from '../../src/db/items'
import { saveTraktAccount, getTraktAccountStatus } from '../../src/db/trakt'
import { TraktSyncService } from '../../src/trakt/sync'
import { TraktApiError } from '../../src/trakt/client'
import type { TraktApiClient } from '../../src/trakt/types'
import { createTestContext } from '../helpers/context'
import { addToWatchlist, listWatchlistItems } from '../../src/db/watchlist'

const now = '2026-12-01T12:00:00.000Z'

function createClient(overrides: Partial<TraktApiClient> = {}): TraktApiClient {
  return {
    authorizeUrl: () => 'https://trakt.tv/oauth/authorize',
    exchangeCode: async () => ({ access_token: 'access', refresh_token: 'refresh', expires_in: 604800, created_at: Date.parse(now) / 1000 }),
    refreshToken: async () => ({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 604800, created_at: Date.parse(now) / 1000 }),
    revokeToken: async () => undefined,
    getUsername: async () => 'viewer',
    getHistory: async () => ({ movies: [], episodes: [] }),
    getPlayback: async () => ({ movies: [], episodes: [] }),
    ...overrides,
  }
}

async function connect(ctx: Awaited<ReturnType<typeof createTestContext>>) {
  await saveTraktAccount(ctx.db, {
    username: 'viewer',
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt: '2027-01-01T00:00:00.000Z',
  })
}

describe('Trakt sync import', () => {
  let close: (() => void) | undefined
  afterEach(async () => close?.())

  async function setup(client: TraktApiClient) {
    const ctx = await createTestContext({ clock: () => new Date(now) })
    close = () => ctx.db.close()
    await connect(ctx)
    return { ...ctx, service: new TraktSyncService({
      db: ctx.db,
      client,
      clock: ctx.deps.clock,
      logger: ctx.deps.logger,
    }) }
  }

  it('imports watched movies, watched episodes and playback percentages', async () => {
    const { db, service } = await setup(createClient({
      getHistory: async () => ({
        movies: [{ watched_at: '2026-11-30T09:00:00Z', movie: { title: 'A Movie', ids: { imdb: 'tt123' } } }],
        episodes: [{ watched_at: '2026-11-30T10:00:00Z', show: { title: 'A Series', ids: { imdb: 'tt456' } }, episode: { season: 2, number: 3, title: 'The Episode' } }],
      }),
      getPlayback: async () => ({
        movies: [{ paused_at: '2026-11-30T11:00:00Z', progress: 42.5, movie: { title: 'A Movie', ids: { imdb: 'tt123' } } }],
        episodes: [],
      }),
    }))

    await expect(service.syncNow()).resolves.toEqual({ imported: 2, updated: 0, unchanged: 0, skipped: 0 })
    expect(await getProgress(db, 1, 'tt123')).toMatchObject({ state: 'in_progress', progressPercent: 42.5, updatedAt: '2026-11-30T11:00:00.000Z' })
    expect(await getProgress(db, 1, 'tt456:2:3')).toMatchObject({ state: 'watched', progressPercent: 100, episodeTitle: 'The Episode' })
    expect((await listContinueWatching(db, 1)).map((item) => item.metaId)).toEqual(['tt123'])
    expect((await getItem(db, 'tt123'))?.name).toBe('A Movie')
    expect((await getItem(db, 'tt456'))?.name).toBe('A Series')
    expect((await getTraktAccountStatus(db)).lastSyncedAt).toBe(now)
  })

  it('removes synced watched titles from the watchlist', async () => {
    const { db, service } = await setup(createClient({
      getHistory: async () => ({
        movies: [{ watched_at: '2026-11-30T09:00:00Z', movie: { title: 'A Movie', ids: { imdb: 'tt123' } } }],
        episodes: [],
      }),
    }))
    await addToWatchlist(db, 1, 'movie', 'tt123', '2026-11-29T00:00:00.000Z')
    await addToWatchlist(db, 1, 'movie', 'tt-keep', '2026-11-29T00:00:00.000Z')

    await service.syncNow()

    expect((await listWatchlistItems(db, 1)).map((item) => item.metaId)).toEqual(['tt-keep'])
  })

  it('keeps newer local progress and imports only records with IMDb IDs', async () => {
    const { db, service } = await setup(createClient({
      getHistory: async () => ({
        movies: [
          { watched_at: '2026-11-30T09:00:00Z', movie: { title: 'Older', ids: { imdb: 'tt123' } } },
          { watched_at: '2026-11-30T09:00:00Z', movie: { title: 'Unmatched', ids: { tmdb: 888 } } },
        ],
        episodes: [],
      }),
    }))
    await upsertProgress(db, {
      tokenId: 1,
      videoId: 'tt123',
      metaId: 'tt123',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 3_000,
      durationMs: 10_000,
      state: 'in_progress',
      updatedAt: '2026-11-30T10:00:00.000Z',
    })

    await expect(service.syncNow()).resolves.toEqual({ imported: 0, updated: 0, unchanged: 1, skipped: 1 })
    expect((await getProgress(db, 1, 'tt123'))?.state).toBe('in_progress')
  })

  it('does not create duplicate progress on repeated imports', async () => {
    const { db, service } = await setup(createClient({
      getHistory: async () => ({
        movies: [{ watched_at: '2026-11-30T09:00:00Z', movie: { title: 'A Movie', ids: { imdb: 'tt123' } } }],
        episodes: [],
      }),
    }))

    await expect(service.syncNow()).resolves.toMatchObject({ imported: 1, unchanged: 0 })
    await expect(service.syncNow()).resolves.toMatchObject({ imported: 0, unchanged: 1 })
    expect(await db.query('SELECT COUNT(*) AS count FROM progress WHERE video_id = ?').get('tt123'))
      .toEqual({ count: 1 })
  })

  it('refreshes expiring tokens before reading sync data', async () => {
    const { db, service } = await setup(createClient({
      refreshToken: async () => ({
        access_token: 'renewed', refresh_token: 'renewed-refresh', expires_in: 604800,
        created_at: Date.parse(now) / 1000,
      }),
    }))
    await db.query('UPDATE trakt_account SET expires_at = ? WHERE singleton_id = 1').run('2026-12-01T12:00:01.000Z')

    await service.syncNow()

    expect(await db.query('SELECT access_token, refresh_token FROM trakt_account').get())
      .toEqual({ access_token: 'renewed', refresh_token: 'renewed-refresh' })
  })

  it('records sync failure without clearing the last successful timestamp', async () => {
    let fail = false
    const { db, service } = await setup(createClient({
      getHistory: async () => {
        if (fail) throw new TraktApiError(503)
        return { movies: [], episodes: [] }
      },
    }))
    await service.syncNow()
    fail = true

    await expect(service.syncNow()).rejects.toThrow('Trakt API request failed')
    expect(await getTraktAccountStatus(db)).toMatchObject({
      lastSyncedAt: now,
      lastAttemptAt: now,
      lastError: 'Trakt API request failed',
    })
  })
})
