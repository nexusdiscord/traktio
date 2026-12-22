import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import { setMetaMark } from '../../src/db/library'
import type { ProgressRow } from '../../src/domain/progress'
import type { CachedMeta } from '../../src/metadata/types'
import { createTestContext } from '../helpers/context'

const timestamp = '2026-11-19T10:00:00.000Z'

function row(
  tokenId: number,
  videoId: string,
  metaId: string,
  values: Partial<ProgressRow> = {},
): ProgressRow {
  return {
    tokenId,
    videoId,
    metaId,
    type: 'movie',
    season: null,
    episode: null,
    episodeTitle: null,
    positionMs: 1_200_000,
    durationMs: 6_000_000,
    state: 'in_progress',
    updatedAt: timestamp,
    ...values,
  }
}

describe('watch history API', () => {
  let closeDb: (() => void) | undefined
  afterEach(async () => closeDb?.())

  async function setup(publicDashboard = true) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('meminta password saat dashboard bersifat privat', async () => {
    const { app } = await setup(false)

    const res = await request(app).get('/api/history')
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('mengembalikan item dengan progress terhitung dan day dari TZ', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    const { tokenId } = identity
    await upsertProgress(db, row(tokenId, 'tt1', 'tt1'))

    const res = await agent.get('/api/history?filter=continue')

    expect(res.status).toBe(200)
    expect(res.body.today).toBe('2026-11-19')
    expect(res.body.items[0]).toMatchObject({
      metaId: 'tt1',
      progress: 0.2,
      state: 'in_progress',
      day: '2026-11-19',
    })
  })

  it('mengembalikan progress Trakt sebagai rasio tanpa durasi palsu', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertProgress(db, row(identity.tokenId, 'tt-series:1:4', 'tt-series', {
      type: 'series',
      season: 1,
      episode: 4,
      positionMs: 0,
      durationMs: 0,
      progressPercent: 32.5,
    }))

    const history = await agent.get('/api/history?filter=continue')
    const details = await agent.get('/api/items/series/tt-series')

    expect(history.body.items[0]).toMatchObject({ progress: 0.325, positionMs: 0, durationMs: 0 })
    expect(details.body.episodes[0]).toMatchObject({ progress: 0.325, positionMs: 0, durationMs: 0 })
  })

  it('filter recent mengembalikan satu entri per item', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    const { tokenId } = identity
    await upsertProgress(db, row(tokenId, 'tt1:1:1', 'tt1', {
      type: 'series',
      season: 1,
      episode: 1,
      updatedAt: '2026-11-19T09:50:00.000Z',
    }))
    await upsertProgress(db, row(tokenId, 'tt1:1:2', 'tt1', {
      type: 'series',
      season: 1,
      episode: 2,
      updatedAt: '2026-11-19T09:59:00.000Z',
    }))

    const res = await agent.get('/api/history?filter=recent')

    expect(res.body.items).toHaveLength(1)
    expect(res.body.items[0]).toMatchObject({ metaId: 'tt1', episode: 2 })
  })

  it('hides airing details until the previous episode is watched without exposing the API key', async () => {
    const { db, agent, newToken, deps } = await setup()
    deps.config.tmdbApiKey = 'TMDB-KEY-SENTINEL'
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-series',
      type: 'series',
      name: 'Example Series',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-series:2:4', title: 'The Return', season: 2, episode: 4, stillUrl: 'https://image.tmdb.org/t/p/w780/current.jpg' },
        { id: 'tt-series:2:5', title: 'Next Episode', season: 2, episode: 5, stillUrl: 'https://image.tmdb.org/t/p/w780/next.jpg' },
      ],
      nextEpisode: {
        season: 2,
        episode: 5,
        title: 'The Return',
        airDate: '2026-12-08',
        stillUrl: 'https://image.tmdb.org/t/p/w780/next.jpg',
      },
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:4', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 4,
    }))

    const res = await agent.get('/api/history?filter=continue')

    expect(res.body.items[0].nextEpisode).toBeNull()
    expect(res.body.items[0].episodeStillUrl).toBe('https://image.tmdb.org/t/p/w780/current.jpg')
    expect(JSON.stringify(res.body)).not.toContain('TMDB-KEY-SENTINEL')
  })

  it('reveals next airing and preview only after the previous episode is watched', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-series',
      type: 'series',
      name: 'Example Series',
      poster: null,
      background: 'https://image.tmdb.org/t/p/w1280/series.jpg',
      releaseInfo: null,
      videos: [
        { id: 'tt-series:2:3', title: 'Current Episode', season: 2, episode: 3, stillUrl: 'https://image.tmdb.org/t/p/w780/current.jpg' },
        { id: 'tt-series:2:4', title: 'Previous Episode', season: 2, episode: 4, stillUrl: 'https://image.tmdb.org/t/p/w780/previous.jpg' },
        { id: 'tt-series:2:5', title: 'Upcoming Episode', season: 2, episode: 5, stillUrl: 'https://image.tmdb.org/t/p/w780/upcoming.jpg' },
      ],
      nextEpisode: {
        season: 2,
        episode: 5,
        title: 'Upcoming Episode',
        airDate: '2026-12-08',
        stillUrl: 'https://image.tmdb.org/t/p/w780/upcoming.jpg',
      },
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:3', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 3,
    }))
    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:4', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 4,
      state: 'watched',
      updatedAt: '2026-11-19T10:01:00.000Z',
    }))

    const res = await agent.get('/api/history?filter=continue')

    expect(res.body.items[0].nextEpisode).toEqual({
      season: 2,
      episode: 5,
      title: 'Upcoming Episode',
      airDate: '2026-12-08',
      stillUrl: 'https://image.tmdb.org/t/p/w780/upcoming.jpg',
    })
    expect(res.body.items[0].episodeStillUrl).toBe('https://image.tmdb.org/t/p/w780/current.jpg')
  })

  it('hides next airing for a newer season until the previous episode is watched', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-series',
      type: 'series',
      name: 'Example Series',
      poster: null,
      background: 'https://image.tmdb.org/t/p/w1280/series.jpg',
      releaseInfo: null,
      videos: [
        { id: 'tt-series:3:7', title: 'Previous Episode', season: 3, episode: 7 },
        { id: 'tt-series:3:8', title: 'New Season Episode', season: 3, episode: 8, stillUrl: 'https://image.tmdb.org/t/p/w780/new-season.jpg' },
      ],
      nextEpisode: {
        season: 3,
        episode: 8,
        title: 'New Season Episode',
        airDate: '2026-12-08',
        stillUrl: 'https://image.tmdb.org/t/p/w780/new-season.jpg',
      },
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:22', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 22,
      updatedAt: '2026-11-19T10:02:00.000Z',
    }))
    await upsertProgress(db, row(identity.tokenId, 'tt-series:3:7', 'tt-series', {
      type: 'series',
      season: 3,
      episode: 7,
      updatedAt: '2026-11-19T10:01:00.000Z',
    }))

    const res = await agent.get('/api/history?filter=continue')

    expect(res.body.items[0]).toMatchObject({ season: 2, episode: 22 })
    expect(res.body.items[0].nextEpisode).toBeNull()
  })

  it('reveals a season premiere only after the previous season is fully watched', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-series',
      type: 'series',
      name: 'Example Series',
      poster: null,
      background: 'https://image.tmdb.org/t/p/w1280/series.jpg',
      releaseInfo: null,
      videos: [
        { id: 'tt-series:2:1', title: 'Season 2 Episode 1', season: 2, episode: 1 },
        { id: 'tt-series:2:2', title: 'Season 2 Finale', season: 2, episode: 2 },
        { id: 'tt-series:3:1', title: 'Season 3 Premiere', season: 3, episode: 1, stillUrl: 'https://image.tmdb.org/t/p/w780/season-3.jpg' },
      ],
      nextEpisode: {
        season: 3,
        episode: 1,
        title: 'Season 3 Premiere',
        airDate: '2026-12-08',
        stillUrl: 'https://image.tmdb.org/t/p/w780/season-3.jpg',
      },
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-series:1:9', 'tt-series', {
      type: 'series',
      season: 1,
      episode: 9,
    }))
    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:1', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 1,
      state: 'watched',
    }))
    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:2', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 2,
      state: 'in_progress',
    }))

    const beforeSeasonComplete = await agent.get('/api/history?filter=continue')
    expect(beforeSeasonComplete.body.items[0].nextEpisode).toBeNull()

    await upsertProgress(db, row(identity.tokenId, 'tt-series:2:2', 'tt-series', {
      type: 'series',
      season: 2,
      episode: 2,
      state: 'watched',
      updatedAt: '2026-11-19T10:01:00.000Z',
    }))
    const afterSeasonComplete = await agent.get('/api/history?filter=continue')

    expect(afterSeasonComplete.body.items[0].nextEpisode).toMatchObject({ season: 3, episode: 1 })
  })

  it('does not expose episode stills for movie history items', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-movie',
      type: 'movie',
      name: 'Example Movie',
      poster: 'https://image.tmdb.org/t/p/w500/movie.jpg',
      background: 'https://image.tmdb.org/t/p/w1280/movie-background.jpg',
      releaseInfo: '2026',
      videos: [{ id: 'tt-movie:1:1', title: 'Unexpected', season: 1, episode: 1, stillUrl: 'https://image.tmdb.org/t/p/w780/episode.jpg' }],
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-movie', 'tt-movie'))

    const res = await agent.get('/api/history?filter=continue')

    expect(res.body.items[0]).toMatchObject({
      type: 'movie',
      background: 'https://image.tmdb.org/t/p/w1280/movie-background.jpg',
      episodeStillUrl: null,
    })
  })

  it('loads cover metadata for recent items beyond the first five titles', async () => {
    const { db, agent, newToken, deps } = await setup()
    const identity = await newToken()
    const ensured: string[] = []
    deps.metadata.ensure = async (_type, metaId) => {
      ensured.push(metaId)
      return null
    }
    for (let index = 1; index <= 6; index += 1) {
      const metaId = `tt-recent-${index}`
      await upsertProgress(db, row(identity.tokenId, metaId, metaId, {
        type: 'movie',
        updatedAt: `2026-11-19T10:0${index}:00.000Z`,
      }))
    }

    await agent.get('/api/history?filter=recent')

    expect(ensured).toHaveLength(6)
    expect(ensured).toContain('tt-recent-1')
  })

  it('filter tidak dikenal jatuh ke continue', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    const { tokenId } = identity
    await upsertProgress(db, row(tokenId, 'tt1', 'tt1', { type: 'movie' }))
    await upsertProgress(db, row(tokenId, 'tt2', 'tt2', { type: 'movie', state: 'watched' }))

    const res = await agent.get('/api/history?filter=unknown')

    expect(res.body.items.map((item: { metaId: string }) => item.metaId)).toEqual(['tt1'])
  })

  it('detail serial memuat semua episode terurut season dan episode', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    const { tokenId } = identity
    const cached: CachedMeta = {
      metaId: 'tt-series',
      type: 'series',
      name: 'Example Series',
      poster: null,
      background: null,
      releaseInfo: '2020-',
      videos: [
        { id: 'tt-series:2:1', title: 'Season 2', season: 2, episode: 1 },
        { id: 'tt-series:1:2', title: 'Episode 2', season: 1, episode: 2 },
        { id: 'tt-series:1:1', title: 'Episode 1', season: 1, episode: 1, stillUrl: 'https://image.tmdb.org/t/p/w780/episode1.jpg' },
      ],
      nextEpisode: {
        season: 2,
        episode: 2,
        title: 'Next season episode',
        airDate: '2026-12-08',
        stillUrl: null,
      },
      fetchedAt: timestamp,
    }
    await upsertItem(db, cached)
    await upsertProgress(db, row(tokenId, 'tt-series:1:2', 'tt-series', {
      type: 'series',
      season: 1,
      episode: 2,
      positionMs: 2_000_000,
      durationMs: 4_000_000,
    }))

    const res = await agent.get('/api/items/series/tt-series')

    expect(res.status).toBe(200)
    expect(res.body.item).toMatchObject({ name: 'Example Series', releaseInfo: '2020-' })
    expect(res.body.item.nextEpisode).toEqual(cached.nextEpisode)
    expect(res.body.episodes.map((episode: { videoId: string }) => episode.videoId))
      .toEqual(['tt-series:1:1', 'tt-series:1:2', 'tt-series:2:1'])
    expect(res.body.episodes[1]).toMatchObject({
      title: 'Episode 2',
      positionMs: 2_000_000,
      durationMs: 4_000_000,
    })
    expect(res.body.episodes[0].stillUrl).toBe('https://image.tmdb.org/t/p/w780/episode1.jpg')
    expect(res.body.episodes[0]).toMatchObject({ state: 'in_progress', positionMs: 0 })
  })

  it('includes episode overviews in item details and null for progress-only episodes', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-overviews',
      type: 'series',
      name: 'Overview Series',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-overviews:1:1', title: 'Pilot', season: 1, episode: 1, overview: 'Pilot synopsis.' },
        { id: 'tt-overviews:1:2', title: 'Second', season: 1, episode: 2 },
      ],
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-overviews:1:3', 'tt-overviews', {
      type: 'series',
      season: 1,
      episode: 3,
      episodeTitle: 'Extra',
    }))

    const res = await agent.get('/api/items/series/tt-overviews')

    expect(res.status).toBe(200)
    expect(res.body.episodes.map((episode: any) => [episode.episode, episode.overview])).toEqual([
      [1, 'Pilot synopsis.'],
      [2, null],
      [3, null],
    ])
  })

  it('detail item tanpa metadata tetap 200 dengan name = id', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/items/movie/local:unknown')

    expect(res.status).toBe(200)
    expect(res.body.item).toMatchObject({ metaId: 'local:unknown', name: 'local:unknown' })
    expect(res.body.episodes).toEqual([])
  })

  it('mencerminkan mark series tertunda pada continue, recent, dan detail', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertProgress(db, row(identity.tokenId, 'kitsu:show:1:1', 'kitsu:show', {
      type: 'series',
      season: 1,
      episode: 1,
      positionMs: 3_000_000,
      updatedAt: '2026-11-19T09:00:00.000Z',
    }))
    await setMetaMark(db, identity.tokenId, 'kitsu:show', 'watched', timestamp)

    const continueHistory = await agent.get('/api/history?filter=continue')
    const recent = await agent.get('/api/history?filter=recent')
    const detail = await agent.get('/api/items/series/kitsu:show')

    expect(continueHistory.body.items.some((entry: { metaId: string }) => entry.metaId === 'kitsu:show')).toBe(false)
    expect(recent.body.items.filter((entry: { metaId: string }) => entry.metaId === 'kitsu:show')).toHaveLength(1)
    expect(recent.body.items.find((entry: { metaId: string }) => entry.metaId === 'kitsu:show'))
      .toMatchObject({ state: 'watched', updatedAt: timestamp })
    expect(detail.body.item).toMatchObject({ state: 'watched', updatedAt: timestamp })
    expect(detail.body.episodes[0]).toMatchObject({
      state: 'watched',
      positionMs: 6_000_000,
      updatedAt: timestamp,
    })

    await upsertProgress(db, row(identity.tokenId, 'kitsu:show:1:1', 'kitsu:show', {
      type: 'series',
      season: 1,
      episode: 1,
      positionMs: 4_000_000,
      updatedAt: '2026-11-19T11:00:00.000Z',
    }))
    const continuedAfterEpisode = await agent.get('/api/history?filter=continue')
    const recentAfterEpisode = await agent.get('/api/history?filter=recent')
    const detailAfterEpisode = await agent.get('/api/items/series/kitsu:show')

    expect(continuedAfterEpisode.body.items.some((entry: { metaId: string }) => entry.metaId === 'kitsu:show')).toBe(true)
    expect(recentAfterEpisode.body.items.find((entry: { metaId: string }) => entry.metaId === 'kitsu:show'))
      .toMatchObject({ state: 'in_progress', updatedAt: '2026-11-19T11:00:00.000Z' })
    expect(detailAfterEpisode.body.item).toMatchObject({
      state: 'in_progress',
      updatedAt: '2026-11-19T11:00:00.000Z',
    })
  })

  it('membagi Watch history ke halaman tanpa kehilangan history', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    for (let i = 0; i < 5; i++) {
      await upsertProgress(db, row(identity.tokenId, `tt-page-${i}`, `tt-page-${i}`, {
        type: 'movie',
        updatedAt: new Date(Date.parse(timestamp) + i * 1000).toISOString(),
      }))
    }
    await setMetaMark(db, identity.tokenId, 'tt-marked', 'watched', '2026-11-19T10:01:00.000Z')

    const first = await agent.get('/api/history?filter=recent&limit=2&page=1')
    const second = await agent.get('/api/history?filter=recent&limit=2&page=2')
    const third = await agent.get('/api/history?filter=recent&limit=2&page=3')
    const last = await agent.get('/api/history?filter=recent&limit=2&page=99')

    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ page: 1, pageSize: 2, total: 6, totalPages: 3 })
    expect(first.body.items.map((item: { metaId: string }) => item.metaId))
      .toEqual(['tt-marked', 'tt-page-4'])
    expect(second.body.items.map((item: { metaId: string }) => item.metaId))
      .toEqual(['tt-page-3', 'tt-page-2'])
    expect(third.body.items.map((item: { metaId: string }) => item.metaId))
      .toEqual(['tt-page-1', 'tt-page-0'])
    expect(last.body).toMatchObject({ page: 3, items: third.body.items })
  })

  it('menolak nomor halaman Recent yang tidak valid', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/history?filter=recent&page=0')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid query' })
  })

  it('membatasi limit history maksimum 100', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/history?limit=101')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid query' })
  })

  it('membatasi Continue pada 50 item walau limit lebih besar diminta', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    for (let i = 0; i < 60; i++) {
      await upsertProgress(db, row(identity.tokenId, `tt-${i}`, `tt-${i}`, {
        type: 'movie',
        updatedAt: new Date(Date.parse(timestamp) + i * 1000).toISOString(),
      }))
    }

    const res = await agent.get('/api/history?filter=continue&limit=100')

    expect(res.status).toBe(200)
    expect(res.body.items).toHaveLength(50)
  })

  it('tetap mengizinkan Recent sampai 100 item', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    for (let i = 0; i < 60; i++) {
      await upsertProgress(db, row(identity.tokenId, `tt-${i}`, `tt-${i}`, {
        type: 'movie',
        updatedAt: new Date(Date.parse(timestamp) + i * 1000).toISOString(),
      }))
    }

    const res = await agent.get('/api/history?filter=recent&limit=100')

    expect(res.status).toBe(200)
    expect(res.body.items).toHaveLength(60)
  })

  it('mark unwatched tertunda menyembunyikan continue dan menandai detail belum ditonton', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertProgress(db, row(identity.tokenId, 'tt-show:1:1', 'tt-show', {
      type: 'series',
      season: 1,
      episode: 1,
      positionMs: 3_000_000,
      updatedAt: '2026-11-19T09:00:00.000Z',
    }))
    await setMetaMark(db, identity.tokenId, 'tt-show', 'unwatched', timestamp)

    const continued = await agent.get('/api/history?filter=continue')
    const detail = await agent.get('/api/items/series/tt-show')

    expect(continued.body.items.some((entry: { metaId: string }) => entry.metaId === 'tt-show')).toBe(false)
    expect(detail.body.item).toMatchObject({ state: 'in_progress', updatedAt: timestamp })
    expect(detail.body.episodes[0]).toMatchObject({ state: 'in_progress', positionMs: 0 })
  })

  it('includes title and current episode ratings in history and item details', async () => {
    const { db, agent, newToken, deps } = await setup()
    deps.config.tmdbApiKey = 'TMDB-KEY'
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-rated',
      type: 'series',
      name: 'Rated Series',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-rated:1:1', title: 'Pilot', season: 1, episode: 1, rating: 8.7 },
        { id: 'tt-rated:1:2', title: 'Second', season: 1, episode: 2, rating: 7.9 },
      ],
      rating: 8.4,
      tmdbCheckedAt: timestamp,
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-rated:1:1', 'tt-rated', {
      type: 'series',
      season: 1,
      episode: 1,
      episodeTitle: 'Pilot',
    }))
    await upsertItem(db, {
      metaId: 'tt-movie',
      type: 'movie',
      name: 'Rated Movie',
      poster: null,
      background: null,
      releaseInfo: '2026',
      videos: null,
      rating: 7.3,
      tmdbCheckedAt: timestamp,
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-movie', 'tt-movie', {
      updatedAt: '2026-11-19T09:58:00.000Z',
    }))

    const history = await agent.get('/api/history?filter=continue')
    const details = await agent.get('/api/items/series/tt-rated')

    expect(history.body.items.find((item: any) => item.metaId === 'tt-rated')).toMatchObject({
      rating: 8.4,
      episodeRating: 8.7,
    })
    expect(history.body.items.find((item: any) => item.metaId === 'tt-movie')).toMatchObject({
      rating: 7.3,
      episodeRating: null,
    })
    expect(details.body.item.rating).toBe(8.4)
    expect(details.body.episodes.map((episode: any) => [episode.episode, episode.rating])).toEqual([
      [1, 8.7],
      [2, 7.9],
    ])
  })

  it('hides cached ratings when no TMDB API key is configured', async () => {
    const { db, agent, newToken } = await setup()
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-rated',
      type: 'series',
      name: 'Rated Series',
      poster: 'https://image/poster.jpg',
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-rated:1:1', title: 'Pilot', season: 1, episode: 1, rating: 8.7 },
      ],
      rating: 8.4,
      tmdbCheckedAt: timestamp,
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-rated:1:1', 'tt-rated', {
      type: 'series',
      season: 1,
      episode: 1,
      episodeTitle: 'Pilot',
    }))

    const history = await agent.get('/api/history?filter=continue')
    const details = await agent.get('/api/items/series/tt-rated')

    expect(history.body.items[0]).toMatchObject({ rating: null, episodeRating: null })
    expect(details.body.item.rating).toBeNull()
    expect(details.body.episodes[0].rating).toBeNull()

    expect((await agent.post('/api/session/unlock').send({ password: 'test-password' })).status).toBe(200)
    const saved = await agent.put('/api/settings/tmdb').send({ apiKey: 'stored-key' })
    expect(saved.status).toBe(200)
    const withKey = await agent.get('/api/items/series/tt-rated')
    expect(withKey.body.item.rating).toBe(8.4)
    expect(withKey.body.episodes[0].rating).toBe(8.7)
  })

  it('fetches movie metadata when a TMDB key is configured', async () => {
    const ensured: string[] = []
    const ctx = await createTestContext({
      metadata: {
        ensure: async (type, metaId) => {
          ensured.push(`${type}:${metaId}`)
          return null
        },
        getCached: async () => null,
      },
    })
    closeDb = () => ctx.db.close()
    ctx.deps.config.publicDashboard = true
    ctx.deps.config.tmdbApiKey = 'TMDB-KEY-SENTINEL'
    const { tokenId } = await ctx.newToken()
    await upsertProgress(ctx.db, row(tokenId, 'tt-movie', 'tt-movie'))
    const app = createApp(ctx.deps)

    const res = await request(app).get('/api/items/movie/tt-movie')

    expect(res.status).toBe(200)
    expect(ensured).toEqual(['movie:tt-movie'])
  })

  it('returns cached title details only when a TMDB key is configured', async () => {
    const { db, agent, deps } = await setup()
    const details = {
      overview: 'Detailed movie overview.',
      genres: ['Drama'],
      runtime: 128,
      releaseDate: '2026-03-04',
      directors: [{ tmdbId: 601, name: 'Jane Director', profileUrl: 'https://image.tmdb.org/t/p/w185/jane.jpg' }],
      cast: [{ tmdbId: 501, name: 'Lead Actor', character: 'Hero', profileUrl: 'https://image.tmdb.org/t/p/w185/lead.jpg' }],
      productionCompanies: [{ tmdbId: 2001, name: 'Example Studio', logoUrl: null }],
      productionCountries: ['France'],
    }
    await upsertItem(db, {
      metaId: 'tt-movie',
      type: 'movie',
      name: 'Detailed Movie',
      poster: null,
      background: null,
      releaseInfo: '2026',
      videos: null,
      rating: 7.3,
      tmdbCheckedAt: timestamp,
      fetchedAt: timestamp,
      details,
    })

    const withoutKey = await agent.get('/api/items/movie/tt-movie')
    expect(withoutKey.body.item.details).toBeNull()

    deps.config.tmdbApiKey = 'TMDB-KEY-SENTINEL'
    const withKey = await agent.get('/api/items/movie/tt-movie')
    expect(withKey.body.item.details).toEqual(details)
  })

  it('averages available TMDB and IMDb ratings for each episode', async () => {
    const { db, agent, newToken, deps } = await setup()
    deps.config.tmdbApiKey = 'TMDB-KEY'
    const identity = await newToken()
    await upsertItem(db, {
      metaId: 'tt-averaged',
      type: 'series',
      name: 'Averaged Series',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-averaged:1:1', title: 'Both', season: 1, episode: 1, rating: 8.0, imdbRating: 9.0 },
        { id: 'tt-averaged:1:2', title: 'IMDb only', season: 1, episode: 2, imdbRating: 7.5 },
        { id: 'tt-averaged:1:3', title: 'TMDB only', season: 1, episode: 3, rating: 8.2 },
        { id: 'tt-averaged:1:4', title: 'None', season: 1, episode: 4 },
      ],
      rating: 8.4,
      scores: {
        imdb: 8.1,
        tmdb: 8.4,
        rottenTomatoes: 92,
        metacritic: 83,
        trakt: 8.2,
        letterboxd: 4.0,
      },
      tmdbCheckedAt: timestamp,
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(identity.tokenId, 'tt-averaged:1:1', 'tt-averaged', {
      type: 'series',
      season: 1,
      episode: 1,
      episodeTitle: 'Both',
    }))

    const history = await agent.get('/api/history?filter=continue')
    const details = await agent.get('/api/items/series/tt-averaged')

    expect(history.body.items[0].episodeRating).toBe(8.5)
    expect(details.body.item.scores).toEqual({
      imdb: 8.1,
      tmdb: 8.4,
      rottenTomatoes: 92,
      metacritic: 83,
      trakt: 8.2,
      letterboxd: 4.0,
    })
    expect(details.body.episodes.map((episode: any) => [episode.episode, episode.rating])).toEqual([
      [1, 8.5],
      [2, 7.5],
      [3, 8.2],
      [4, null],
    ])
  })

  it('exposes cached scores with an MDBList key and hides them without any ratings key', async () => {
    const { db, agent, deps } = await setup()
    const scores = { imdb: 8.1, rottenTomatoes: 92 }
    await upsertItem(db, {
      metaId: 'tt-scores',
      type: 'movie',
      name: 'Scored Movie',
      poster: null,
      background: null,
      releaseInfo: '2026',
      videos: null,
      scores,
      rating: 7.3,
      tmdbCheckedAt: timestamp,
      mdblistCheckedAt: timestamp,
      fetchedAt: timestamp,
    })

    const withoutKey = await agent.get('/api/items/movie/tt-scores')
    expect(withoutKey.body.item.scores).toBeNull()
    expect(withoutKey.body.item.rating).toBeNull()

    deps.config.mdblistApiKey = 'MDBLIST-KEY'
    const withMdblist = await agent.get('/api/items/movie/tt-scores')
    expect(withMdblist.body.item.scores).toEqual(scores)
    expect(withMdblist.body.item.rating).toBeNull()
  })

  it('fetches movie metadata when only an MDBList key is configured', async () => {
    const ensured: string[] = []
    const ctx = await createTestContext({
      metadata: {
        ensure: async (type, metaId) => {
          ensured.push(`${type}:${metaId}`)
          return null
        },
        getCached: async () => null,
      },
    })
    closeDb = () => ctx.db.close()
    ctx.deps.config.publicDashboard = true
    ctx.deps.config.mdblistApiKey = 'MDBLIST-KEY-SENTINEL'
    const { tokenId } = await ctx.newToken()
    await upsertProgress(ctx.db, row(tokenId, 'tt-movie', 'tt-movie'))
    const app = createApp(ctx.deps)

    const res = await request(app).get('/api/items/movie/tt-movie')

    expect(res.status).toBe(200)
    expect(ensured).toEqual(['movie:tt-movie'])
  })

  it('menandai completed hanya jika seluruh series sudah ditonton', async () => {
    const { db, agent, newToken } = await setup()
    const { tokenId } = await newToken()
    await upsertItem(db, {
      metaId: 'tt-show',
      type: 'series',
      name: 'Show',
      poster: 'p',
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-show:1:1', title: 'One', season: 1, episode: 1, airDate: '2026-01-01' },
        { id: 'tt-show:1:2', title: 'Two', season: 1, episode: 2, airDate: '2026-01-02' },
      ],
      fetchedAt: timestamp,
    })
    await upsertProgress(db, row(tokenId, 'tt-show:1:1', 'tt-show', {
      type: 'series', season: 1, episode: 1, state: 'watched',
    }))

    const partial = await agent.get('/api/history?filter=recent')

    expect(partial.body.items[0].completed).toBe(false)

    await upsertProgress(db, row(tokenId, 'tt-show:1:2', 'tt-show', {
      type: 'series', season: 1, episode: 2, state: 'watched',
    }))
    const done = await agent.get('/api/history?filter=recent')

    expect(done.body.items[0].completed).toBe(true)
  })

  it('menghapus item dari Lanjut Tonton dan muncul lagi setelah menonton ulang', async () => {
    const { db, agent, newToken } = await setup()
    const { tokenId } = await newToken()
    await upsertProgress(db, row(tokenId, 'tt-d', 'tt-d', {
      type: 'movie', positionMs: 1_200_000, durationMs: 6_000_000,
    }))
    expect((await agent.get('/api/history?filter=continue')).body.items.some((item: { metaId: string }) => item.metaId === 'tt-d')).toBe(true)

    const res = await agent.delete('/api/history/continue/tt-d')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ dismissed: true })
    expect((await agent.get('/api/history?filter=continue')).body.items.some((item: { metaId: string }) => item.metaId === 'tt-d')).toBe(false)

    await upsertProgress(db, row(tokenId, 'tt-d', 'tt-d', {
      type: 'movie',
      positionMs: 1_500_000,
      durationMs: 6_000_000,
      updatedAt: '2026-11-19T11:00:00.000Z',
    }))

    expect((await agent.get('/api/history?filter=continue')).body.items.some((item: { metaId: string }) => item.metaId === 'tt-d')).toBe(true)
  })
})
