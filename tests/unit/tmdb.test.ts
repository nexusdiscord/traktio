import { afterEach, describe, expect, it, vi } from 'bun:test'
import type { MetaInfo } from '../../src/metadata/types'
import { enrichMovieWithTmdb, enrichSeriesWithTmdb } from '../../src/metadata/tmdb'
import { createMetadataFetcher } from '../../src/metadata/service'

const originalFetch = globalThis.fetch
const stubGlobal = (name: string, value: unknown) => {
  ;(globalThis as unknown as Record<string, unknown>)[name] = value
}

const meta: MetaInfo = {
  metaId: 'tt0898266',
  type: 'series',
  name: 'The Big Bang Theory',
  poster: 'https://img/poster.jpg',
  background: null,
  releaseInfo: '2007-2019',
  videos: [{ id: 'tt0898266:2:5', title: 'The Original Episode', season: 2, episode: 5 }],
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

describe('TMDB series enrichment', () => {
  it('maps next airing and episode stills while preserving Stremio identifiers', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({ next_episode_to_air: {
        season_number: 2,
        episode_number: 6,
        name: 'The Return',
        air_date: '2026-12-08',
        still_path: '/next.jpg',
      } }))
      .mockResolvedValueOnce(response({ episodes: [{
        season_number: 2,
        episode_number: 5,
        still_path: '/episode.jpg',
      }] }))
    stubGlobal('fetch', fetchMock)

    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const enriched = await enrichSeriesWithTmdb(meta, 'TMDB-KEY-SENTINEL', new AbortController().signal, logger)
    const findUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(findUrl.searchParams.get('external_source')).toBe('imdb_id')
    expect(enriched.nextEpisode).toEqual({
      season: 2,
      episode: 6,
      title: 'The Return',
      airDate: '2026-12-08',
      stillUrl: 'https://image.tmdb.org/t/p/w780/next.jpg',
    })
    expect(enriched.videos).toEqual([{
      ...meta.videos![0],
      stillUrl: 'https://image.tmdb.org/t/p/w780/episode.jpg',
    }])
    expect(enriched.videos?.[0].id).toBe(meta.videos?.[0].id)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('loads episode previews from TMDB when Cinemeta has no episode list', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({ seasons: [{ season_number: 2 }] }))
      .mockResolvedValueOnce(response({ episodes: [{
        season_number: 2,
        episode_number: 22,
        name: 'New Beginnings',
        still_path: '/current-episode.jpg',
      }] }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichSeriesWithTmdb(
      { ...meta, videos: [] },
      'key',
      new AbortController().signal,
    )

    expect(enriched.videos).toContainEqual({
      id: 'tt0898266:2:22',
      title: 'New Beginnings',
      season: 2,
      episode: 22,
      stillUrl: 'https://image.tmdb.org/t/p/w780/current-episode.jpg',
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('keeps Cinemeta metadata when TMDB has no series match', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ tv_results: [] })))

    const enriched = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)

    expect(enriched).toMatchObject(meta)
    expect(enriched.tmdbCheckedAt).toBeString()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('keeps Cinemeta metadata and logs no credential when a TMDB request fails', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    const warnings: unknown[] = []
    const logger = {
      info: vi.fn(),
      warn: (_message: string, fields?: Record<string, unknown>) => warnings.push(fields),
      error: vi.fn(),
    }

    const enriched = await enrichSeriesWithTmdb(meta, 'TMDB-KEY-SENTINEL', new AbortController().signal, logger)

    expect(enriched).toMatchObject(meta)
    expect(enriched.tmdbCheckedAt).toBeString()
    expect(warnings).toEqual([{
      metaId: meta.metaId,
      status: 401,
      path: '/3/find/tt0898266',
    }])
    expect(JSON.stringify(warnings)).not.toContain('TMDB-KEY-SENTINEL')
    expect(JSON.stringify(warnings)).not.toContain('api_key')
  })

  it('ignores malformed episode and air-date fields', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({ next_episode_to_air: {
        season_number: '2', episode_number: 6, name: 'Bad date', air_date: 'soon', still_path: null,
      } }))
      .mockResolvedValueOnce(response({ episodes: [{ season_number: 2, episode_number: '5', still_path: '/bad.jpg' }] }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)

    expect(enriched.nextEpisode).toBeNull()
    expect(enriched.videos).toEqual(meta.videos)
  })

  it('maps title and episode ratings from TMDB to one decimal', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({ vote_average: 8.26 }))
      .mockResolvedValueOnce(response({ episodes: [{
        season_number: 2,
        episode_number: 5,
        name: 'Rated Episode',
        still_path: '/rated.jpg',
        vote_average: 7.84,
      }] }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)

    expect(enriched.rating).toBe(8.3)
    expect(enriched.videos?.[0]).toMatchObject({
      id: meta.videos![0].id,
      stillUrl: 'https://image.tmdb.org/t/p/w780/rated.jpg',
      rating: 7.8,
    })
  })

  it('adds TMDB rating without replacing existing episode still', async () => {
    const withStill: MetaInfo = {
      ...meta,
      videos: [{ ...meta.videos![0], stillUrl: 'https://image/cinemeta.jpg' }],
    }
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response({ episodes: [{
        season_number: 2,
        episode_number: 5,
        still_path: '/tmdb.jpg',
        vote_average: 8.15,
      }] })))

    const enriched = await enrichSeriesWithTmdb(withStill, 'key', new AbortController().signal)

    expect(enriched.videos?.[0]).toMatchObject({
      stillUrl: 'https://image/cinemeta.jpg',
      rating: 8.2,
    })
  })

  it('ignores invalid TMDB series and episode rating values', async () => {
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({ vote_average: 0 }))
      .mockResolvedValueOnce(response({ episodes: [{
        season_number: 2,
        episode_number: 5,
        vote_average: 11,
      }] })))

    const enriched = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)

    expect(enriched.rating).toBeUndefined()
    expect(enriched.videos).toEqual(meta.videos)
  })
})

