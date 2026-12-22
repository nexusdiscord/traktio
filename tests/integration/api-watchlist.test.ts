import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import { addToWatchlist, listWatchlistItems } from '../../src/db/watchlist'
import type { MediaType, ProgressRow, ProgressState } from '../../src/domain/progress'
import type { CachedMeta } from '../../src/metadata/types'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

function progress(
  tokenId: number,
  metaId: string,
  type: MediaType,
  state: ProgressState,
  values: Partial<ProgressRow> = {},
): ProgressRow {
  return {
    tokenId,
    videoId: type === 'movie' ? metaId : `${metaId}:1:1`,
    metaId,
    type,
    season: type === 'series' ? 1 : null,
    episode: type === 'series' ? 1 : null,
    episodeTitle: null,
    positionMs: state === 'watched' ? 6_000_000 : 1_200_000,
    durationMs: 6_000_000,
    state,
    updatedAt: '2026-12-19T09:00:00.000Z',
    ...values,
  }
}

function movie(metaId: string, name: string, values: Partial<CachedMeta> = {}): CachedMeta {
  return {
    metaId,
    type: 'movie',
    name,
    poster: `https://image/${metaId}.jpg`,
    background: null,
    releaseInfo: '2024',
    videos: null,
    fetchedAt: '2026-12-19T09:00:00.000Z',
    ...values,
  }
}

function series(metaId: string, name: string, values: Partial<CachedMeta> = {}): CachedMeta {
  return {
    metaId,
    type: 'series',
    name,
    poster: `https://image/${metaId}.jpg`,
    background: null,
    releaseInfo: '2020–',
    videos: [],
    fetchedAt: '2026-12-19T09:00:00.000Z',
    ...values,
  }
}

