import { afterEach, describe, expect, it, vi } from 'bun:test'
import { enrichWithMdblist, parseMdblistScores } from '../../src/metadata/mdblist'
import { createMetadataFetcher } from '../../src/metadata/service'
import type { MetaInfo } from '../../src/metadata/types'

const originalFetch = globalThis.fetch
const meta: MetaInfo = {
  metaId: 'tt0898266',
  type: 'series',
  name: 'The Big Bang Theory',
  poster: 'https://img/poster.jpg',
  background: null,
  releaseInfo: '2007-2019',
  videos: null,
  fetchedAt: '2026-12-01T00:00:00.000Z',
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('MDBList ratings', () => {
  it('maps aggregated provider scores from a 100-point scale', () => {
    const scores = parseMdblistScores({
      ratings: [
        { source: 'imdb', value: 8.1, score: 81 },
        { source: 'tmdb', value: 76, score: 76 },
        { source: 'trakt', value: 78, score: 78 },
        { source: 'tomatoes', value: 97, score: 97 },
        { source: 'metacritic', value: 87, score: 87 },
        { source: 'letterboxd', value: 8, score: 80 },
        { source: 'metacriticuser', value: null, score: null },
        { source: 'unknown', value: 50, score: 50 },
      ],
    })

    expect(scores).toEqual({
      imdb: 8.1,
      tmdb: 7.6,
      trakt: 7.8,
      rottenTomatoes: 97,
      metacritic: 87,
      letterboxd: 8,
    })
  })

  it('returns null for malformed payloads and empty rating lists', () => {
    expect(parseMdblistScores(null)).toBeNull()
    expect(parseMdblistScores({ ratings: 'bad' })).toBeNull()
    expect(parseMdblistScores({ ratings: [{ source: 'imdb', score: 0 }] })).toBeNull()
  })

  it('merges scores into cached metadata and marks the lookup as checked', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({
      ratings: [
        { source: 'imdb', score: 81 },
        { source: 'tomatoes', score: 97 },
      ],
    }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const enriched = await enrichWithMdblist(
      { ...meta, scores: { imdb: 7.5, tmdb: 8.2 } },
      'MDBLIST-KEY-SENTINEL',
      new AbortController().signal,
    )
    const requestUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(requestUrl.origin + requestUrl.pathname).toBe('https://api.mdblist.com/imdb/show/tt0898266')
    expect(requestUrl.searchParams.get('apikey')).toBe('MDBLIST-KEY-SENTINEL')
    expect(enriched.scores).toEqual({ imdb: 8.1, tmdb: 8.2, rottenTomatoes: 97 })
    expect(enriched.mdblistCheckedAt).toBeString()
  })

  it('marks permanent failures as checked but retries transient failures', async () => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }

    globalThis.fetch = vi.fn().mockResolvedValue(response({ error: 'unauthorized' }, 401)) as unknown as typeof fetch
    const unauthorized = await enrichWithMdblist(meta, 'bad-key', new AbortController().signal, logger)
    expect(unauthorized.mdblistCheckedAt).toBeString()
    expect(unauthorized.scores).toBeUndefined()
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('bad-key')

    globalThis.fetch = vi.fn().mockResolvedValue(response({ error: 'unavailable' }, 503)) as unknown as typeof fetch
    const unavailable = await enrichWithMdblist(meta, 'key', new AbortController().signal, logger)
    expect(unavailable.mdblistCheckedAt).toBeUndefined()

    globalThis.fetch = vi.fn().mockResolvedValue(response({ ratings: [] })) as unknown as typeof fetch
    const empty = await enrichWithMdblist(meta, 'key', new AbortController().signal, logger)
    expect(empty.mdblistCheckedAt).toBeString()
    expect(empty.scores).toBeUndefined()
  })

  it('runs MDBList enrichment through the metadata fetcher', async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(response({ meta: { name: 'Series', videos: [] } }))
      .mockResolvedValueOnce(response({ ratings: [{ source: 'imdb', score: 81 }, { source: 'trakt', score: 78 }] })) as unknown as typeof fetch

    const fetched = await createMetadataFetcher(undefined, undefined, { mdblistApiKey: 'key' })(
      'series',
      'tt0898266',
      new AbortController().signal,
    )

    expect(fetched?.scores).toEqual({ imdb: 8.1, trakt: 7.8 })
  })
})