describe('TMDB movie artwork enrichment', () => {
  it('fills missing poster and backdrop from an IMDb lookup', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ movie_results: [{
      id: 456,
      poster_path: '/movie-poster.jpg',
      backdrop_path: '/movie-backdrop.jpg',
      vote_average: 7.25,
    }] }))
    stubGlobal('fetch', fetchMock)
    const movie: MetaInfo = {
      metaId: 'tt27165187',
      type: 'movie',
      name: 'Example Movie',
      poster: null,
      background: null,
      releaseInfo: '2026',
      videos: null,
      fetchedAt: '2026-12-01T00:00:00.000Z',
    }

    const enriched = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)
    const findUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(findUrl.searchParams.get('external_source')).toBe('imdb_id')
    expect(enriched.poster).toBe('https://image.tmdb.org/t/p/w500/movie-poster.jpg')
    expect(enriched.background).toBe('https://image.tmdb.org/t/p/w1280/movie-backdrop.jpg')
    expect(enriched.rating).toBe(7.3)
  })

  it('ignores invalid TMDB movie ratings', async () => {
    const movie: MetaInfo = {
      metaId: 'tt27165187',
      type: 'movie',
      name: 'Example Movie',
      poster: 'https://image/poster.jpg',
      background: null,
      releaseInfo: '2026',
      videos: null,
      fetchedAt: '2026-12-01T00:00:00.000Z',
    }

    for (const vote_average of [0, -1, 11, '8.2']) {
      stubGlobal('fetch', vi.fn().mockResolvedValue(response({ movie_results: [{ vote_average }] })))
      const enriched = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)
      expect(enriched.rating).toBeUndefined()
    }
  })

  it('uses TMDB movie artwork through the metadata fetcher', async () => {
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ meta: {
        name: 'Example Movie',
        poster: null,
        background: null,
        releaseInfo: '2026',
        videos: [],
      } }))
      .mockResolvedValueOnce(response({ movie_results: [{ poster_path: '/movie-poster.jpg' }] })))

    const fetched = await createMetadataFetcher('key')('movie', 'tt27165187', new AbortController().signal)

    expect(fetched?.poster).toBe('https://image.tmdb.org/t/p/w500/movie-poster.jpg')
  })

  it('resolves a runtime TMDB key provider on each metadata lookup', async () => {
    let currentKey: string | undefined
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ meta: {
        name: 'Late Movie',
        poster: 'https://image/poster.jpg',
        background: null,
        releaseInfo: '2026',
        videos: [],
      } }))
      .mockResolvedValueOnce(response({ meta: {
        name: 'Late Movie',
        poster: 'https://image/poster.jpg',
        background: null,
        releaseInfo: '2026',
        videos: [],
      } }))
      .mockResolvedValueOnce(response({ movie_results: [{ vote_average: 8.5 }] }))
    stubGlobal('fetch', fetchMock)
    const fetcher = createMetadataFetcher(() => currentKey)

    const before = await fetcher('movie', 'tt1234567', new AbortController().signal)
    expect(before?.rating).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    currentKey = 'late-key'
    const after = await fetcher('movie', 'tt1234567', new AbortController().signal)
    expect(after?.rating).toBe(8.5)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
