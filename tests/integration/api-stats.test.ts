import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import type { ProgressRow } from '../../src/domain/progress'
import type { CachedMeta } from '../../src/metadata/types'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

function meta(metaId: string, name: string): CachedMeta {
  return {
    metaId,
    type: 'movie',
    name,
    poster: null,
    background: null,
    releaseInfo: '2020',
    videos: null,
    rating: 7.5,
    details: {
      overview: null,
      genres: ['Drama'],
      runtime: 100,
      releaseDate: '2020-01-01',
      directors: [],
      cast: [],
      productionCompanies: [],
      productionCountries: [],
    },
    fetchedAt: '2026-11-01T00:00:00.000Z',
  }
}

function watched(tokenId: number, metaId: string, updatedAt: string): ProgressRow {
  return {
    tokenId,
    videoId: metaId,
    metaId,
    type: 'movie',
    season: null,
    episode: null,
    episodeTitle: null,
    positionMs: 0,
    durationMs: 0,
    state: 'watched',
    updatedAt,
  }
}

describe('watch stats API', () => {
  let closeDb: (() => void) | undefined

  afterEach(() => {
    closeDb?.()
    closeDb = undefined
  })

  async function setup(publicDashboard = true) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false)

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects an unknown period', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/stats?period=week')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid request' })
  })

  it('returns safe zero stats before any token or watch activity exists', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      period: 'all',
      totals: { titles: 0, movies: 0, series: 0, episodes: 0, inProgress: 0 },
      topGenres: [],
      topActors: [],
      topDirectors: [],
      topCreators: [],
    })
    expect(res.body.ratings.average).toBeNull()
    expect(res.body.completion.rate).toBeNull()
    expect(res.body.weekdayActivity).toEqual([
      { weekday: 'Monday', count: 0 },
      { weekday: 'Tuesday', count: 0 },
      { weekday: 'Wednesday', count: 0 },
      { weekday: 'Thursday', count: 0 },
      { weekday: 'Friday', count: 0 },
      { weekday: 'Saturday', count: 0 },
      { weekday: 'Sunday', count: 0 },
    ])
  })

  it('returns aggregated all-time stats and filters by month', async () => {
    const { db, agent, newToken } = await setup()
    const { tokenId } = await newToken()
    upsertItem(db, meta('tt1', 'First'))
    upsertItem(db, meta('tt2', 'Second'))
    upsertProgress(db, watched(tokenId, 'tt1', '2026-11-10T10:00:00.000Z'))
    upsertProgress(db, watched(tokenId, 'tt2', '2026-10-31T23:59:59.000Z'))

    const all = await agent.get('/api/stats')
    const month = await agent.get('/api/stats?period=month')
    const year = await agent.get('/api/stats?period=year')

    expect(all.status).toBe(200)
    expect(all.body.period).toBe('all')
    expect(all.body.totals.titles).toBe(2)
    expect(all.body.watchTime.minutes).toBe(200)
    expect(month.status).toBe(200)
    expect(month.body.period).toBe('month')
    expect(month.body.totals.titles).toBe(1)
    expect(month.body.watchTime.minutes).toBe(100)
    expect(month.body.topGenres).toEqual([{ name: 'Drama', count: 1, share: 100 }])
    expect(year.body.totals.titles).toBe(2)
    expect(all.body.weekdayActivity).toHaveLength(7)
    expect(all.body.weekdayActivity).toEqual([
      { weekday: 'Monday', count: 0 },
      { weekday: 'Tuesday', count: 1 },
      { weekday: 'Wednesday', count: 0 },
      { weekday: 'Thursday', count: 0 },
      { weekday: 'Friday', count: 0 },
      { weekday: 'Saturday', count: 1 },
      { weekday: 'Sunday', count: 0 },
    ])
    expect(year.body.weekdayActivity).toEqual(all.body.weekdayActivity)
    expect(month.body.weekdayActivity).toEqual([
      { weekday: 'Monday', count: 0 },
      { weekday: 'Tuesday', count: 1 },
      { weekday: 'Wednesday', count: 0 },
      { weekday: 'Thursday', count: 0 },
      { weekday: 'Friday', count: 0 },
      { weekday: 'Saturday', count: 0 },
      { weekday: 'Sunday', count: 0 },
    ])
  })
})
