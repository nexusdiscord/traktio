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

describe('search API', () => {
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

    const res = await request(app).get('/api/search?q=dune')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects missing or invalid query and page parameters', async () => {
    const { agent } = await setup()

    for (const url of [
      '/api/search',
      '/api/search?q=',
      '/api/search?q=%20%20',
      `/api/search?q=${'a'.repeat(101)}`,
      '/api/search?q=dune&page=0',
      '/api/search?q=dune&page=abc',
      '/api/search?q=dune&page=501',
    ]) {
      const res = await agent.get(url)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid search query' })
    }
  })

  it('returns 503 when no TMDB API key is configured', async () => {
    const { agent } = await setup()

    const res = await agent.get('/api/search?q=dune')

    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'TMDB is not configured' })
  })

  it('returns normalized movie, series, and person results', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({
      page: 2,
      total_pages: 3,
      total_results: 42,
      results: [
        {
          media_type: 'movie', id: 100, title: 'Dune', release_date: '2021-10-22',
          poster_path: '/dune.jpg', vote_average: 7.79,
        },
        {
          media_type: 'tv', id: 101, name: 'Dune: Prophecy', first_air_date: '2024-11-17',
          poster_path: null, vote_average: 7.2,
        },
        {
          media_type: 'person', id: 42, name: 'Timothée Chalamet',
          profile_path: '/tim.jpg', known_for_department: 'Acting',
        },
      ],
    }))
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup(true, 'TMDB-KEY-SENTINEL')

    const res = await agent.get('/api/search?q=%20Dune%20&page=2')
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(res.status).toBe(200)
    expect(url.pathname).toBe('/3/search/multi')
    expect(url.searchParams.get('query')).toBe('Dune')
    expect(url.searchParams.get('page')).toBe('2')
    expect(url.searchParams.get('include_adult')).toBe('false')
    expect(res.body).toEqual({
      query: 'Dune',
      page: 2,
      totalPages: 3,
      totalResults: 42,
      results: [
        {
          kind: 'title', type: 'movie', tmdbId: 100, title: 'Dune', year: '2021',
          posterUrl: 'https://image.tmdb.org/t/p/w500/dune.jpg', rating: 7.8,
        },
        {
          kind: 'title', type: 'series', tmdbId: 101, title: 'Dune: Prophecy', year: '2024',
          posterUrl: null, rating: 7.2,
        },
        {
          kind: 'person', tmdbId: 42, name: 'Timothée Chalamet',
          profileUrl: 'https://image.tmdb.org/t/p/w500/tim.jpg', department: 'Acting',
        },
      ],
    })
  })

  it('returns 502 when the TMDB search request fails', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    const { agent } = await setup(true, 'bad-key')

    const res = await agent.get('/api/search?q=dune')

    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'Unable to search TMDB' })
  })
})
