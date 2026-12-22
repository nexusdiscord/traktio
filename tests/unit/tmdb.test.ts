import { afterEach, describe, expect, it, vi } from 'bun:test'
import type { MetaInfo } from '../../src/metadata/types'
import { enrichMovieWithTmdb, enrichSeriesWithTmdb, fetchCompanyWithTmdb, fetchPersonWithTmdb, fetchSearchWithTmdb, fetchTitleImdbIdWithTmdb, fetchTitleRecommendationsWithTmdb, fetchTitleTrailersWithTmdb, fetchTmdbIdByImdbId, isActingRole } from '../../src/metadata/tmdb'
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
        air_date: '2026-12-01',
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
      airDate: '2026-12-01',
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

  it('maps trimmed episode overviews and fills missing cached overviews', async () => {
    const withOverview: MetaInfo = {
      ...meta,
      videos: [
        { ...meta.videos![0], overview: 'Existing overview.' },
        { id: 'tt0898266:2:6', title: 'Second', season: 2, episode: 6 },
      ],
    }
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response({ episodes: [
        {
          season_number: 2, episode_number: 5, name: 'The Original Episode',
          overview: '  TMDB replacement.  ', air_date: '2026-12-01',
        },
        {
          season_number: 2, episode_number: 6, name: 'Second',
          overview: 'Second overview.', air_date: '2026-12-08',
        },
        { season_number: 2, episode_number: 7, name: 'Blank', overview: '   ', air_date: 'soon' },
      ] })))

    const enriched = await enrichSeriesWithTmdb(withOverview, 'key', new AbortController().signal)

    expect(enriched.videos?.[0]).toMatchObject({ overview: 'Existing overview.', airDate: '2026-12-01' })
    expect(enriched.videos?.[1]).toMatchObject({ overview: 'Second overview.', airDate: '2026-12-08' })
    expect(enriched.videos?.[2]).toMatchObject({ title: 'Blank' })
    expect(enriched.videos?.[2]).not.toHaveProperty('overview')
    expect(enriched.videos?.[2]).not.toHaveProperty('airDate')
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
    expect(enriched.scores).toEqual({ tmdb: 8.3 })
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

  it('maps series details including cast and production from TV details', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({
        overview: '  A series overview. ',
        genres: [{ name: 'Comedy' }, { name: 'Comedy' }, { name: '' }],
        episode_run_time: [22],
        first_air_date: '2007-09-24',
        status: 'Returning Series',
        created_by: [
          { id: 321, name: 'Chuck Lorre', profile_path: '/chuck.jpg' },
          { id: 322, name: 'Chuck Lorre', profile_path: '/chuck-2.jpg' },
          { name: 'No Id Creator', profile_path: null },
          { name: '' },
        ],
        production_companies: [
          { id: 1001, name: 'Warner Bros. Television', logo_path: '/logo.png' },
          { id: 1002, name: 'No Id Studio', logo_path: null },
          { id: 0, name: 'Bad Id Studio' },
          { name: '' },
        ],
        production_countries: [{ name: 'United States of America' }],
        credits: {
          cast: [
            {
              id: 999,
              name: ' Jim Parsons ',
              character: ' Sheldon Cooper ',
              profile_path: '/actor.jpg',
            },
            { id: 0, name: 'No Photo', character: '', profile_path: null },
            { name: 'Bad Id', character: '', profile_path: null },
            { name: '', character: 'Ignored' },
          ],
        },
      }))
      .mockResolvedValueOnce(response({ episodes: [] }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)

    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/tv/123?append_to_response=credits')
    expect(enriched.details).toEqual({
      overview: 'A series overview.',
      genres: ['Comedy'],
      runtime: 22,
      releaseDate: '2007-09-24',
      directors: [],
      creators: [
        {
          tmdbId: 321,
          name: 'Chuck Lorre',
          profileUrl: 'https://image.tmdb.org/t/p/w185/chuck.jpg',
        },
        { tmdbId: null, name: 'No Id Creator', profileUrl: null },
      ],
      cast: [
        {
          tmdbId: 999,
          name: 'Jim Parsons',
          character: 'Sheldon Cooper',
          profileUrl: 'https://image.tmdb.org/t/p/w185/actor.jpg',
        },
        { tmdbId: null, name: 'No Photo', character: null, profileUrl: null },
        { tmdbId: null, name: 'Bad Id', character: null, profileUrl: null },
      ],
      productionCompanies: [
        {
          tmdbId: 1001,
          name: 'Warner Bros. Television',
          logoUrl: 'https://image.tmdb.org/t/p/w185/logo.png',
        },
        { tmdbId: 1002, name: 'No Id Studio', logoUrl: null },
        { tmdbId: null, name: 'Bad Id Studio', logoUrl: null },
      ],
      productionCountries: ['United States of America'],
      status: 'ongoing',
    })
  })

  it('maps series episode directors separately from created_by creators', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({
        first_air_date: '2007-09-24',
        seasons: [{ season_number: 1 }],
        created_by: [{ id: 321, name: 'Creator One', profile_path: null }],
        credits: {
          crew: [{ id: 400, name: 'Series Crew Director', job: 'Director' }],
          cast: [],
        },
      }))
      .mockResolvedValueOnce(response({
        episodes: [
          {
            season_number: 1,
            episode_number: 1,
            crew: [
              { id: 401, name: 'Episode Director A', job: 'Director', profile_path: '/a.jpg' },
              { id: 402, name: 'Writer', job: 'Writer' },
            ],
          },
          {
            season_number: 1,
            episode_number: 2,
            crew: [
              { id: 401, name: 'Episode Director A', job: 'Director', profile_path: '/a.jpg' },
              { id: 403, name: 'Episode Director B', job: 'Director', profile_path: null },
            ],
          },
        ],
      }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichSeriesWithTmdb(
      { ...meta, videos: null },
      'key',
      new AbortController().signal,
    )

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(enriched.details?.directors).toEqual([
      { tmdbId: 400, name: 'Series Crew Director', profileUrl: null },
      { tmdbId: 401, name: 'Episode Director A', profileUrl: 'https://image.tmdb.org/t/p/w185/a.jpg' },
      { tmdbId: 403, name: 'Episode Director B', profileUrl: null },
    ])
    expect(enriched.details?.creators).toEqual([
      { tmdbId: 321, name: 'Creator One', profileUrl: null },
    ])
  })

  it('merges episode directors with credits directors without duplicates', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({
        first_air_date: '2007-09-24',
        seasons: [{ season_number: 1 }],
        created_by: [],
        credits: {
          crew: [
            { id: 400, name: 'Vince Gilligan', job: 'Director', profile_path: '/v.jpg' },
            { id: 400, name: 'Vince Gilligan', job: 'Producer', profile_path: '/v.jpg' },
          ],
          cast: [],
        },
      }))
      .mockResolvedValueOnce(response({
        episodes: [
          {
            season_number: 1,
            episode_number: 1,
            crew: [
              { id: 400, name: 'Vince Gilligan', job: 'Director', profile_path: '/v.jpg' },
              { id: 401, name: 'Michelle MacLaren', job: 'Director', profile_path: '/m.jpg' },
            ],
          },
        ],
      }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichSeriesWithTmdb(
      { ...meta, videos: null },
      'key',
      new AbortController().signal,
    )

    expect(enriched.details?.directors).toEqual([
      { tmdbId: 400, name: 'Vince Gilligan', profileUrl: 'https://image.tmdb.org/t/p/w185/v.jpg' },
      { tmdbId: 401, name: 'Michelle MacLaren', profileUrl: 'https://image.tmdb.org/t/p/w185/m.jpg' },
    ])
    expect(enriched.details?.creators).toEqual([])
  })

  it('maps TMDB series statuses to dashboard statuses', async () => {
    const cases = [
      ['Returning Series', 'ongoing'],
      ['In Production', 'in_production'],
      ['Planned', 'planned'],
      ['Pilot', 'pilot'],
      ['Ended', 'ended'],
      ['Canceled', 'discontinued'],
      ['Unknown', undefined],
    ] as const

    for (const [tmdbStatus, expected] of cases) {
      stubGlobal('fetch', vi.fn()
        .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
        .mockResolvedValueOnce(response({ status: tmdbStatus, overview: 'Overview.' })))
      const enriched = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)
      expect(enriched.details?.status).toBe(expected)
    }
  })
})

