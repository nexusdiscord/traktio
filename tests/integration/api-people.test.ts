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

describe('people API', () => {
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

    const res = await request(app).get('/api/people/42')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('rejects invalid person ids', async () => {
    const { agent } = await setup(true, 'key')

    for (const id of ['abc', '0', '1.5']) {
      const res = await agent.get(`/api/people/${id}`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid person id' })
    }
  })

  it('returns 503 when no TMDB API key is configured', async () => {
    const { agent } = await setup(true)

    const res = await agent.get('/api/people/42')

    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'TMDB is not configured' })
  })

  it('returns the mapped person profile and acting credits', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({
      id: 42,
      name: 'Ada Actor',
      profile_path: '/ada.jpg',
      biography: 'Born to act.',
      birthday: '1980-05-06',
      place_of_birth: 'Bandung, Indonesia',
      combined_credits: {
        cast: [
          { id: 100, media_type: 'movie', title: 'Old Movie', character: 'Lead', release_date: '2010-01-01' },
          { id: 101, media_type: 'tv', name: 'New Show', character: 'Detective', first_air_date: '2022-02-02' },
        ],
      },
    }))
    stubGlobal('fetch', fetchMock)
    const { agent } = await setup(true, 'TMDB-KEY-SENTINEL')

    const res = await agent.get('/api/people/42')
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(res.status).toBe(200)
    expect(url.pathname).toBe('/3/person/42')
    expect(url.searchParams.get('append_to_response')).toBe('combined_credits')
    expect(res.body).toEqual({
      person: {
        id: 42,
        name: 'Ada Actor',
        profileUrl: 'https://image.tmdb.org/t/p/w500/ada.jpg',
        biography: 'Born to act.',
        birthday: '1980-05-06',
        placeOfBirth: 'Bandung, Indonesia',
        credits: [
          {
            tmdbId: 101,
            mediaType: 'series',
            title: 'New Show',
            year: '2022',
            character: 'Detective',
            posterUrl: null,
            rating: null,
          },
          {
            tmdbId: 100,
            mediaType: 'movie',
            title: 'Old Movie',
            year: '2010',
            character: 'Lead',
            posterUrl: null,
            rating: null,
          },
        ],
      },
    })
  })

  it('returns 404 when TMDB has no matching person', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'not found' }, 404)))
    const { agent } = await setup(true, 'key')

    const res = await agent.get('/api/people/42')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'person not found' })
  })
})
