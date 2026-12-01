import { describe, expect, it } from 'bun:test'
import { createTraktClient } from '../../src/trakt/client'

describe('Trakt API client', () => {
  it('builds the OAuth authorize URL with callback and state', () => {
    const client = createTraktClient({
      clientId: 'client-id',
      redirectUri: 'https://tracker.example/api/trakt/callback',
    })
    const url = new URL(client.authorizeUrl('state-123', 'challenge-123'))

    expect(url.origin).toBe('https://auth.trakt.tv')
    expect(url.pathname).toBe('/oauth/authorize')
    expect(url.searchParams.get('client_id')).toBe('client-id')
    expect(url.searchParams.get('redirect_uri')).toBe('https://tracker.example/api/trakt/callback')
    expect(url.searchParams.get('state')).toBe('state-123')
    expect(url.searchParams.get('code_challenge')).toBe('challenge-123')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })

  it('sends API v2 headers and gathers playback pages', async () => {
    const requests: Request[] = []
    const client = createTraktClient({
      clientId: 'client-id',
      redirectUri: 'http://localhost:7000/api/trakt/callback',
      fetchImpl: async (input, init) => {
        requests.push(new Request(input, init))
        return new Response('[]', { status: 200 })
      },
    })

    const playback = await client.getPlayback('access-token', '2026-11-30T10:00:00.000Z')

    expect(playback).toEqual({ movies: [], episodes: [] })
    expect(requests).toHaveLength(2)
    expect(requests[0].headers.get('trakt-api-version')).toBe('2')
    expect(requests[0].headers.get('trakt-api-key')).toBe('client-id')
    expect(requests[0].headers.get('Authorization')).toBe('Bearer access-token')
    expect(new URL(requests[0].url).searchParams.get('start_at')).toBe('2026-11-30T10:00:00.000Z')
  })

  it('exchanges a PKCE OAuth code and validates the token response', async () => {
    let body: Record<string, string> = {}
    const client = createTraktClient({
      clientId: 'client-id',
      redirectUri: 'https://tracker.example/api/trakt/callback',
      fetchImpl: async (_input, init) => {
        body = JSON.parse(String(init?.body)) as Record<string, string>
        return Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 604800, created_at: 100 })
      },
    })

    await expect(client.exchangeCode('authorization-code', 'verifier-123')).resolves.toMatchObject({
      access_token: 'access', refresh_token: 'refresh',
    })
    expect(body).toEqual({
      grant_type: 'authorization_code',
      code: 'authorization-code',
      client_id: 'client-id',
      redirect_uri: 'https://tracker.example/api/trakt/callback',
      code_verifier: 'verifier-123',
    })
  })

  it('follows pagination when the first page is full', async () => {
    const pages: number[] = []
    const client = createTraktClient({
      clientId: 'client-id',
      redirectUri: 'http://localhost:7000/api/trakt/callback',
      fetchImpl: async (input) => {
        const url = new URL(String(input))
        const page = Number(url.searchParams.get('page'))
        pages.push(page)
        const records = url.pathname.endsWith('/movies') && page === 1
          ? Array.from({ length: 100 }, (_, index) => ({ id: index + 1 }))
          : []
        return Response.json(records)
      },
    })

    const playback = await client.getPlayback('access')

    expect(playback.movies).toHaveLength(100)
    expect(pages).toContain(2)
  })
})