describe('TMDB movie artwork enrichment', () => {
  it('fills missing poster and backdrop from an IMDb lookup', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456 }] }))
      .mockResolvedValueOnce(response({
        poster_path: '/movie-poster.jpg',
        backdrop_path: '/movie-backdrop.jpg',
        vote_average: 7.25,
      }))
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
    expect(enriched.scores).toEqual({ tmdb: 7.3 })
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

  it('maps movie details from the TMDB movie details endpoint', async () => {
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
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456 }] }))
      .mockResolvedValueOnce(response({
        overview: 'Movie overview.',
        genres: [{ name: 'Drama' }],
        runtime: 128,
        release_date: '2026-03-04',
        release_dates: {
          results: [
            {
              iso_3166_1: 'US',
              release_dates: [
                { type: 4, release_date: '2026-12-24T00:00:00.000Z' },
                { type: 4, release_date: '2026-11-10T00:00:00.000Z' },
              ],
            },
          ],
        },
        poster_path: '/movie-poster.jpg',
        backdrop_path: '/movie-backdrop.jpg',
        vote_average: 7.25,
        production_companies: [{ id: 2001, name: 'Example Studio', logo_path: null }],
        production_countries: [{ name: 'France' }],
        credits: {
          crew: [
            { id: 601, name: 'Jane Director', job: 'Director', profile_path: '/jane.jpg' },
            { id: 602, name: 'Jane Director', job: 'Director', profile_path: '/jane-2.jpg' },
            { name: 'No Photo Director', job: 'Director' },
            { id: 603, name: 'Jane Creator', job: 'Creator', profile_path: '/creator.jpg' },
            { name: 'Other Person', job: 'Editor' },
          ],
          cast: [{ id: 501, name: 'Lead Actor', character: 'Hero', profile_path: '/lead.jpg' }],
        },
      }))
    stubGlobal('fetch', fetchMock)

    const enriched = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)

    const detailsUrl = new URL(String(fetchMock.mock.calls[1]?.[0]))
    expect(detailsUrl.pathname).toBe('/3/movie/456')
    expect(detailsUrl.searchParams.get('append_to_response')).toBe('credits,release_dates')
    expect(enriched.poster).toBe('https://image.tmdb.org/t/p/w500/movie-poster.jpg')
    expect(enriched.background).toBe('https://image.tmdb.org/t/p/w1280/movie-backdrop.jpg')
    expect(enriched.rating).toBe(7.3)
    expect(enriched.details).toEqual({
      overview: 'Movie overview.',
      genres: ['Drama'],
      runtime: 128,
      releaseDate: '2026-03-04',
      digitalReleaseDate: '2026-11-10',
      directors: [
        {
          tmdbId: 601,
          name: 'Jane Director',
          profileUrl: 'https://image.tmdb.org/t/p/w185/jane.jpg',
        },
        { tmdbId: null, name: 'No Photo Director', profileUrl: null },
      ],
      creators: [
        {
          tmdbId: 603,
          name: 'Jane Creator',
          profileUrl: 'https://image.tmdb.org/t/p/w185/creator.jpg',
        },
      ],
      cast: [{ tmdbId: 501, name: 'Lead Actor', character: 'Hero', profileUrl: 'https://image.tmdb.org/t/p/w185/lead.jpg' }],
      productionCompanies: [{ tmdbId: 2001, name: 'Example Studio', logoUrl: null }],
      productionCountries: ['France'],
    })
  })

  it('prefers the earliest US digital release date', async () => {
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
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456 }] }))
      .mockResolvedValueOnce(response({
        overview: 'Movie overview.',
        release_dates: {
          results: [
            { iso_3166_1: 'BR', release_dates: [{ type: 4, release_date: '2026-11-01T00:00:00.000Z' }] },
            {
              iso_3166_1: 'US',
              release_dates: [
                { type: 3, release_date: '2026-10-01T00:00:00.000Z' },
                { type: 4, release_date: '2026-12-24T00:00:00.000Z' },
                { type: 4, release_date: '2026-11-10T00:00:00.000Z' },
              ],
            },
          ],
        },
      })))

    const enriched = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)

    expect(enriched.details?.digitalReleaseDate).toBe('2026-11-10')
  })

  it('falls back to the earliest global digital release when the US has none', async () => {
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
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456 }] }))
      .mockResolvedValueOnce(response({
        overview: 'Movie overview.',
        release_dates: {
          results: [
            { iso_3166_1: 'US', release_dates: [{ type: 3, release_date: '2026-10-01T00:00:00.000Z' }] },
            { iso_3166_1: 'AR', release_dates: [{ type: 4, release_date: '2026-11-13T00:00:00.000Z' }] },
            { iso_3166_1: 'DE', release_dates: [{ type: 4, release_date: '2026-09-28T00:00:00.000Z' }] },
          ],
        },
      })))

    const enriched = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)

    expect(enriched.details?.digitalReleaseDate).toBe('2026-09-28')
  })

  it('omits digital release date when release dates are missing or invalid', async () => {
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
    const releaseDatePayloads = [
      undefined,
      { results: [null, { iso_3166_1: 'US', release_dates: [null, { type: 4, release_date: '2026-02-30T00:00:00.000Z' }] }] },
    ]
    for (const releaseDates of releaseDatePayloads) {
      stubGlobal('fetch', vi.fn()
        .mockResolvedValueOnce(response({ movie_results: [{ id: 456 }] }))
        .mockResolvedValueOnce(response({
          overview: 'Movie overview.',
          ...(releaseDates ? { release_dates: releaseDates } : {}),
        })))

      const enriched = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)

      expect(enriched.details?.digitalReleaseDate).toBeUndefined()
    }
  })

  it('marks permanent movie detail failures but retries transient ones', async () => {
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
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456, poster_path: '/p.jpg', vote_average: 7.25 }] }))
      .mockResolvedValueOnce(response({}, 500)))
    const retry = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)
    expect(retry.poster).toBe('https://image.tmdb.org/t/p/w500/p.jpg')
    expect(retry.tmdbCheckedAt).toBeUndefined()
    expect(retry.details).toBeUndefined()

    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456, poster_path: '/p.jpg', vote_average: 7.25 }] }))
      .mockResolvedValueOnce(response({}, 404)))
    const checked = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)
    expect(checked.poster).toBe('https://image.tmdb.org/t/p/w500/p.jpg')
    expect(checked.tmdbCheckedAt).toBeString()
    expect(checked.details).toBeUndefined()
  })

  it('omits empty TMDB detail payloads so the UI can fall back', async () => {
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
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 456, poster_path: '/p.jpg', vote_average: 7.25 }] }))
      .mockResolvedValueOnce(response({})))
    const movieResult = await enrichMovieWithTmdb(movie, 'key', new AbortController().signal)
    expect(movieResult.details).toBeUndefined()
    expect(movieResult.tmdbCheckedAt).toBeString()

    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
      .mockResolvedValueOnce(response({ overview: '   ', genres: {}, credits: [] }))
      .mockResolvedValueOnce(response({ episodes: [] })))
    const seriesResult = await enrichSeriesWithTmdb(meta, 'key', new AbortController().signal)
    expect(seriesResult.details).toBeUndefined()
    expect(seriesResult.tmdbCheckedAt).toBeString()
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

