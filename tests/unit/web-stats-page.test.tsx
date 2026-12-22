import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { WatchStats } from '../../web/src/api'
import {
  DEFAULT_STATS_CARD_ORDER,
  normalizeStatsCardOrder,
  reorderStatsCardOrder,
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
    expect(html).toContain('Activity by weekday')
    expect(html).toContain('<div class="stats-grid"><article class="stats-card weekday-activity-card" data-stats-card="weekday" draggable="true">')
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

  it('links top actors, directors, and rated titles to their pages', () => {
    const html = render()

    expect(html).toContain('href="/person/2?tab=filmography"')
    expect(html).toContain('href="/person/1?tab=directed"')
    expect(html).toContain('href="/title/series/tt-s1"')
    expect(html).toContain('class="stats-link"')
  })

  it('renders plain text for people without a TMDB id', () => {
    const html = render({
      stats: {
        ...stats,
        topActors: [{ tmdbId: null, name: 'Unknown Actor', count: 1 }],
        topDirectors: [{ tmdbId: null, name: 'Unknown Director', count: 1 }],
      },
    })

    expect(html).toContain('Unknown Actor')
    expect(html).toContain('Unknown Director')
    expect(html).not.toContain('href="/person/null"')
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

  it('reorders cards by moving the dragged card before the target', () => {
    const order: StatsCardId[] = ['weekday', 'watchTime', 'titles']

    expect(reorderStatsCardOrder(order, 'titles', 'weekday')).toEqual([
      'titles',
      'weekday',
      'watchTime',
    ])
    expect(reorderStatsCardOrder(order, 'weekday', 'titles')).toEqual([
      'watchTime',
      'weekday',
      'titles',
    ])
    expect(reorderStatsCardOrder(order, 'weekday', 'weekday')).toEqual(order)
    expect(reorderStatsCardOrder(order, 'weekday', 'missing' as never)).toEqual(order)
  })

  it('renders every stats card draggable with a grip in the default order', () => {
    const html = render()
    const renderedOrder = Array.from(
      html.matchAll(/data-stats-card="([^"]+)"/g),
      (match) => match[1],
    )

    expect(renderedOrder).toEqual(DEFAULT_STATS_CARD_ORDER)
    expect(html.match(/draggable="true"/g)).toHaveLength(10)
    expect(html.match(/class="stats-drag-handle"/g)).toHaveLength(10)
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
