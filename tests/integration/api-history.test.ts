import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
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
  afterEach(() => closeDb?.())

  function setup() {
    const ctx = createTestContext()
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('mengembalikan 401 tanpa cookie', async () => {
    const { app } = setup()

    expect((await request(app).get('/api/history')).status).toBe(401)
  })

  it('mengembalikan item dengan progress terhitung dan day dari TZ', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    const { tokenId } = identity
    upsertProgress(db, row(tokenId, 'tt1', 'tt1'))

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

  it('filter recent mengembalikan satu entri per item', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    const { tokenId } = identity
    upsertProgress(db, row(tokenId, 'tt1:1:1', 'tt1', {
      type: 'series',
      season: 1,
      episode: 1,
      updatedAt: '2026-11-19T09:50:00.000Z',
    }))
    upsertProgress(db, row(tokenId, 'tt1:1:2', 'tt1', {
      type: 'series',
      season: 1,
      episode: 2,
      updatedAt: '2026-11-19T09:59:00.000Z',
    }))

    const res = await agent.get('/api/history?filter=recent')

    expect(res.body.items).toHaveLength(1)
    expect(res.body.items[0]).toMatchObject({ metaId: 'tt1', episode: 2 })
  })

  it('filter tidak dikenal jatuh ke continue', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    const { tokenId } = identity
    upsertProgress(db, row(tokenId, 'tt1', 'tt1', { type: 'movie' }))
    upsertProgress(db, row(tokenId, 'tt2', 'tt2', { type: 'movie', state: 'watched' }))

    const res = await agent.get('/api/history?filter=unknown')

    expect(res.body.items.map((item: { metaId: string }) => item.metaId)).toEqual(['tt1'])
  })

  it('detail serial memuat semua episode terurut season dan episode', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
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
        { id: 'tt-series:1:1', title: 'Episode 1', season: 1, episode: 1 },
      ],
      fetchedAt: timestamp,
    }
    upsertItem(db, cached)
    upsertProgress(db, row(tokenId, 'tt-series:1:2', 'tt-series', {
      type: 'series',
      season: 1,
      episode: 2,
      positionMs: 2_000_000,
      durationMs: 4_000_000,
    }))

    const res = await agent.get('/api/items/series/tt-series')

    expect(res.status).toBe(200)
    expect(res.body.item).toMatchObject({ name: 'Example Series', releaseInfo: '2020-' })
    expect(res.body.episodes.map((episode: { videoId: string }) => episode.videoId))
      .toEqual(['tt-series:1:1', 'tt-series:1:2', 'tt-series:2:1'])
    expect(res.body.episodes[1]).toMatchObject({
      title: 'Episode 2',
      positionMs: 2_000_000,
      durationMs: 4_000_000,
    })
    expect(res.body.episodes[0]).toMatchObject({ state: 'in_progress', positionMs: 0 })
  })

  it('detail item tanpa metadata tetap 200 dengan name = id', async () => {
    const { agent } = setup()
    await agent.post('/api/tokens')

    const res = await agent.get('/api/items/movie/local:unknown')

    expect(res.status).toBe(200)
    expect(res.body.item).toMatchObject({ metaId: 'local:unknown', name: 'local:unknown' })
    expect(res.body.episodes).toEqual([])
  })

  it('mencerminkan mark series tertunda pada continue, recent, dan detail', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    upsertProgress(db, row(identity.tokenId, 'kitsu:show:1:1', 'kitsu:show', {
      type: 'series',
      season: 1,
      episode: 1,
      positionMs: 3_000_000,
      updatedAt: '2026-11-19T09:00:00.000Z',
    }))
    setMetaMark(db, identity.tokenId, 'kitsu:show', 'watched', timestamp)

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

    upsertProgress(db, row(identity.tokenId, 'kitsu:show:1:1', 'kitsu:show', {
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

  it('membatasi limit history maksimum 100', async () => {
    const { agent } = setup()
    await agent.post('/api/tokens')

    const res = await agent.get('/api/history?limit=101')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid query' })
  })

  it('membatasi Continue pada 50 item walau limit lebih besar diminta', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    for (let i = 0; i < 60; i++) {
      upsertProgress(db, row(identity.tokenId, `tt-${i}`, `tt-${i}`, {
        type: 'movie',
        updatedAt: new Date(Date.parse(timestamp) + i * 1000).toISOString(),
      }))
    }

    const res = await agent.get('/api/history?filter=continue&limit=100')

    expect(res.status).toBe(200)
    expect(res.body.items).toHaveLength(50)
  })

  it('tetap mengizinkan Recent sampai 100 item', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    for (let i = 0; i < 60; i++) {
      upsertProgress(db, row(identity.tokenId, `tt-${i}`, `tt-${i}`, {
        type: 'movie',
        updatedAt: new Date(Date.parse(timestamp) + i * 1000).toISOString(),
      }))
    }

    const res = await agent.get('/api/history?filter=recent&limit=100')

    expect(res.status).toBe(200)
    expect(res.body.items).toHaveLength(60)
  })

  it('mark unwatched tertunda menyembunyikan continue dan menandai detail belum ditonton', async () => {
    const { db, agent, newToken } = setup()
    const identity = newToken()
    await agent.post('/api/tokens').send({ token: identity.token })
    upsertProgress(db, row(identity.tokenId, 'tt-show:1:1', 'tt-show', {
      type: 'series',
      season: 1,
      episode: 1,
      positionMs: 3_000_000,
      updatedAt: '2026-11-19T09:00:00.000Z',
    }))
    setMetaMark(db, identity.tokenId, 'tt-show', 'unwatched', timestamp)

    const continued = await agent.get('/api/history?filter=continue')
    const detail = await agent.get('/api/items/series/tt-show')

    expect(continued.body.items.some((entry: { metaId: string }) => entry.metaId === 'tt-show')).toBe(false)
    expect(detail.body.item).toMatchObject({ state: 'in_progress', updatedAt: timestamp })
    expect(detail.body.episodes[0]).toMatchObject({ state: 'in_progress', positionMs: 0 })
  })
})