describe('TMDB person lookup', () => {
  it('maps the profile and sorted, deduped acting and crew credits', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({
      id: 42,
      name: '  Ada Actor  ',
      profile_path: '/ada.jpg',
      biography: '  Born to act.  ',
      birthday: '1980-05-06',
      place_of_birth: 'Bandung, Indonesia',
      combined_credits: {
        cast: [
          {
            id: 100, media_type: 'movie', title: 'Old Movie', character: 'Lead',
            poster_path: '/old.jpg', release_date: '2010-01-01', vote_average: 7.84, popularity: 10,
          },
          {
            id: 101, media_type: 'tv', name: 'New Show', character: 'Detective',
            poster_path: '/new.jpg', first_air_date: '2022-02-02', vote_average: 8.25, popularity: 20,
          },
          {
            id: 102, media_type: 'movie', title: 'Undated Popular', character: 'Extra',
            poster_path: null, release_date: null, vote_average: 0, popularity: 50,
          },
          {
            id: 101, media_type: 'tv', name: 'New Show Duplicate', character: 'Other',
            poster_path: '/duplicate.jpg', first_air_date: '2022-02-02', popularity: 1,
          },
          { id: 103, media_type: 'person', name: 'Not a title' },
          { id: 104, media_type: 'movie', title: '' },
          { id: 0, media_type: 'movie', title: 'Bad Id' },
          { id: 105, media_type: 'movie', title: 'Tie A', character: 'Role A', release_date: '2022-02-02', popularity: 5 },
          { id: 106, media_type: 'movie', title: 'Tie B', character: 'Role B', release_date: '2022-02-02', popularity: 5 },
          {
            id: 400, media_type: 'tv', name: 'Talk Show', character: 'Self - Guest',
            first_air_date: '2023-01-01', popularity: 99,
          },
          {
            id: 401, media_type: 'movie', title: 'Hosted Gala', character: 'Himself - Host',
            release_date: '2023-02-02', popularity: 98,
          },
          { id: 107, media_type: 'movie', title: 'Uncredited', character: null },
        ],
        crew: [
          {
            id: 200, media_type: 'movie', title: 'Directed', job: 'Director',
            release_date: '2015-06-01', popularity: 2,
          },
          {
            id: 300, media_type: 'movie', title: 'Grateful', job: 'Thanks',
            release_date: '2024-01-01', popularity: 99,
          },
          {
            id: 301, media_type: 'movie', title: 'Written', job: 'Writer',
            release_date: '2019-01-01', popularity: 1,
          },
          {
            id: 500, media_type: 'tv', name: 'Created Show', job: 'Creator',
            first_air_date: '2018-01-01', popularity: 1,
          },
          {
            id: 101, media_type: 'tv', name: 'New Show', job: 'Creator',
            first_air_date: '2022-02-02', popularity: 99,
          },
        ],
      },
    }))
    stubGlobal('fetch', fetchMock)

    const person = await fetchPersonWithTmdb(42, 'secret', new AbortController().signal)
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(url.pathname).toBe('/3/person/42')
    expect(url.searchParams.get('append_to_response')).toBe('combined_credits')
    expect(person).toEqual({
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
          character: 'Creator',
          posterUrl: null,
          rating: null,
        },
        {
          tmdbId: 101,
          mediaType: 'series',
          title: 'New Show',
          year: '2022',
          character: 'Detective',
          posterUrl: 'https://image.tmdb.org/t/p/w500/new.jpg',
          rating: 8.3,
        },
        {
          tmdbId: 105,
          mediaType: 'movie',
          title: 'Tie A',
          year: '2022',
          character: 'Role A',
          posterUrl: null,
          rating: null,
        },
        {
          tmdbId: 106,
          mediaType: 'movie',
          title: 'Tie B',
          year: '2022',
          character: 'Role B',
          posterUrl: null,
          rating: null,
        },
        {
          tmdbId: 500,
          mediaType: 'series',
          title: 'Created Show',
          year: '2018',
          character: 'Creator',
          posterUrl: null,
          rating: null,
        },
        {
          tmdbId: 200,
          mediaType: 'movie',
          title: 'Directed',
          year: '2015',
          character: 'Director',
          posterUrl: null,
          rating: null,
        },
        {
          tmdbId: 100,
          mediaType: 'movie',
          title: 'Old Movie',
          year: '2010',
          character: 'Lead',
          posterUrl: 'https://image.tmdb.org/t/p/w500/old.jpg',
          rating: 7.8,
        },
        {
          tmdbId: 102,
          mediaType: 'movie',
          title: 'Undated Popular',
          year: null,
          character: 'Extra',
          posterUrl: null,
          rating: null,
        },
      ],
    })
  })

  it('keeps both creator and director credits for the same series', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      id: 42,
      name: 'Ada Creator',
      combined_credits: {
        cast: [],
        crew: [
          {
            id: 101, media_type: 'tv', name: 'Shared Show', job: 'Director',
            first_air_date: '2020-01-01', popularity: 1,
          },
          {
            id: 101, media_type: 'tv', name: 'Shared Show', job: 'Writer',
            first_air_date: '2020-01-01', popularity: 1,
          },
          {
            id: 101, media_type: 'tv', name: 'Shared Show', job: 'Creator',
            first_air_date: '2020-01-01', popularity: 1,
          },
          {
            id: 101, media_type: 'tv', name: 'Shared Show', job: 'Director',
            first_air_date: '2020-01-01', popularity: 1,
          },
        ],
      },
    })))

    const person = await fetchPersonWithTmdb(42, 'key', new AbortController().signal)

    expect(person?.credits.map((credit) => ({
      title: credit.title,
      character: credit.character,
    }))).toEqual([
      { title: 'Shared Show', character: 'Director' },
      { title: 'Shared Show', character: 'Creator' },
    ])
  })

  it('keeps only named, non-self roles', () => {
    expect(isActingRole('Detective')).toBe(true)
    expect(isActingRole('Self - Guest')).toBe(false)
    expect(isActingRole('Himself - Host')).toBe(false)
    expect(isActingRole('herself')).toBe(false)
    expect(isActingRole('Themselves - Panelist')).toBe(false)
    expect(isActingRole(null)).toBe(false)
    expect(isActingRole('   ')).toBe(false)
  })

  it('returns null for invalid ids, missing names, and upstream failures', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)

    expect(await fetchPersonWithTmdb(0, 'key', new AbortController().signal)).toBeNull()
    expect(await fetchPersonWithTmdb(42, '   ', new AbortController().signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'not found' }, 404)))
    expect(await fetchPersonWithTmdb(42, 'key', new AbortController().signal)).toBeNull()

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ id: 42, name: '   ' })))
    expect(await fetchPersonWithTmdb(42, 'key', new AbortController().signal)).toBeNull()
  })

  it('logs failures without leaking the TMDB API key', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    const warnings: unknown[] = []
    const logger = {
      info: vi.fn(),
      warn: (_message: string, fields?: Record<string, unknown>) => warnings.push(fields),
      error: vi.fn(),
    }

    const person = await fetchPersonWithTmdb(42, 'TMDB-KEY-SENTINEL', new AbortController().signal, logger)

    expect(person).toBeNull()
    expect(warnings).toEqual([{
      metaId: 'person:42',
      status: 401,
      path: '/3/person/42',
    }])
    expect(JSON.stringify(warnings)).not.toContain('TMDB-KEY-SENTINEL')
    expect(JSON.stringify(warnings)).not.toContain('api_key')
  })
})

