import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { WatchStats } from '../../web/src/api'
import {
  DEFAULT_STATS_CARD_ORDER,
  DEFAULT_STATS_COLUMN_COUNT,
  clampColumnCount,
  distributeStatsCards,
  moveCardBetweenColumns,
  normalizeStatsCardOrder,
  normalizeStatsColumns,
  STATS_SORTABLE_GROUP,
  STATS_SORTABLE_OPTIONS,
  StatsView,
  type StatsCardId,
} from '../../web/src/pages/Stats'

const stats: WatchStats = {
  period: 'all',
  totals: { titles: 4, movies: 2, series: 2, episodes: 12, inProgress: 1 },
  watchTime: { minutes: 154, knownTitles: 4, estimatedTitles: 3 },
  topGenres: [
    { name: 'Drama', count: 3, share: 75 },
    { name: 'Sci-Fi', count: 1, share: 25 },
  ],
  decades: [
    { decade: '1990s', count: 1 },
    { decade: '2020s', count: 3 },
  ],
  releaseYears: { oldest: 1999, newest: 2024, average: 2018.5 },
  ratings: {
    average: 7.7,
    ratedCount: 4,
    top: [
      {
        metaId: 'tt-s1',
        type: 'series',
        name: 'Show One',
        poster: null,
        year: 2020,
        rating: 9.0,
      },
    ],
  },
  activity: {
    currentStreak: 3,
    longestStreak: 5,
    busiestMonth: { month: '2026-12', count: 12 },
    busiestWeekday: { weekday: 'Friday', count: 7 },
    busiestYear: { year: '2026', count: 12 },
    busiestDate: { date: '2026-12-19', count: 4 },
    mostWatchedMonth: { month: 'December', count: 12 },
    busiestHour: { hour: 10, count: 6 },
    thisMonth: 9,
  },
  completion: {
    completed: 4,
    inProgress: 1,
    rate: 80,
    watchlist: 2,
    catalogs: 3,
  },
  topActors: [{ tmdbId: 2, name: 'Actor A', count: 2 }],
  topDirectors: [{ tmdbId: 1, name: 'Director A', count: 1 }],
  topCreators: [{ tmdbId: 3, name: 'Creator A', count: 2 }],
  weekdayActivity: [
    { weekday: 'Monday', count: 2 },
    { weekday: 'Tuesday', count: 4 },
    { weekday: 'Wednesday', count: 0 },
    { weekday: 'Thursday', count: 3 },
    { weekday: 'Friday', count: 1 },
    { weekday: 'Saturday', count: 0 },
    { weekday: 'Sunday', count: 0 },
  ],
}

function render(overrides: Partial<Parameters<typeof StatsView>[0]> = {}) {
  return renderToStaticMarkup(
    <StatsView
      stats={stats}
      period="all"
      onPeriod={() => undefined}
      onNavigate={() => undefined}
      {...overrides}
    />,
  )
}

