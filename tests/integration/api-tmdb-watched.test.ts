import { afterEach, describe, expect, it, vi } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

const originalFetch = globalThis.fetch
const stubGlobal = (name: string, value: unknown) => {
  ;(globalThis as unknown as Record<string, unknown>)[name] = value
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('watched annotations on TMDB covers', () => {
  let closeDb: (() => void) | undefined

  afterEach(async () => {
    closeDb?.()
    closeDb = undefined
    globalThis.fetch = originalFetch
  })

  async function setup() {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = true
    ctx.deps.config.tmdbApiKey = 'key'
    await upsertItem(ctx.db, {
      metaId: 'tt1',
      type: 'movie',
      name: 'Known',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: null,
      tmdbId: 42,
      fetchedAt: '2026-12-01T00:00:00.000Z',
    })
    await upsertProgress(ctx.db, {
      tokenId: 1,
      videoId: 'tt1',
      metaId: 'tt1',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 0,
      durationMs: 0,
      state: 'watched',
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, agent: request.agent(app) }
  }

  it('marks matched search results as watched', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      page: 1,
      total_pages: 1,
      total_results: 2,
      results: [
        { media_type: 'movie', id: 42, title: 'Known', release_date: '2020-01-01' },
        { media_type: 'movie', id: 99, title: 'Unknown', release_date: '2021-01-01' },
      ],
    })))
    const { agent } = await setup()

    const res = await agent.get('/api/search?q=dune')

    const byId = Object.fromEntries(res.body.results.map((result: { tmdbId: number; watched: boolean }) => [result.tmdbId, result.watched]))
    expect(byId[42]).toBe(true)
    expect(byId[99]).toBeUndefined()
  })

  it('backfills the TMDB mapping from an exact title and year match', async () => {
    const { db, agent } = await setup()
    await upsertItem(db, {
      metaId: 'tt2',
      type: 'movie',
      name: 'Legacy Title',
      poster: null,
      background: null,
      releaseInfo: '2022-05-01',
      videos: null,
      fetchedAt: '2026-12-01T00:00:00.000Z',
    })
    await upsertProgress(db, {
      tokenId: 1,
      videoId: 'tt2',
      metaId: 'tt2',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 0,
      durationMs: 0,
      state: 'watched',
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      page: 1,
      total_pages: 1,
      total_results: 1,
      results: [
        { media_type: 'movie', id: 77, title: 'Legacy Title', release_date: '2022-05-01' },
      ],
    })))

    const res = await agent.get('/api/search?q=legacy')

    expect(res.body.results[0].watched).toBe(true)
    expect(await db.query("SELECT tmdb_id FROM items WHERE meta_id = 'tt2'").get()).toEqual({ tmdb_id: 77 })
  })

  it('marks matched person credits as watched', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      id: 525,
      name: 'Nolan',
      combined_credits: {
        cast: [
          { id: 42, media_type: 'movie', title: 'Known', character: 'Actor' },
          { id: 99, media_type: 'movie', title: 'Unknown', character: 'Actor' },
        ],
      },
    })))
    const { agent } = await setup()

    const res = await agent.get('/api/people/525')

    const byId = Object.fromEntries(res.body.person.credits.map((credit: { tmdbId: number; watched: boolean }) => [credit.tmdbId, credit.watched]))
    expect(byId[42]).toBe(true)
    expect(byId[99]).toBeUndefined()
  })

  it('marks matched similar titles as watched', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 42 }] }))
      .mockResolvedValueOnce(response({
        results: [
          { id: 42, title: 'Known', release_date: '2020-01-01' },
          { id: 99, title: 'Unknown', release_date: '2021-01-01' },
        ],
      }))
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup()

    const res = await agent.get('/api/items/movie/tt1/similar')

    const byId = Object.fromEntries(res.body.results.map((title: { tmdbId: number; watched: boolean }) => [title.tmdbId, title.watched]))
    expect(byId[42]).toBe(true)
    expect(byId[99]).toBeUndefined()
  })
})