describe('TMDB company lookup', () => {
  it('maps the studio profile and sorted movie/series productions', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({
        id: 174,
        name: ' Warner Bros. Pictures ',
        logo_path: '/studio.png',
        description: ' Studio overview. ',
        headquarters: 'Burbank, California',
        origin_country: 'US',
        homepage: 'https://www.warnerbros.com',
      }))
      .mockResolvedValueOnce(response({ results: [
        {
          id: 200, title: 'Old Movie', release_date: '2010-07-15',
          poster_path: '/old.jpg', vote_average: 8.54, popularity: 10,
        },
        {
          id: 201, title: 'New Movie', release_date: '2024-03-01',
          poster_path: null, vote_average: 7.84, popularity: 5,
        },
        { id: 201, title: 'Duplicate Movie', release_date: '2024-03-01' },
        { id: 0, title: 'Bad Id' },
        { id: 202, title: '' },
      ] }))
      .mockResolvedValueOnce(response({ results: [
        {
          id: 300, name: 'Series Show', first_air_date: '2022-02-02',
          poster_path: '/series.jpg', vote_average: 8.25, popularity: 20,
        },
        {
          id: 301, name: 'Undated Show', first_air_date: null,
          poster_path: null, vote_average: 0, popularity: 50,
        },
        { id: 302, name: '', first_air_date: '2020-01-01' },
      ] }))
    stubGlobal('fetch', fetchMock)

    const company = await fetchCompanyWithTmdb(174, 'secret', new AbortController().signal)
    const detailsUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
    const movieUrl = new URL(String(fetchMock.mock.calls[1]?.[0]))
    const tvUrl = new URL(String(fetchMock.mock.calls[2]?.[0]))

    expect(detailsUrl.pathname).toBe('/3/company/174')
    expect(movieUrl.pathname).toBe('/3/discover/movie')
    expect(movieUrl.searchParams.get('with_companies')).toBe('174')
    expect(movieUrl.searchParams.get('sort_by')).toBe('primary_release_date.desc')
    expect(movieUrl.searchParams.get('include_adult')).toBe('false')
    expect(tvUrl.pathname).toBe('/3/discover/tv')
    expect(tvUrl.searchParams.get('with_companies')).toBe('174')
    expect(tvUrl.searchParams.get('sort_by')).toBe('first_air_date.desc')
    expect(tvUrl.searchParams.get('include_adult')).toBe('false')
    expect(company).toEqual({
      id: 174,
      name: 'Warner Bros. Pictures',
      logoUrl: 'https://image.tmdb.org/t/p/w500/studio.png',
      description: 'Studio overview.',
      headquarters: 'Burbank, California',
      originCountry: 'US',
      homepage: 'https://www.warnerbros.com',
      credits: [
        {
          tmdbId: 201,
          mediaType: 'movie',
          title: 'New Movie',
          year: '2024',
          posterUrl: null,
          rating: 7.8,
        },
        {
          tmdbId: 300,
          mediaType: 'series',
          title: 'Series Show',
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
        {
          tmdbId: 301,
          mediaType: 'series',
          title: 'Undated Show',
          year: null,
          posterUrl: null,
          rating: null,
        },
      ],
    })
  })

  it('returns null for invalid ids, missing names, and upstream failures', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)

    expect(await fetchCompanyWithTmdb(0, 'key', new AbortController().signal)).toBeNull()
    expect(await fetchCompanyWithTmdb(174, '   ', new AbortController().signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'not found' }, 404)))
    expect(await fetchCompanyWithTmdb(174, 'key', new AbortController().signal)).toBeNull()

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ id: 174, name: '   ' })))
    expect(await fetchCompanyWithTmdb(174, 'key', new AbortController().signal)).toBeNull()
  })

  it('rejects unsafe homepages and tolerates failed discover requests', async () => {
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({
        id: 174,
        name: 'Studio',
        logo_path: null,
        description: '',
        headquarters: '',
        origin_country: '',
        homepage: 'javascript:alert(1)',
      }))
      .mockResolvedValueOnce(response({}, 500))
      .mockResolvedValueOnce(response({})))
    const company = await fetchCompanyWithTmdb(174, 'key', new AbortController().signal)

    expect(company).toEqual({
      id: 174,
      name: 'Studio',
      logoUrl: null,
      description: null,
      headquarters: null,
      originCountry: null,
      homepage: null,
      credits: [],
    })
  })

  it('logs failures without leaking the TMDB API key', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    const warnings: unknown[] = []
    const logger = {
      info: vi.fn(),
      warn: (_message: string, fields?: Record<string, unknown>) => warnings.push(fields),
      error: vi.fn(),
    }

    const company = await fetchCompanyWithTmdb(174, 'TMDB-KEY-SENTINEL', new AbortController().signal, logger)

    expect(company).toBeNull()
    expect(warnings).toContainEqual({
      metaId: 'company:174',
      status: 401,
      path: '/3/company/174',
    })
    expect(JSON.stringify(warnings)).not.toContain('TMDB-KEY-SENTINEL')
    expect(JSON.stringify(warnings)).not.toContain('api_key')
  })
})

