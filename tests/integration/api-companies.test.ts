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

describe('companies API', () => {
  let closeDb: (() => void) | undefined

  afterEach(() => {
    closeDb?.()
    closeDb = undefined
    globalThis.fetch = originalFetch
  })

  async function setup(publicDashboard = false, tmdbApiKey?: string) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    if (tmdbApiKey !== undefined) ctx.deps.config.tmdbApiKey = tmdbApiKey
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false, 'key')

    const res = await request(app).get('/api/companies/174')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects invalid company ids', async () => {
    const { agent } = await setup(true, 'key')

    for (const id of ['abc', '0', '1.5']) {
      const res = await agent.get(`/api/companies/${id}`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid company id' })
    }
  })

  it('returns 503 when no TMDB API key is configured', async () => {
    const { agent } = await setup(true)

    const res = await agent.get('/api/companies/174')

    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'TMDB is not configured' })
  })

  it('returns the mapped studio profile and productions', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      if (url.pathname === '/3/company/174') {
        return response({
          id: 174,
          name: 'Warner Bros. Pictures',
          logo_path: '/studio.png',
          description: 'Studio overview.',
          headquarters: 'Burbank, California',
          origin_country: 'US',
          homepage: 'https://www.warnerbros.com',
        })
      }
      if (url.pathname === '/3/discover/movie') {
        expect(url.searchParams.get('with_companies')).toBe('174')
        return response({
          results: [{
            id: 200,
            title: 'Old Movie',
            release_date: '2010-07-15',
            poster_path: '/old.jpg',
            vote_average: 8.54,
          }],
        })
      }
      if (url.pathname === '/3/discover/tv') {
        expect(url.searchParams.get('with_companies')).toBe('174')
        return response({
          results: [{
            id: 300,
            name: 'New Show',
            first_air_date: '2022-02-02',
            poster_path: '/series.jpg',
            vote_average: 8.25,
          }],
        })
      }
      return response({ status_message: 'not found' }, 404)
    })
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup(true, 'TMDB-KEY-SENTINEL')

    const res = await agent.get('/api/companies/174')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      company: {
        id: 174,
        name: 'Warner Bros. Pictures',
        logoUrl: 'https://image.tmdb.org/t/p/w500/studio.png',
        description: 'Studio overview.',
        headquarters: 'Burbank, California',
        originCountry: 'US',
        homepage: 'https://www.warnerbros.com',
        credits: [
          {
            tmdbId: 300,
            mediaType: 'series',
            title: 'New Show',
            year: '2022',
            posterUrl: 'https://image.tmdb.org/t/p/w500/series.jpg',
            rating: 8.3,
          },
          {
            tmdbId: 200,
            mediaType: 'movie',
            title: 'Old Movie',
            year: '2010',
            posterUrl: 'https://image.tmdb.org/t/p/w500/old.jpg',
            rating: 8.5,
          },
        ],
      },
    })
  })

  it('returns 404 when TMDB has no matching company', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'not found' }, 404)))
    const { agent } = await setup(true, 'key')

    const res = await agent.get('/api/companies/174')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'company not found' })
  })
})
