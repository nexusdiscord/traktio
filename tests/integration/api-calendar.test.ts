import { afterEach, describe, expect, it, vi } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import type { ProgressRow } from '../../src/domain/progress'
import type { CachedMeta } from '../../src/metadata/types'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

const timestamp = '2026-11-18T10:00:00.000Z'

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
    type: 'series',
    season: 1,
    episode: 1,
    episodeTitle: null,
    positionMs: 1_200_000,
    durationMs: 6_000_000,
    state: 'watched',
    updatedAt: timestamp,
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
    releaseInfo: null,
    videos: [],
    fetchedAt: '2026-11-19T10:00:00.000Z',
    ...values,
  }
}

describe('calendar API', () => {
  let closeDb: (() => void) | undefined
  afterEach(async () => closeDb?.())

  async function setup(publicDashboard = true, metadata?: {
    ensure: (type: 'movie' | 'series', metaId: string) => Promise<null>
    getCached: () => Promise<null>
  }) {
    const ctx = await createTestContext(metadata ? { metadata } : {})
    ctx.deps.config.publicDashboard = publicDashboard
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('requires the dashboard password when private', async () => {
    const { app } = await setup(false)

    const res = await request(app).get('/api/calendar')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects invalid month parameters', async () => {
    const { agent } = await setup()

    for (const month of ['2026-13', '2026-1', 'December', '2026-00']) {
      const res = await agent.get(`/api/calendar?month=${month}`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid month' })
    }
  })

  it('returns followed series and their episodes for the selected month', async () => {
    const ensure = vi.fn(async () => null)
    const { db, agent, newToken, deps } = await setup(true, {
      ensure,
      getCached: async () => null,
    })
    deps.clock = () => new Date('2026-11-19T10:00:00.000Z')
    const { tokenId } = await newToken()

    await upsertItem(db, series('tt-a', 'Alpha Show', {
      releaseInfo: '2021–',
      videos: [
        {
          id: 'tt-a:1:1', title: 'Pilot', season: 1, episode: 1,
          airDate: '2026-11-05', stillUrl: 'https://image/a1.jpg',
        },
        {
          id: 'tt-a:1:2', title: 'Second', season: 1, episode: 2,
          airDate: '2026-12-03',
        },
        {
          id: 'tt-a:1:3', title: 'Third', season: 1, episode: 3,
          airDate: '2026-11-20', stillUrl: 'https://image/a3.jpg',
        },
        {
          id: 'tt-a:1:4', title: 'Bad Date', season: 1, episode: 4,
          airDate: 'soon',
        },
      ],
      nextEpisode: {
        season: 1,
        episode: 3,
        title: 'Next From TMDB',
        airDate: '2026-11-20',
        stillUrl: 'https://image/next.jpg',
      },
      details: {
        overview: null,
        genres: [],
        runtime: null,
        releaseDate: null,
        directors: [],
        cast: [],
        productionCompanies: [],
        productionCountries: [],
        status: 'ongoing',
      },
    }))
    await upsertItem(db, series('tt-b', 'Beta Show', {
      videos: [
        {
          id: 'tt-b:1:1', title: 'Beta Intro', season: 1, episode: 1,
          airDate: '2026-11-21', stillUrl: 'https://image/b1.jpg',
        },
      ],
      nextEpisode: {
        season: 1,
        episode: 2,
        title: 'Beta Next',
        airDate: '2026-11-25',
        stillUrl: null,
      },
      details: {
        overview: null,
        genres: [],
        runtime: null,
        releaseDate: null,
        directors: [],
        cast: [],
        productionCompanies: [],
        productionCountries: [],
        status: 'ended',
      },
    }))
    await upsertItem(db, series('tt-in-progress', 'Partial Show'))
    await upsertItem(db, {
      ...series('tt-movie', 'Followed Movie'),
      type: 'movie',
    })

    await upsertProgress(db, row(tokenId, 'tt-a:1:1', 'tt-a', {
      updatedAt: '2026-11-18T10:00:00.000Z',
    }))
    await upsertProgress(db, row(tokenId, 'tt-a:1:2', 'tt-a', {
      episode: 2,
      updatedAt: '2026-11-18T11:00:00.000Z',
    }))
    await upsertProgress(db, row(tokenId, 'tt-a:1:3', 'tt-a', {
      episode: 3,
      state: 'in_progress',
      positionMs: 600_000,
      updatedAt: '2026-11-18T12:00:00.000Z',
    }))
    await upsertProgress(db, row(tokenId, 'tt-b:1:1', 'tt-b', {
      updatedAt: '2026-11-19T09:00:00.000Z',
    }))
    await upsertProgress(db, row(tokenId, 'tt-in-progress:1:1', 'tt-in-progress', {
      state: 'in_progress',
      positionMs: 600_000,
    }))
    await upsertProgress(db, row(tokenId, 'tt-movie', 'tt-movie', {
      type: 'movie',
      season: null,
      episode: null,
    }))

    const res = await agent.get('/api/calendar?month=2026-11')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      today: '2026-11-19',
      month: '2026-11',
      series: [
        {
          metaId: 'tt-b',
          name: 'Beta Show',
          poster: 'https://image/tt-b.jpg',
          background: null,
          status: 'ended',
          nextEpisode: {
            season: 1,
            episode: 2,
            title: 'Beta Next',
            airDate: '2026-11-25',
            stillUrl: null,
          },
          watchedEpisodes: 1,
          completed: false,
          releaseYear: null,
          nextEpisodeWatched: false,
        },
        {
          metaId: 'tt-a',
          name: 'Alpha Show',
          poster: 'https://image/tt-a.jpg',
          background: null,
          status: 'ongoing',
          nextEpisode: {
            season: 1,
            episode: 3,
            title: 'Next From TMDB',
            airDate: '2026-11-20',
            stillUrl: 'https://image/next.jpg',
          },
          watchedEpisodes: 2,
          completed: true,
          releaseYear: 2021,
          nextEpisodeWatched: false,
        },
      ],
      episodes: [
        {
          date: '2026-11-05',
          metaId: 'tt-a',
          seriesName: 'Alpha Show',
          poster: 'https://image/tt-a.jpg',
          season: 1,
          episode: 1,
          title: 'Pilot',
          stillUrl: 'https://image/a1.jpg',
        },
        {
          date: '2026-11-20',
          metaId: 'tt-a',
          seriesName: 'Alpha Show',
          poster: 'https://image/tt-a.jpg',
          season: 1,
          episode: 3,
          title: 'Third',
          stillUrl: 'https://image/a3.jpg',
        },
        {
          date: '2026-11-21',
          metaId: 'tt-b',
          seriesName: 'Beta Show',
          poster: 'https://image/tt-b.jpg',
          season: 1,
          episode: 1,
          title: 'Beta Intro',
          stillUrl: 'https://image/b1.jpg',
        },
        {
          date: '2026-11-25',
          metaId: 'tt-b',
          seriesName: 'Beta Show',
          poster: 'https://image/tt-b.jpg',
          season: 1,
          episode: 2,
          title: 'Beta Next',
          stillUrl: null,
        },
      ],
    })
    expect(ensure).toHaveBeenCalledWith('series', 'tt-b')
    expect(ensure).toHaveBeenCalledWith('series', 'tt-a')
    expect(ensure).not.toHaveBeenCalledWith('series', 'tt-movie')
    expect(ensure).not.toHaveBeenCalledWith('series', 'tt-in-progress')
  })

  it('marks whether the followed series next episode has been watched', async () => {
    const { db, agent, newToken, deps } = await setup()
    deps.clock = () => new Date('2026-11-19T10:00:00.000Z')
    const { tokenId } = await newToken()

    await upsertItem(db, series('tt-watched', 'Watched Next', {
      nextEpisode: {
        season: 1,
        episode: 2,
        title: 'Second',
        airDate: '2026-11-20',
        stillUrl: null,
      },
    }))
    await upsertItem(db, series('tt-in-progress', 'In Progress Next', {
      nextEpisode: {
        season: 2,
        episode: 1,
        title: 'Premiere',
        airDate: '2026-11-21',
        stillUrl: null,
      },
    }))
    await upsertItem(db, series('tt-no-next', 'No Next Episode'))

    await upsertProgress(db, row(tokenId, 'tt-watched:1:1', 'tt-watched'))
    await upsertProgress(db, row(tokenId, 'tt-watched:1:2', 'tt-watched', { episode: 2 }))
    await upsertProgress(db, row(tokenId, 'tt-in-progress:1:1', 'tt-in-progress'))
    await upsertProgress(db, row(tokenId, 'tt-in-progress:2:1', 'tt-in-progress', {
      season: 2,
      episode: 1,
      state: 'in_progress',
      positionMs: 600_000,
    }))
    await upsertProgress(db, row(tokenId, 'tt-no-next:1:1', 'tt-no-next'))

    const res = await agent.get('/api/calendar')

    expect(res.status).toBe(200)
    const byId = new Map(
      res.body.series.map((entry: { metaId: string; nextEpisodeWatched: boolean }) => [entry.metaId, entry]),
    )
    expect((byId.get('tt-watched') as { nextEpisodeWatched: boolean }).nextEpisodeWatched).toBe(true)
    expect((byId.get('tt-in-progress') as { nextEpisodeWatched: boolean }).nextEpisodeWatched).toBe(false)
    expect((byId.get('tt-no-next') as { nextEpisodeWatched: boolean }).nextEpisodeWatched).toBe(false)
  })

  it('defaults to the current month and filters episodes by month', async () => {
    const { db, agent, newToken, deps } = await setup()
    deps.clock = () => new Date('2026-11-19T10:00:00.000Z')
    const { tokenId } = await newToken()
    await upsertItem(db, series('tt-a', 'Alpha Show', {
      videos: [
        { id: 'tt-a:1:1', title: 'November', season: 1, episode: 1, airDate: '2026-11-05' },
        { id: 'tt-a:1:2', title: 'December', season: 1, episode: 2, airDate: '2026-12-03' },
      ],
    }))
    await upsertProgress(db, row(tokenId, 'tt-a:1:1', 'tt-a'))

    const current = await agent.get('/api/calendar')
    expect(current.body.month).toBe('2026-11')
    expect(current.body.episodes.map((episode: { title: string }) => episode.title)).toEqual(['November'])

    const december = await agent.get('/api/calendar?month=2026-12')
    expect(december.status).toBe(200)
    expect(december.body.episodes.map((episode: { title: string }) => episode.title)).toEqual(['December'])
  })

  it('returns an empty schedule when no series are followed', async () => {
    const { agent, deps } = await setup()
    deps.clock = () => new Date('2026-11-19T10:00:00.000Z')

    const res = await agent.get('/api/calendar')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      today: '2026-11-19',
      month: '2026-11',
      series: [],
      episodes: [],
    })
  })
})