describe('TMDB title external id lookup', () => {
  it('resolves movie and series IMDb ids through external_ids', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ id: 42, imdb_id: ' tt1234567 ' }))
      .mockResolvedValueOnce(response({ id: 7, imdb_id: 'tt7654321' }))
    stubGlobal('fetch', fetchMock)

    expect(await fetchTitleImdbIdWithTmdb('movie', 42, 'key', new AbortController().signal)).toBe('tt1234567')
    expect(await fetchTitleImdbIdWithTmdb('series', 7, 'key', new AbortController().signal)).toBe('tt7654321')

    const movieUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
    const seriesUrl = new URL(String(fetchMock.mock.calls[1]?.[0]))
    expect(movieUrl.pathname).toBe('/3/movie/42/external_ids')
    expect(seriesUrl.pathname).toBe('/3/tv/7/external_ids')
  })

  it('returns null for invalid inputs, malformed imdb ids, and upstream failures', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)
    expect(await fetchTitleImdbIdWithTmdb('movie', 0, 'key', new AbortController().signal)).toBeNull()
    expect(await fetchTitleImdbIdWithTmdb('series', 42, '   ', new AbortController().signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    for (const body of [{ imdb_id: 'nm123' }, { imdb_id: '' }, {}, null]) {
      stubGlobal('fetch', vi.fn().mockResolvedValue(response(body)))
      expect(await fetchTitleImdbIdWithTmdb('movie', 42, 'key', new AbortController().signal)).toBeNull()
    }

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'not found' }, 404)))
    expect(await fetchTitleImdbIdWithTmdb('movie', 42, 'key', new AbortController().signal)).toBeNull()
  })

  it('logs external-id failures without leaking the TMDB API key', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    const warnings: unknown[] = []
    const logger = {
      info: vi.fn(),
      warn: (_message: string, fields?: Record<string, unknown>) => warnings.push(fields),
      error: vi.fn(),
    }

    const result = await fetchTitleImdbIdWithTmdb('movie', 42, 'TMDB-KEY-SENTINEL', new AbortController().signal, logger)

    expect(result).toBeNull()
    expect(warnings).toEqual([{
      metaId: 'title:movie:42',
      status: 401,
      path: '/3/movie/42/external_ids',
    }])
    expect(JSON.stringify(warnings)).not.toContain('TMDB-KEY-SENTINEL')
  })
})