describe('watchlist API', () => {
  let closeDb: (() => void) | undefined
  afterEach(async () => closeDb?.())

  async function setup(publicDashboard = true) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('requires dashboard access', async () => {
    const { agent } = await setup(false)

    expect((await agent.get('/api/watchlist')).status).toBe(403)
    expect((await agent.put('/api/watchlist/movie/tt-a')).status).toBe(403)
    expect((await agent.delete('/api/watchlist/movie/tt-a')).status).toBe(403)
  })

  it('adds, lists with cached metadata, and removes entries', async () => {
    const { db, deps, agent, newToken } = await setup()
    await newToken()
    let now = '2026-12-19T10:00:00.000Z'
    deps.clock = () => new Date(now)
    await upsertItem(db, movie('tt-movie', 'Saved Movie'))
    await upsertItem(db, series('tt-series', 'Saved Series'))

    expect((await agent.put('/api/watchlist/movie/tt-movie')).body).toEqual({ watchlisted: true })
    now = '2026-12-19T10:05:00.000Z'
    expect((await agent.put('/api/watchlist/movie/tt-movie')).status).toBe(200)
    now = '2026-12-19T10:10:00.000Z'
    expect((await agent.put('/api/watchlist/series/tt-series')).body).toEqual({ watchlisted: true })

    const listed = await agent.get('/api/watchlist')
    expect(listed.status).toBe(200)
    expect(listed.body).toEqual({
      items: [
        {
          metaId: 'tt-series',
          type: 'series',
          name: 'Saved Series',
          poster: 'https://image/tt-series.jpg',
          background: null,
          releaseInfo: '2020–',
          addedAt: '2026-12-19T10:10:00.000Z',
        },
        {
          metaId: 'tt-movie',
          type: 'movie',
          name: 'Saved Movie',
          poster: 'https://image/tt-movie.jpg',
          background: null,
          releaseInfo: '2024',
          addedAt: '2026-12-19T10:00:00.000Z',
        },
      ],
    })

    expect((await agent.delete('/api/watchlist/movie/tt-movie')).body).toEqual({ watchlisted: false })
    expect((await agent.delete('/api/watchlist/movie/tt-movie')).status).toBe(200)
    expect((await agent.get('/api/watchlist')).body.items.map((item: { metaId: string }) => item.metaId))
      .toEqual(['tt-series'])

    expect((await agent.put('/api/watchlist/person/tt-movie')).status).toBe(400)
    expect((await agent.delete('/api/watchlist/person/tt-movie')).status).toBe(400)
  })

  it('lists uncached entries with fallback metadata', async () => {
    const { agent, newToken } = await setup()
    await newToken()

    await agent.put('/api/watchlist/movie/tt-unknown')
    const listed = await agent.get('/api/watchlist')

    expect(listed.body.items).toEqual([
      {
        metaId: 'tt-unknown',
        type: 'movie',
        name: 'tt-unknown',
        poster: null,
        background: null,
        releaseInfo: null,
        addedAt: '2026-11-19T10:00:00.000Z',
      },
    ])
  })

  it('rejects watched titles and prunes stale watched entries', async () => {
    const { db, agent, newToken } = await setup()
    const { tokenId } = await newToken()
    await upsertProgress(db, progress(tokenId, 'tt-watched-movie', 'movie', 'watched'))
    await upsertProgress(db, progress(tokenId, 'tt-watched-series', 'series', 'watched'))
    await upsertProgress(db, progress(tokenId, 'tt-active', 'series', 'in_progress'))

    expect((await agent.put('/api/watchlist/movie/tt-watched-movie')).status).toBe(409)
    expect((await agent.put('/api/watchlist/movie/tt-watched-movie')).body)
      .toEqual({ error: 'This title is already marked watched.' })
    expect((await agent.put('/api/watchlist/series/tt-watched-series')).status).toBe(409)
    expect((await agent.put('/api/watchlist/series/tt-active')).status).toBe(200)

    await addToWatchlist(db, tokenId, 'movie', 'tt-stale-movie', '2026-12-19T09:00:00.000Z')
    await upsertProgress(db, progress(tokenId, 'tt-stale-movie', 'movie', 'watched'))
    await addToWatchlist(db, tokenId, 'series', 'tt-stale-series', '2026-12-19T09:00:00.000Z')
    await upsertProgress(db, progress(tokenId, 'tt-stale-series', 'series', 'watched'))

    const listed = await agent.get('/api/watchlist')
    expect(listed.body.items.map((item: { metaId: string }) => item.metaId).sort())
      .toEqual(['tt-active', 'tt-stale-series'])
    expect((await listWatchlistItems(db, tokenId)).map((item) => item.metaId).sort())
      .toEqual(['tt-active', 'tt-stale-series'])
  })

  it('exposes watchlisted and watched flags on item details', async () => {
    const { db, agent, newToken } = await setup()
    const { tokenId } = await newToken()

    const before = await agent.get('/api/items/movie/tt-movie')
    expect(before.body.item).toMatchObject({ watchlisted: false, watched: false })

    await agent.put('/api/watchlist/movie/tt-movie')
    const saved = await agent.get('/api/items/movie/tt-movie')
    expect(saved.body.item).toMatchObject({ watchlisted: true, watched: false })

    await upsertProgress(db, progress(tokenId, 'tt-movie', 'movie', 'watched'))
    const watched = await agent.get('/api/items/movie/tt-movie')
    expect(watched.body.item).toMatchObject({ watchlisted: false, watched: true })

    await upsertProgress(db, progress(tokenId, 'tt-series', 'series', 'in_progress'))
    await agent.put('/api/watchlist/series/tt-series')
    const seriesSaved = await agent.get('/api/items/series/tt-series')
    expect(seriesSaved.body.item).toMatchObject({ watchlisted: true, watched: false })

    await upsertProgress(db, progress(tokenId, 'tt-series', 'series', 'watched', {
      videoId: 'tt-series:1:2',
      episode: 2,
    }))
    const seriesWatched = await agent.get('/api/items/series/tt-series')
    expect(seriesWatched.body.item).toMatchObject({ watchlisted: false, watched: true })
  })

  it('removes watchlist entries when player or library events mark titles watched', async () => {
    const { db, agent, addon, newToken } = await setup()
    const { token, tokenId } = await newToken()

    await agent.put('/api/watchlist/movie/tt-player')
    expect(await addon.get(
      'player', 'movie', 'tt-player',
      { action: 'stop', currentTime: '6000000', duration: '6000000' },
      { token },
    )).toEqual({ success: true })
    expect(await listWatchlistItems(db, tokenId)).toEqual([])

    await agent.put('/api/watchlist/series/tt-mark')
    expect(await addon.get(
      'library', 'series', 'tt-mark',
      { action: 'watched' },
      { token },
    )).toEqual({ success: true })
    expect(await listWatchlistItems(db, tokenId)).toEqual([])
  })
})
