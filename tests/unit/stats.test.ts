import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import { createCustomCatalog } from '../../src/db/catalogs'
import { buildStats } from '../../src/db/stats'
import type { CachedMeta } from '../../src/metadata/types'
import type { ProgressRow } from '../../src/domain/progress'

const NOW = new Date('2026-12-19T12:00:00.000Z')
const FETCHED = '2026-12-01T00:00:00.000Z'
const WEEKDAY_ORDER = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
] as const

function weekdayActivity(...counts: number[]) {
  return WEEKDAY_ORDER.map((weekday, index) => ({ weekday, count: counts[index] ?? 0 }))
}

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => db.close())

function meta(
  metaId: string,
  type: 'movie' | 'series',
  name: string,
  values: {
    releaseInfo?: string | null
    rating?: number | null
    poster?: string | null
    details?: Partial<CachedMeta['details']>
  } = {},
): CachedMeta {
  return {
    metaId,
    type,
    name,
    poster: values.poster ?? null,
    background: null,
    releaseInfo: values.releaseInfo ?? null,
    videos: null,
    fetchedAt: FETCHED,
    ...(values.rating !== undefined ? { rating: values.rating } : {}),
    ...(values.details !== undefined
      ? {
          details: {
            overview: null,
            genres: [],
            runtime: null,
            releaseDate: null,
            directors: [],
            cast: [],
            productionCompanies: [],
            productionCountries: [],
            ...values.details,
          },
        }
      : {}),
  }
}

function watched(
  tokenId: number,
  videoId: string,
  metaId: string,
  type: 'movie' | 'series',
  updatedAt: string,
  values: Partial<ProgressRow> = {},
): ProgressRow {
  return {
    tokenId,
    videoId,
    metaId,
    type,
    season: type === 'series' ? 1 : null,
    episode: type === 'series' ? 1 : null,
    episodeTitle: null,
    positionMs: 0,
    durationMs: 0,
    state: 'watched',
    updatedAt,
    ...values,
  }
}

async function seed() {
  await upsertItem(db, meta('tt-m1', 'movie', 'Movie One', {
    releaseInfo: '1999',
    rating: 8.0,
    poster: 'https://img/m1.jpg',
    details: {
      genres: ['Drama', 'Sci-Fi'],
      runtime: 120,
      releaseDate: '1999-03-31',
      directors: [{ tmdbId: 1, name: 'Director A', profileUrl: null }],
      cast: [
        { tmdbId: 2, name: 'Actor A', character: null, profileUrl: null },
        { tmdbId: 3, name: 'Actor B', character: null, profileUrl: null },
      ],
    },
  }))
  await upsertItem(db, meta('tt-m2', 'movie', 'Movie Two', {
    releaseInfo: '2005',
    rating: 6.0,
    details: {
      genres: ['Drama'],
      runtime: 90,
      directors: [{ tmdbId: 4, name: 'Director B', profileUrl: null }],
      cast: [{ tmdbId: 2, name: 'Actor A', character: null, profileUrl: null }],
    },
  }))
  await upsertItem(db, meta('tt-s1', 'series', 'Show One', {
    releaseInfo: '2020–',
    rating: 9.0,
    details: {
      genres: ['Drama'],
      runtime: 30,
      releaseDate: '2020-05-01',
      directors: [],
      creators: [{ tmdbId: 1, name: 'Director A', profileUrl: null }],
      cast: [{ tmdbId: 5, name: 'Actor C', character: null, profileUrl: null }],
    },
  }))

  await upsertProgress(db, watched(1, 'tt-m1', 'tt-m1', 'movie', '2026-12-17T10:00:00.000Z'))
  await upsertProgress(db, watched(1, 'tt-m2', 'tt-m2', 'movie', '2026-12-18T10:00:00.000Z', {
    durationMs: 5_400_000,
  }))
  await upsertProgress(db, watched(1, 'tt-s1:1:1', 'tt-s1', 'series', '2026-11-30T10:00:00.000Z'))
  await upsertProgress(db, watched(1, 'tt-s1:1:2', 'tt-s1', 'series', '2026-12-19T09:00:00.000Z', {
    episode: 2,
  }))
  // Older watched movie without cached metadata.
  await upsertProgress(db, watched(1, 'tt-old', 'tt-old', 'movie', '2025-12-31T23:59:59.000Z'))
  // Current in-progress snapshot.
  await upsertProgress(db, {
    tokenId: 1,
    videoId: 'tt-m4',
    metaId: 'tt-m4',
    type: 'movie',
    season: null,
    episode: null,
    episodeTitle: null,
    positionMs: 120_000,
    durationMs: 0,
    state: 'in_progress',
    updatedAt: '2026-12-19T11:00:00.000Z',
  })
  // Another token's data must not leak into token 1's stats.
  await upsertProgress(db, watched(2, 'tt-other', 'tt-other', 'movie', '2026-12-19T10:00:00.000Z'))

  await db.query(
    `INSERT INTO watchlist_items (token_id, meta_id, type, added_at)
     VALUES (1, 'tt-wl', 'movie', '2026-12-01T00:00:00.000Z')`,
  ).run()
  await createCustomCatalog(db, 1, 'Picks', 'movie', '2026-12-01T00:00:00.000Z')
  await createCustomCatalog(db, 1, 'Shows', 'series', '2026-12-01T00:00:00.000Z')
  await createCustomCatalog(db, 2, 'Other', 'movie', '2026-12-01T00:00:00.000Z')
}