describe('TMDB multi search', () => {
  it('requests multi search and maps movies, series, and people', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({
      page: 2,
      total_pages: 5,
      total_results: 87,
      results: [
        {
          media_type: 'movie', id: 100, title: 'Movie One', release_date: '2021-05-01',
          poster_path: '/movie.jpg', vote_average: 7.84,
        },
        {
          media_type: 'tv', id: 101, name: 'Series Two', first_air_date: '2022-01-09',
          poster_path: null, vote_average: 8.25,
        },
        {
          media_type: 'person', id: 42, name: ' Ada Actor ',
          profile_path: '/ada.jpg', known_for_department: 'Acting',
        },
        {
          media_type: 'person', id: 43, name: 'Unknown Dept',
          profile_path: null, known_for_department: '   ',
        },
        { media_type: 'collection', id: 500, name: 'Collection' },
        { media_type: 'movie', id: 0, title: 'Bad id' },
        { media_type: 'tv', id: 102, name: '' },
        { media_type: 'person', id: 44, name: '' },
        { media_type: 'movie', id: 103, title: 'No extras' },
      ],
    }))
    stubGlobal('fetch', fetchMock)

    const result = await fetchSearchWithTmdb('  Dune  ', 2, 'secret', new AbortController().signal)
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(url.pathname).toBe('/3/search/multi')
    expect(url.searchParams.get('query')).toBe('Dune')
    expect(url.searchParams.get('page')).toBe('2')
    expect(url.searchParams.get('include_adult')).toBe('false')
    expect(url.searchParams.get('language')).toBe('en-US')
    expect(url.searchParams.get('api_key')).toBe('secret')
    expect(result).toEqual({
      page: 2,
      totalPages: 5,
      totalResults: 87,
      results: [
        {
          kind: 'title', type: 'movie', tmdbId: 100, title: 'Movie One',
          year: '2021', posterUrl: 'https://image.tmdb.org/t/p/w500/movie.jpg', rating: 7.8,
        },
        {
          kind: 'title', type: 'series', tmdbId: 101, title: 'Series Two',
          year: '2022', posterUrl: null, rating: 8.3,
        },
        {
          kind: 'person', tmdbId: 42, name: 'Ada Actor',
          profileUrl: 'https://image.tmdb.org/t/p/w500/ada.jpg', department: 'Acting',
        },
        {
          kind: 'person', tmdbId: 43, name: 'Unknown Dept',
          profileUrl: null, department: null,
        },
        {
          kind: 'title', type: 'movie', tmdbId: 103, title: 'No extras',
          year: null, posterUrl: null, rating: null,
        },
      ],
    })
  })

  it('returns page metadata for empty results', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      page: 1,
      total_pages: 0,
      total_results: 0,
      results: [],
    })))

    expect(await fetchSearchWithTmdb('nothing', 1, 'key', new AbortController().signal)).toEqual({
      page: 1,
      totalPages: 0,
      totalResults: 0,
      results: [],
    })
  })

  it('returns null for invalid inputs without calling TMDB', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)
    const aborted = new AbortController()
    aborted.abort()

    expect(await fetchSearchWithTmdb('   ', 1, 'key', new AbortController().signal)).toBeNull()
    expect(await fetchSearchWithTmdb('dune', 0, 'key', new AbortController().signal)).toBeNull()
    expect(await fetchSearchWithTmdb('dune', 1.5, 'key', new AbortController().signal)).toBeNull()
    expect(await fetchSearchWithTmdb('dune', 1, '   ', new AbortController().signal)).toBeNull()
    expect(await fetchSearchWithTmdb('dune', 1, 'key', aborted.signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns null for malformed responses and upstream failures', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ results: 'invalid' })))
    expect(await fetchSearchWithTmdb('dune', 1, 'key', new AbortController().signal)).toBeNull()

    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    expect(await fetchSearchWithTmdb('dune', 1, 'key', new AbortController().signal)).toBeNull()
  })

  it('logs failures without leaking the TMDB API key', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue(response({ status_message: 'bad key' }, 401)))
    const warnings: unknown[] = []
    const logger = {
      info: vi.fn(),
      warn: (_message: string, fields?: Record<string, unknown>) => warnings.push(fields),
      error: vi.fn(),
    }

    const result = await fetchSearchWithTmdb(
      'Dune', 1, 'TMDB-KEY-SENTINEL', new AbortController().signal, logger,
    )

    expect(result).toBeNull()
    expect(warnings).toEqual([{ metaId: 'search:Dune', status: 401, path: '/3/search/multi' }])
    expect(JSON.stringify(warnings)).not.toContain('TMDB-KEY-SENTINEL')
    expect(JSON.stringify(warnings)).not.toContain('api_key')
  })
})