describe('StatsView', () => {
  it('renders the stats header, period switcher, and all stat cards', () => {
    const html = render()

    expect(html).toContain('href="/stats"')
    expect(html).toMatch(/href="\/stats"[^>]*aria-current="page"/)
    expect(html).toContain('>Stats<')
    expect(html).toContain('aria-label="Stats period"')
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>All time<\/button>/)
    expect(html).toContain('This year')
    expect(html).toContain('This month')

    expect(html).toContain('Total watch time')
    expect(html).toContain('2h 34m')
    expect(html).toContain('Titles watched')
    expect(html).toContain('Movies')
    expect(html).toContain('Series')
    expect(html).toContain('Episodes')
    expect(html).toContain('In progress')
    expect(html).toContain('Top genres')
    expect(html).toContain('Drama')
    expect(html).toContain('75%')
    expect(html).toContain('Release decades')
    expect(html).toContain('1990s')
    expect(html).toContain('1999')
    expect(html).toContain('2024')
    expect(html).toContain('Ratings')
    expect(html).toContain('7.7')
    expect(html).toContain('Show One')
    expect(html).toContain('9.0')
    expect(html).toContain('Activity')
    expect(html).toContain('3 days')
    expect(html).toContain('5 days')
    expect(html).toContain('2026-12')
    expect(html).toContain('Friday')
    expect(html).toContain('Busiest year')
    expect(html).toContain('2026 · 12')
    expect(html).toContain('Busiest date')
    expect(html).toContain('2026-12-19 · 4')
    expect(html).toContain('Most watched month')
    expect(html).toContain('December · 12')
    expect(html).toContain('Busiest hour (UTC)')
    expect(html).toContain('10:00 · 6')
    expect(html).toContain('Completion')
    expect(html).toContain('80%')
    expect(html).toContain('Watchlist')
    expect(html).toContain('Catalogs')
    expect(html).toContain('Top actors')
    expect(html).toContain('Actor A')
    expect(html).toContain('Top directors')
    expect(html).toContain('Director A')
    expect(html).toContain('Top creators')
    expect(html).toContain('Creator A')
    expect(html).toContain('href="/person/1?tab=directed"')
    expect(html).toContain('href="/person/3?tab=created"')
    expect(html).toContain('Activity by weekday')
    expect(html).toContain('<div class="stats-toolbar"><span class="stats-toolbar-label">Columns</span><div class="stats-column-picker" role="group" aria-label="Number of columns"><button class="stats-period-button" type="button" aria-pressed="false">1</button><button class="stats-period-button" type="button" aria-pressed="false">2</button><button class="stats-period-button" type="button" aria-pressed="true">3</button></div></div>')
    expect(html).toContain('<div class="stats-grid" data-stats-columns="3" style="--stats-columns:3"><div class="stats-column" data-stats-column="0"><article class="stats-card weekday-activity-card" data-stats-card="weekday">')
    expect(html.match(/class="stats-column"/g)).toHaveLength(3)
    expect(html).toContain('<span class="stats-drag-handle" aria-hidden="true" title="Drag to reorder">⠿</span>')
    expect(html).toContain('10 watched · All time')
    expect(html).toContain('title="Tuesday: 4 watched"')
    expect(html).toContain('style="height:100%"')
    expect(html).toContain('style="height:75%"')
    expect(html).toContain('style="height:25%"')
    expect(html).toContain('style="height:0%"')
    expect(html).toContain('>Mon<')
    expect(html).toContain('>Sun<')
    expect(html).not.toContain('Weekly activity')
  })

  it('renders directors and creators as separate cards with matching person tabs', () => {
    const html = render()

    expect(html).toContain('<h2 class="stats-card-title">Top directors</h2>')
    expect(html).toContain('<h2 class="stats-card-title">Top creators</h2>')
    expect(html).toMatch(/<article class="stats-card" data-stats-card="directors">[^]*?href="\/person\/1\?tab=directed"[^]*?<\/article>/)
    expect(html).toMatch(/<article class="stats-card" data-stats-card="creators">[^]*?href="\/person\/3\?tab=created"[^]*?<\/article>/)
  })

  it('shows separate empty hints for directors and creators', () => {
    const html = render({
      stats: {
        ...stats,
        topDirectors: [],
        topCreators: [],
      },
    })

    expect(html).toContain('No director data yet.')
    expect(html).toContain('No creator data yet.')
  })

  it('links top actors, directors, creators, and rated titles to their pages', () => {
    const html = render()

    expect(html).toContain('href="/person/2?tab=filmography"')
    expect(html).toContain('href="/person/1?tab=directed"')
    expect(html).toContain('href="/person/3?tab=created"')
    expect(html).toContain('href="/title/series/tt-s1"')
    expect(html).toContain('class="stats-link"')
  })

  it('renders plain text for people without a TMDB id', () => {
    const html = render({
      stats: {
        ...stats,
        topActors: [{ tmdbId: null, name: 'Unknown Actor', count: 1 }],
        topDirectors: [{ tmdbId: null, name: 'Unknown Director', count: 1 }],
        topCreators: [{ tmdbId: null, name: 'Unknown Creator', count: 1 }],
      },
    })

    expect(html).toContain('Unknown Actor')
    expect(html).toContain('Unknown Director')
    expect(html).toContain('Unknown Creator')
    expect(html).not.toContain('href="/person/null"')
  })

  it('keeps full names in title attributes so truncated stats labels stay readable', () => {
    const html = render({
      stats: {
        ...stats,
        ratings: {
          ...stats.ratings,
          top: [
            {
              ...stats.ratings.top[0]!,
              name: 'A Very Long Title Name That Should Be Truncated',
            },
          ],
        },
      },
    })

    expect(html).toContain('title="A Very Long Title Name That Should Be Truncated (2020)"')
    expect(html).toContain('title="Drama"')
    expect(html).toContain('title="Actor A"')
    expect(html).toContain('title="Director A"')
    expect(html).toContain('title="Creator A"')
  })

  it('updates the weekday chart context for year and month periods', () => {
    const year = render({
      period: 'year',
      stats: { ...stats, period: 'year' },
    })
    const month = render({
      period: 'month',
      stats: { ...stats, period: 'month' },
    })

    expect(year).toContain('10 watched · This year')
    expect(month).toContain('10 watched · This month')
  })

  it('renders seven flat bars when weekday activity is empty', () => {
    const html = render({
      stats: {
        ...stats,
        weekdayActivity: [
          { weekday: 'Monday', count: 0 },
          { weekday: 'Tuesday', count: 0 },
          { weekday: 'Wednesday', count: 0 },
          { weekday: 'Thursday', count: 0 },
          { weekday: 'Friday', count: 0 },
          { weekday: 'Saturday', count: 0 },
          { weekday: 'Sunday', count: 0 },
        ],
      },
    })

    expect(html.match(/class="weekday-bar-column"/g)).toHaveLength(7)
    expect(html.match(/style="height:0%"/g)).toHaveLength(7)
    expect(html).toContain('0 watched · All time')
    expect(html).not.toContain('NaN')
  })

  it('normalizes stored card order for drag and drop', () => {
    expect(DEFAULT_STATS_CARD_ORDER).toEqual([
      'weekday',
      'watchTime',
      'titles',
      'genres',
      'decades',
      'ratings',
      'activity',
      'completion',
      'actors',
      'directors',
      'creators',
    ])
    expect(normalizeStatsCardOrder(null)).toEqual(DEFAULT_STATS_CARD_ORDER)
    expect(normalizeStatsCardOrder('bad')).toEqual(DEFAULT_STATS_CARD_ORDER)
    expect(normalizeStatsCardOrder({ order: ['ratings'] })).toEqual(DEFAULT_STATS_CARD_ORDER)
    expect(normalizeStatsCardOrder(['ratings', 'unknown', 'ratings', 42, 'activity'])).toEqual([
      'ratings',
      'activity',
      ...DEFAULT_STATS_CARD_ORDER.filter((id) => id !== 'ratings' && id !== 'activity'),
    ])
  })

  it('distributes cards across the configured number of columns', () => {
    expect(DEFAULT_STATS_COLUMN_COUNT).toBe(3)
    expect(distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 3)).toEqual([
      ['weekday', 'genres', 'activity', 'directors'],
      ['watchTime', 'decades', 'completion', 'creators'],
      ['titles', 'ratings', 'actors'],
    ])
    expect(distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 2)).toEqual([
      ['weekday', 'titles', 'decades', 'activity', 'actors', 'creators'],
      ['watchTime', 'genres', 'ratings', 'completion', 'directors'],
    ])
    expect(distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 1)).toEqual([DEFAULT_STATS_CARD_ORDER])
    expect(distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 9)).toHaveLength(3)
    expect(clampColumnCount(1)).toBe(1)
    expect(clampColumnCount('2')).toBe(2)
    expect(clampColumnCount(4)).toBe(DEFAULT_STATS_COLUMN_COUNT)
    expect(clampColumnCount(null)).toBe(DEFAULT_STATS_COLUMN_COUNT)
  })

  it('normalizes stored column layouts, keeping cards free to leave columns empty', () => {
    expect(normalizeStatsColumns(null, 3)).toEqual(
      distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 3),
    )
    expect(normalizeStatsColumns(['ratings', 'activity'], 3)).toEqual([
      ['ratings', 'watchTime', 'decades', 'directors'],
      ['activity', 'titles', 'completion', 'creators'],
      ['weekday', 'genres', 'actors'],
    ])
    expect(
      normalizeStatsColumns(
        { columns: [['titles'], ['ratings', 'unknown', 'ratings', 42], []] },
        3,
      ),
    ).toEqual([
      ['titles', 'weekday', 'watchTime', 'genres', 'decades', 'activity', 'completion', 'actors', 'directors', 'creators'],
      ['ratings'],
      [],
    ])
    expect(
      normalizeStatsColumns(
        JSON.stringify({ columns: [['titles', 'ratings'], []] }),
        2,
      ),
    ).toEqual([
      ['titles', 'ratings', 'weekday', 'watchTime', 'genres', 'decades', 'activity', 'completion', 'actors', 'directors', 'creators'],
      [],
    ])
    expect(normalizeStatsColumns('not-json', 2)).toEqual(
      distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 2),
    )
  })

  it('moves cards between columns and allows gaps of any column size', () => {
    const columns: StatsCardId[][] = [['weekday', 'ratings'], ['watchTime'], []]

    expect(moveCardBetweenColumns(columns, 0, 1, 1, 0)).toEqual([
      ['weekday'],
      ['ratings', 'watchTime'],
      [],
    ])
    expect(moveCardBetweenColumns(columns, 0, 2, 0, 0)).toEqual([
      ['ratings'],
      ['watchTime'],
      ['weekday'],
    ])
    expect(moveCardBetweenColumns(columns, 1, 0, 0, 2)).toEqual([
      ['weekday', 'ratings', 'watchTime'],
      [],
      [],
    ])
    expect(moveCardBetweenColumns(columns, 0, 0, 0, 1)).toEqual([
      ['ratings', 'weekday'],
      ['watchTime'],
      [],
    ])
    expect(moveCardBetweenColumns(columns, 0, 1, 0, 0)).not.toBe(columns)
    expect(moveCardBetweenColumns(columns, 0, 0, 0, 0)).toBe(columns)
    expect(moveCardBetweenColumns(columns, 0, 1, 5, 0)).toBe(columns)
    expect(moveCardBetweenColumns(columns, 1, 0, 0, 5)).toBe(columns)
    expect(moveCardBetweenColumns(columns, 9, 0, 0, 0)).toBe(columns)
  })

  it('configures SortableJS to drag cards across columns by the grip', () => {
    expect(STATS_SORTABLE_OPTIONS.handle).toBe('.stats-drag-handle')
    expect(STATS_SORTABLE_OPTIONS.draggable).toBe('.stats-card')
    expect(STATS_SORTABLE_OPTIONS.group).toBe(STATS_SORTABLE_GROUP)
    expect(STATS_SORTABLE_OPTIONS.forceFallback).toBe(true)
    expect(STATS_SORTABLE_OPTIONS.fallbackOnBody).toBe(true)
    expect(STATS_SORTABLE_OPTIONS.fallbackTolerance).toBeGreaterThan(0)
    expect(STATS_SORTABLE_OPTIONS.emptyInsertThreshold).toBeGreaterThan(0)
    expect(STATS_SORTABLE_OPTIONS.animation).toBeGreaterThan(0)
  })

  it('leaves native draggable off so SortableJS owns dragging', () => {
    const html = render()
    const renderedOrder = Array.from(
      html.matchAll(/data-stats-card="([^"]+)"/g),
      (match) => match[1],
    )

    expect(renderedOrder).toEqual(distributeStatsCards(DEFAULT_STATS_CARD_ORDER, 3).flat())
    expect(html.match(/draggable=/g)).toBeNull()
    expect(html.match(/class="stats-drag-handle"/g)).toHaveLength(11)
  })

  it('marks the selected period button', () => {
    const html = render({ period: 'month' })

    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>This month<\/button>/)
    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>All time<\/button>/)
  })

  it('renders loading, error, and empty-history states', () => {
    const loading = render({ stats: null, loading: true })

    expect(loading).toContain('Loading stats.')

    const error = render({ stats: null, error: 'Unable to load stats.' })

    expect(error).toContain('role="alert"')
    expect(error).toContain('Unable to load stats.')

    const empty = render({
      stats: {
        ...stats,
        totals: { titles: 0, movies: 0, series: 0, episodes: 0, inProgress: 0 },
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
      },
    })

    expect(empty).toContain('No watch activity yet.')
    expect(empty).not.toContain('Top genres')
  })

  it('renders dashes when activity buckets are unavailable', () => {
    const html = render({
      stats: {
        ...stats,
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
      },
    })

    expect(html).toContain('Busiest year')
    expect(html).toContain('Most watched month')
    expect(html).toContain('Busiest hour (UTC)')
    expect(html).toContain('>—<')
  })
})