describe('buildStats', () => {
  it('aggregates all-time watch activity for one token', async () => {
    await seed()

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.period).toBe('all')
    expect(stats.totals).toEqual({
      titles: 4,
      movies: 3,
      series: 1,
      episodes: 2,
      inProgress: 1,
    })
    expect(stats.watchTime).toEqual({
      minutes: 270,
      knownTitles: 3,
      estimatedTitles: 3,
    })
    expect(stats.topGenres).toEqual([
      { name: 'Drama', count: 3, share: 75 },
      { name: 'Sci-Fi', count: 1, share: 25 },
    ])
    expect(stats.decades).toEqual([
      { decade: '1990s', count: 1 },
      { decade: '2000s', count: 1 },
      { decade: '2020s', count: 1 },
    ])
    expect(stats.releaseYears).toEqual({ oldest: 1999, newest: 2020, average: 2008 })
    expect(stats.ratings).toEqual({
      average: 7.7,
      ratedCount: 3,
      top: [
        {
          metaId: 'tt-s1',
          type: 'series',
          name: 'Show One',
          poster: null,
          year: 2020,
          rating: 9.0,
        },
        {
          metaId: 'tt-m1',
          type: 'movie',
          name: 'Movie One',
          poster: 'https://img/m1.jpg',
          year: 1999,
          rating: 8.0,
        },
        {
          metaId: 'tt-m2',
          type: 'movie',
          name: 'Movie Two',
          poster: null,
          year: 2005,
          rating: 6.0,
        },
      ],
    })
    expect(stats.activity).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      busiestMonth: { month: '2026-12', count: 3 },
      busiestWeekday: { weekday: 'Monday', count: 1 },
      busiestYear: { year: '2026', count: 4 },
      busiestDate: { date: '2025-12-31', count: 1 },
      mostWatchedMonth: { month: 'December', count: 4 },
      busiestHour: { hour: 10, count: 3 },
      thisMonth: 3,
    })
    expect(stats.completion).toEqual({
      completed: 4,
      inProgress: 1,
      rate: 80,
      watchlist: 1,
      catalogs: 2,
    })
    expect(stats.topActors).toEqual([
      { tmdbId: 2, name: 'Actor A', count: 2 },
      { tmdbId: 3, name: 'Actor B', count: 1 },
      { tmdbId: 5, name: 'Actor C', count: 1 },
    ])
    expect(stats.topDirectors).toEqual([
      { tmdbId: 1, name: 'Director A', count: 1 },
      { tmdbId: 4, name: 'Director B', count: 1 },
    ])
    expect(stats.topCreators).toEqual([
      { tmdbId: 1, name: 'Director A', count: 1 },
    ])
    expect(stats.weekdayActivity).toEqual(weekdayActivity(1, 0, 1, 1, 1, 1, 0))
  })

  it('counts directors and creators by job regardless of movie or series type', async () => {
    await upsertItem(db, meta('tt-m1', 'movie', 'Movie One', {
      details: {
        directors: [{ tmdbId: 1, name: 'Director Only', profileUrl: null }],
        creators: [{ tmdbId: 3, name: 'Movie Creator', profileUrl: null }],
      },
    }))
    await upsertItem(db, meta('tt-s1', 'series', 'Show One', {
      details: {
        directors: [{ tmdbId: 4, name: 'Series Director', profileUrl: null }],
        creators: [{ tmdbId: 2, name: 'Creator Only', profileUrl: null }],
      },
    }))
    await upsertItem(db, meta('tt-s2', 'series', 'Show Two', {
      details: {
        directors: [{ tmdbId: 4, name: 'Series Director', profileUrl: null }],
        creators: [{ tmdbId: 2, name: 'Creator Only', profileUrl: null }],
      },
    }))
    await upsertProgress(db, watched(1, 'tt-m1', 'tt-m1', 'movie', '2026-12-17T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-s1:1:1', 'tt-s1', 'series', '2026-12-18T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-s2:1:1', 'tt-s2', 'series', '2026-12-19T10:00:00.000Z'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.topDirectors).toEqual([
      { tmdbId: 4, name: 'Series Director', count: 2 },
      { tmdbId: 1, name: 'Director Only', count: 1 },
    ])
    expect(stats.topCreators).toEqual([
      { tmdbId: 2, name: 'Creator Only', count: 2 },
      { tmdbId: 3, name: 'Movie Creator', count: 1 },
    ])
  })

  it('falls back to legacy series directors as creators when creators are missing', async () => {
    await upsertItem(db, meta('tt-s1', 'series', 'Legacy Show', {
      details: {
        directors: [{ tmdbId: 2, name: 'Legacy Creator', profileUrl: null }],
      },
    }))
    await upsertItem(db, meta('tt-m1', 'movie', 'Legacy Movie', {
      details: {
        directors: [{ tmdbId: 1, name: 'Legacy Director', profileUrl: null }],
      },
    }))
    await upsertProgress(db, watched(1, 'tt-s1:1:1', 'tt-s1', 'series', '2026-12-18T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-m1', 'tt-m1', 'movie', '2026-12-17T10:00:00.000Z'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.topDirectors).toEqual([
      { tmdbId: 1, name: 'Legacy Director', count: 1 },
    ])
    expect(stats.topCreators).toEqual([
      { tmdbId: 2, name: 'Legacy Creator', count: 1 },
    ])
  })

  it('filters watched rows to the current year while keeping snapshot counts', async () => {
    await seed()

    const stats = await buildStats(db, 1, 'year', NOW)

    expect(stats.period).toBe('year')
    expect(stats.totals).toEqual({
      titles: 3,
      movies: 2,
      series: 1,
      episodes: 2,
      inProgress: 1,
    })
    expect(stats.watchTime.minutes).toBe(270)
    expect(stats.topGenres).toEqual([
      { name: 'Drama', count: 3, share: 100 },
      { name: 'Sci-Fi', count: 1, share: 33 },
    ])
    expect(stats.activity).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      busiestMonth: { month: '2026-12', count: 3 },
      busiestWeekday: { weekday: 'Monday', count: 1 },
      busiestYear: { year: '2026', count: 4 },
      busiestDate: { date: '2026-11-30', count: 1 },
      mostWatchedMonth: { month: 'December', count: 3 },
      busiestHour: { hour: 10, count: 3 },
      thisMonth: 3,
    })
    expect(stats.completion).toMatchObject({ completed: 3, inProgress: 1, watchlist: 1, catalogs: 2 })
    expect(stats.weekdayActivity).toEqual(weekdayActivity(1, 0, 0, 1, 1, 1, 0))
  })

  it('filters watched rows to the current month while keeping snapshot counts', async () => {
    await seed()

    const stats = await buildStats(db, 1, 'month', NOW)

    expect(stats.period).toBe('month')
    expect(stats.totals).toEqual({
      titles: 3,
      movies: 2,
      series: 1,
      episodes: 1,
      inProgress: 1,
    })
    expect(stats.watchTime).toEqual({ minutes: 240, knownTitles: 3, estimatedTitles: 2 })
    expect(stats.topGenres).toEqual([
      { name: 'Drama', count: 3, share: 100 },
      { name: 'Sci-Fi', count: 1, share: 33 },
    ])
    expect(stats.activity).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      busiestMonth: { month: '2026-12', count: 3 },
      busiestWeekday: { weekday: 'Thursday', count: 1 },
      busiestYear: { year: '2026', count: 3 },
      busiestDate: { date: '2026-12-17', count: 1 },
      mostWatchedMonth: { month: 'December', count: 3 },
      busiestHour: { hour: 10, count: 2 },
      thisMonth: 3,
    })
    expect(stats.completion).toMatchObject({ completed: 3, inProgress: 1, rate: 75 })
    expect(stats.weekdayActivity).toEqual(weekdayActivity(0, 0, 0, 1, 1, 1, 0))
  })

  it('counts a current streak that ended yesterday and reports the longest run', async () => {
    await upsertProgress(db, watched(1, 'tt-a', 'tt-a', 'movie', '2026-12-16T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-b', 'tt-b', 'movie', '2026-12-17T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-c', 'tt-c', 'movie', '2026-12-18T10:00:00.000Z'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.activity.currentStreak).toBe(3)
    expect(stats.activity.longestStreak).toBe(3)
    expect(stats.activity.busiestMonth).toEqual({ month: '2026-12', count: 3 })
    expect(stats.activity.busiestWeekday).toEqual({ weekday: 'Wednesday', count: 1 })
    expect(stats.activity.busiestYear).toEqual({ year: '2026', count: 3 })
    expect(stats.activity.busiestDate).toEqual({ date: '2026-12-16', count: 1 })
    expect(stats.activity.mostWatchedMonth).toEqual({ month: 'December', count: 3 })
    expect(stats.activity.busiestHour).toEqual({ hour: 10, count: 3 })
  })

  it('aggregates month-of-year counts across years and breaks hour ties by earliest hour', async () => {
    await upsertProgress(db, watched(1, 'tt-1', 'tt-1', 'movie', '2026-01-10T08:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-2', 'tt-2', 'movie', '2025-01-11T20:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-3', 'tt-3', 'movie', '2026-03-12T08:00:00.000Z'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.activity.busiestYear).toEqual({ year: '2026', count: 2 })
    expect(stats.activity.busiestDate).toEqual({ date: '2025-01-11', count: 1 })
    expect(stats.activity.mostWatchedMonth).toEqual({ month: 'January', count: 2 })
    expect(stats.activity.busiestHour).toEqual({ hour: 8, count: 2 })
  })

  it('ignores malformed timestamps in activity buckets', async () => {
    await upsertProgress(db, watched(1, 'tt-bad-time', 'tt-bad-time', 'movie', 'not-a-date'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.activity).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      busiestMonth: null,
      busiestWeekday: null,
      busiestYear: null,
      busiestDate: null,
      mostWatchedMonth: null,
      busiestHour: null,
      thisMonth: 0,
    })
    expect(stats.weekdayActivity).toEqual(weekdayActivity(0, 0, 0, 0, 0, 0, 0))
  })

  it('resets the current streak when today and yesterday are both empty', async () => {
    await upsertProgress(db, watched(1, 'tt-a', 'tt-a', 'movie', '2026-12-15T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-b', 'tt-b', 'movie', '2026-12-16T10:00:00.000Z'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.activity.currentStreak).toBe(0)
    expect(stats.activity.longestStreak).toBe(2)
  })

  it('returns safe empty values without tokens or progress', async () => {
    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats).toEqual({
      period: 'all',
      totals: { titles: 0, movies: 0, series: 0, episodes: 0, inProgress: 0 },
      watchTime: { minutes: 0, knownTitles: 0, estimatedTitles: 0 },
      topGenres: [],
      decades: [],
      releaseYears: { oldest: null, newest: null, average: null },
      ratings: { average: null, ratedCount: 0, top: [] },
      activity: {
        currentStreak: 0,
        longestStreak: 0,
        busiestMonth: null,
        busiestWeekday: null,
        busiestYear: null,
        busiestDate: null,
        mostWatchedMonth: null,
        busiestHour: null,
        thisMonth: 0,
      },
      completion: { completed: 0, inProgress: 0, rate: null, watchlist: 0, catalogs: 0 },
      topActors: [],
      topDirectors: [],
      topCreators: [],
      weekdayActivity: weekdayActivity(0, 0, 0, 0, 0, 0, 0),
    })
  })

  it('survives malformed metadata and missing item rows', async () => {
    await db.query(
      `INSERT INTO items (meta_id, type, name, fetched_at, details_json)
       VALUES ('tt-bad', 'movie', 'Bad Details', ?, '{not json')`,
    ).run(FETCHED)
    await upsertProgress(db, watched(1, 'tt-bad', 'tt-bad', 'movie', '2026-12-19T10:00:00.000Z'))
    await upsertProgress(db, watched(1, 'tt-missing', 'tt-missing', 'movie', '2026-12-19T11:00:00.000Z'))

    const stats = await buildStats(db, 1, 'all', NOW)

    expect(stats.totals.titles).toBe(2)
    expect(stats.topGenres).toEqual([])
    expect(stats.ratings).toEqual({ average: null, ratedCount: 0, top: [] })
    expect(stats.releaseYears).toEqual({ oldest: null, newest: null, average: null })
    expect(stats.weekdayActivity).toEqual(weekdayActivity(0, 0, 0, 0, 0, 2, 0))
  })
})