describe('TMDB similar titles', () => {
  it('finds the TMDB id by IMDb id and maps recommendations in order', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 693134 }], tv_results: [] }))
      .mockResolvedValueOnce(response({
        results: [
          { id: 1, title: 'Similar One', release_date: '2020-01-01', poster_path: '/one.jpg', vote_average: 7.84 },
          { id: 2, title: 'Similar Two', release_date: '2021-02-02', poster_path: null, vote_average: 8.25 },
          { id: 0, title: 'Bad' },
          { id: 1, title: 'Duplicate', release_date: '2020-01-01' },
        ],
      }))
    stubGlobal('fetch', fetchMock)

    const results = await fetchTitleRecommendationsWithTmdb('movie', 'tt1234567', 'secret', new AbortController().signal)
    const findUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
    const recUrl = new URL(String(fetchMock.mock.calls[1]?.[0]))

    expect(findUrl.pathname).toBe('/3/find/tt1234567')
    expect(findUrl.searchParams.get('external_source')).toBe('imdb_id')
    expect(recUrl.pathname).toBe('/3/movie/693134/recommendations')
    expect(results).toEqual([
      { tmdbId: 1, mediaType: 'movie', title: 'Similar One', year: '2020', posterUrl: 'https://image.tmdb.org/t/p/w500/one.jpg', rating: 7.8 },
      { tmdbId: 2, mediaType: 'movie', title: 'Similar Two', year: '2021', posterUrl: null, rating: 8.3 },
    ])
  })

  it('returns an empty list when the IMDb id has no TMDB match', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ movie_results: [], tv_results: [] }))
    stubGlobal('fetch', fetchMock)

    expect(await fetchTitleRecommendationsWithTmdb('movie', 'tt1234567', 'key', new AbortController().signal)).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns null for invalid input or upstream failures', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)

    expect(await fetchTitleRecommendationsWithTmdb('movie', '   ', 'key', new AbortController().signal)).toBeNull()
    expect(await fetchTitleRecommendationsWithTmdb('movie', 'tt1234567', '   ', new AbortController().signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ status_message: 'bad key' }, 401)))
    expect(await fetchTitleRecommendationsWithTmdb('series', 'tt1234567', 'key', new AbortController().signal)).toBeNull()

    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ tv_results: [{ id: 42 }] }))
      .mockResolvedValueOnce(response({ results: 'invalid' })))
    expect(await fetchTitleRecommendationsWithTmdb('series', 'tt1234567', 'key', new AbortController().signal)).toBeNull()
  })
})

