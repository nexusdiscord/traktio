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

describe('credits resolve API', () => {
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

    const res = await request(app).get('/api/credits/movie/42')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects invalid media types and title ids', async () => {
    const { agent } = await setup(true, 'key')

    const badType = await agent.get('/api/credits/person/42')
    expect(badType.status).toBe(400)
    expect(badType.body).toEqual({ error: 'invalid media type' })

    for (const id of ['abc', '0', '1.5']) {
      const res = await agent.get(`/api/credits/movie/${id}`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid title id' })
    }
  })

  it('returns 503 when no TMDB API key is configured', async () => {
    const { agent } = await setup(true)

    const res = await agent.get('/api/credits/movie/42')

    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'TMDB is not configured' })
  })

  it('resolves a TMDB title id to its IMDb id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ id: 42, imdb_id: 'tt1234567' }))
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup(true, 'TMDB-KEY-SENTINEL')

    const res = await agent.get('/api/credits/movie/42')
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(res.status).toBe(200)
    expect(url.pathname).toBe('/3/movie/42/external_ids')
    expect(res.body).toEqual({ title: { type: 'movie', id: 'tt1234567' } })
  })

  it('returns 404 for malformed IMDb ids and upstream 404 responses', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ id: 42, imdb_id: 'nm123' })))
    const { agent } = await setup(true, 'key')

    const malformed = await agent.get('/api/credits/movie/42')
    expect(malformed.status).toBe(404)
    expect(malformed.body).toEqual({ error: 'title not found' })

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'not found' }, 404)))
    const missing = await agent.get('/api/credits/series/42')
    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ error: 'title not found' })
  })
})
