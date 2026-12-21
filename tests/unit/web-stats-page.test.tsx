import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { WatchStats } from '../../web/src/api'
import { StatsView } from '../../web/src/pages/Stats'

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
    thisMonth: 9,
  },
  completion: {
    completed: 4,
    inProgress: 1,
    rate: 80,
    watchlist: 2,
    catalogs: 3,
  },
  topActors: [{ name: 'Actor A', count: 2 }],
  topDirectors: [{ name: 'Director A', count: 1 }],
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
    expect(html).toContain('Completion')
    expect(html).toContain('80%')
    expect(html).toContain('Watchlist')
    expect(html).toContain('Catalogs')
    expect(html).toContain('Top actors')
    expect(html).toContain('Actor A')
    expect(html).toContain('Top directors')
    expect(html).toContain('Director A')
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
          thisMonth: 0,
        },
      },
    })

    expect(empty).toContain('No watch activity yet.')
    expect(empty).not.toContain('Top genres')
  })
})