describe('TMDB title trailers', () => {
  it('maps YouTube trailers and teasers', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ movie_results: [{ id: 42 }], tv_results: [] }))
      .mockResolvedValueOnce(response({
        results: [
          { id: 'a', key: 'AAA', name: 'Official Trailer', site: 'YouTube', type: 'Trailer' },
          { id: 'b', key: 'BBB', name: 'Teaser', site: 'YouTube', type: 'Teaser' },
          { id: 'c', key: 'CCC', name: 'Clip', site: 'YouTube', type: 'Clip' },
          { id: 'd', key: 'DDD', name: 'Vimeo Trailer', site: 'Vimeo', type: 'Trailer' },
          { id: 'e', key: 'AAA', name: 'Duplicate', site: 'YouTube', type: 'Trailer' },
        ],
      }))
    stubGlobal('fetch', fetchMock)

    const trailers = await fetchTitleTrailersWithTmdb('movie', 'tt1234567', 'secret', new AbortController().signal)
    const videosUrl = new URL(String(fetchMock.mock.calls[1]?.[0]))

    expect(videosUrl.pathname).toBe('/3/movie/42/videos')
    expect(trailers).toEqual([
      { key: 'AAA', name: 'Official Trailer', type: 'Trailer' },
      { key: 'BBB', name: 'Teaser', type: 'Teaser' },
    ])
  })

  it('returns an empty list when the IMDb id has no TMDB match', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ movie_results: [] })))

    expect(await fetchTitleTrailersWithTmdb('movie', 'tt1234567', 'key', new AbortController().signal)).toEqual([])
  })

  it('returns null for invalid input or upstream failures', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)

    expect(await fetchTitleTrailersWithTmdb('movie', '  ', 'key', new AbortController().signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ status_message: 'bad' }, 401)))
    expect(await fetchTitleTrailersWithTmdb('series', 'tt1234567', 'key', new AbortController().signal)).toBeNull()
  })
})

describe('TMDB id lookup', () => {
  it('finds a TMDB id from an IMDb id', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(response({ movie_results: [{ id: 42 }], tv_results: [{ id: 43 }] })))
    stubGlobal('fetch', fetchMock)

    expect(await fetchTmdbIdByImdbId('movie', 'tt1234567', 'secret', new AbortController().signal)).toBe(42)
    expect(await fetchTmdbIdByImdbId('series', 'tt1234567', 'secret', new AbortController().signal)).toBe(43)
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/3/find/tt1234567')
    expect(url.searchParams.get('external_source')).toBe('imdb_id')
  })

  it('returns null for invalid input', async () => {
    const fetchMock = vi.fn()
    stubGlobal('fetch', fetchMock)

    expect(await fetchTmdbIdByImdbId('movie', '  ', 'key', new AbortController().signal)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
