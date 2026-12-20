import { afterEach, describe, expect, it, vi } from 'bun:test'
import { createApp } from '../../src/app'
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

describe('similar titles API', () => {
  let closeDb: (() => void) | undefined

  afterEach(() => {
    closeDb?.()
    closeDb = undefined
    globalThis.fetch = originalFetch
  })

  async function setup(publicDashboard = true, tmdbApiKey?: string) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    if (tmdbApiKey !== undefined) ctx.deps.config.tmdbApiKey = tmdbApiKey
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false, 'key')

    const res = await request(app).get('/api/items/movie/tt1234567/similar')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects invalid media types', async () => {
    const { agent } = await setup(true, 'key')

    const res = await agent.get('/api/items/person/tt1234567/similar')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid media type' })
  })

  it('returns 503 when no TMDB API key is configured', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/items/movie/tt1234567/similar')

    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'TMDB is not configured' })
  })

  it('returns similar titles for the requested title', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 693134 }], tv_results: [] }))
      .mockResolvedValueOnce(response({
        results: [
          { id: 1, title: 'Similar One', release_date: '2020-01-01', poster_path: '/one.jpg', vote_average: 7.84 },
          { id: 2, title: 'Similar Two', release_date: '2021-02-02', poster_path: null },
        ],
      }))
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup(true, 'TMDB-KEY-SENTINEL')

    const res = await agent.get('/api/items/movie/tt1234567/similar')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      results: [
        { tmdbId: 1, mediaType: 'movie', title: 'Similar One', year: '2020', posterUrl: 'https://image.tmdb.org/t/p/w500/one.jpg', rating: 7.8 },
        { tmdbId: 2, mediaType: 'movie', title: 'Similar Two', year: '2021', posterUrl: null, rating: null },
      ],
    })
  })

  it('returns an empty list when TMDB has no match', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ movie_results: [], tv_results: [] })))
    const { agent } = await setup(true, 'key')

    const res = await agent.get('/api/items/movie/tt1234567/similar')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ results: [] })
  })

  it('returns 502 when the TMDB request fails', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ status_message: 'bad key' }, 401)))
    const { agent } = await setup(true, 'bad-key')

    const res = await agent.get('/api/items/series/tt1234567/similar')

    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'Unable to load similar titles' })
  })

  it('returns trailers for the requested title', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 42 }], tv_results: [] }))
      .mockResolvedValueOnce(response({
        results: [
          { key: 'AAA', name: 'Official Trailer', site: 'YouTube', type: 'Trailer' },
          { key: 'BBB', name: 'Clip', site: 'YouTube', type: 'Clip' },
        ],
      }))
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup(true, 'key')

    const res = await agent.get('/api/items/movie/tt1234567/trailers')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      trailers: [{ key: 'AAA', name: 'Official Trailer', type: 'Trailer' }],
    })
  })

  it('requires a session for trailers on a private dashboard', async () => {
    const { app } = await setup(false, 'key')

    const res = await request(app).get('/api/items/movie/tt1234567/trailers')

    expect(res.status).toBe(403)
  })

  it('returns 502 for trailer failures', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ status_message: 'bad key' }, 401)))
    const { agent } = await setup(true, 'key')

    const res = await agent.get('/api/items/movie/tt1234567/trailers')

    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'Unable to load trailers' })
  })
})
