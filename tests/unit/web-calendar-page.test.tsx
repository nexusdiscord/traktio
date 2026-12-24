import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CalendarResponse, HistoryItem } from '../../web/src/api'
import { Calendar, CalendarView } from '../../web/src/pages/Calendar'
import { Dashboard, UpNextSection } from '../../web/src/pages/Dashboard'

function fixture(overrides: Partial<CalendarResponse> = {}): CalendarResponse {
  return {
    today: '2026-12-19',
    month: '2026-12',
    series: [
      {
        metaId: 'tt-a',
        name: 'Lanterns',
        poster: 'https://image/lanterns.jpg',
        background: null,
        status: 'ongoing',
        nextEpisode: {
          season: 1,
          episode: 5,
          title: 'The Return',
          airDate: '2026-12-20',
          stillUrl: 'https://image/next.jpg',
        },
        watchedEpisodes: 4,
        completed: false,
        releaseYear: 2022,
        nextEpisodeWatched: false,
      },
      {
        metaId: 'tt-b',
        name: 'Severance',
        poster: null,
        background: null,
        status: 'ended',
        nextEpisode: null,
        watchedEpisodes: 9,
        completed: false,
        releaseYear: 2020,
        nextEpisodeWatched: false,
      },
    ],
    episodes: [
      {
        date: '2026-12-20',
        metaId: 'tt-a',
        seriesName: 'Lanterns',
        poster: 'https://image/lanterns.jpg',
        season: 1,
        episode: 5,
        title: 'The Return',
        stillUrl: 'https://image/next.jpg',
      },
    ],
    ...overrides,
  }
}

describe('CalendarView', () => {
  it('renders header navigation, month controls, grid, episodes, and followed series', () => {
    const html = renderToStaticMarkup(
      <CalendarView
        data={fixture()}
        onNavigate={() => undefined}
        onShiftMonth={() => undefined}
        onToday={() => undefined}
        onSelectSeries={() => undefined}
      />,
    )

    expect(html).toContain('href="/"')
    expect(html).toContain('>Home<')
    expect(html).not.toContain('>Dashboard<')
    expect(html).toContain('href="/configure"')
    expect(html).toContain('aria-label="Settings"')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('>Catalogs<')
    expect(html).toContain('aria-label="Search"')
    expect(html).toContain('class="main-nav"')
    expect(html).toMatch(/href="\/calendar"[^>]*aria-current="page"/)
    expect(html).not.toContain('Public dashboard')
    expect(html).toContain('December 2026')
    expect(html).toContain('aria-label="Previous month"')
    expect(html).toContain('aria-label="Next month"')
    expect(html).toContain('>Today<')
    expect(html).toContain('>Sun<')
    expect(html).toContain('>Sat<')
    expect(html).toContain('calendar-day is-today')
    expect(html).toContain('aria-current="date"')
    expect(html).toContain('calendar-day is-past')
    expect(html).toContain('View details for Lanterns S1E5')
    expect(html).toContain('https://image/lanterns.jpg')
    expect(html).toContain('calendar-episode-art')
    expect(html).toContain('calendar-episode is-tooltip-start')
    expect(html).toContain('calendar-episode-tooltip')
    expect(html).toContain('role="tooltip"')
    expect(html).toContain('S1E5')
    expect(html).toContain('· The Return')
    expect(html).toContain('>2026-12-20<')
    expect(html).not.toContain('calendar-episode-copy')
    expect(html).toContain('Following')
    expect(html).toContain('View details for Lanterns')
    expect(html).toContain('Ongoing')
    expect(html).toContain('Next S1E5 · Airs in 1 day')
    expect(html).toContain('4 episodes watched')
    expect(html).toContain('Severance')
    expect(html).toContain('Ended')
    expect(html).toContain('9 episodes watched')
    expect(html).not.toContain('watched-badge')
    expect(html).toContain('class="following-group is-ongoing"')
    expect(html).toContain('class="following-group is-ended"')
    expect(html).not.toContain('class="following-group is-discontinued"')
  })

  it('separates following series into ongoing, ended, and discontinued groups', () => {
    const base = fixture()
    const html = renderToStaticMarkup(
      <CalendarView
        data={fixture({
          series: [
            base.series[0]!,
            {
              metaId: 'tt-production',
              name: 'Production Show',
              poster: null,
              background: null,
              status: 'in_production',
              nextEpisode: null,
              watchedEpisodes: 1,
              completed: false,
              releaseYear: 2025,
              nextEpisodeWatched: false,
            },
            base.series[1]!,
            {
              metaId: 'tt-c',
              name: 'Dark',
              poster: null,
              background: null,
              status: 'discontinued',
              nextEpisode: null,
              watchedEpisodes: 2,
              completed: false,
              releaseYear: 2017,
              nextEpisodeWatched: false,
            },
          ],
        })}
      />,
    )

    const ongoingIndex = html.indexOf('class="following-group is-ongoing"')
    const endedIndex = html.indexOf('class="following-group is-ended"')
    const discontinuedIndex = html.indexOf('class="following-group is-discontinued"')
    expect(ongoingIndex).toBeGreaterThan(-1)
    expect(endedIndex).toBeGreaterThan(ongoingIndex)
    expect(discontinuedIndex).toBeGreaterThan(endedIndex)
    expect(html).toContain('<h3 class="following-group-title is-ongoing">Ongoing</h3>')
    expect(html).toContain('<h3 class="following-group-title is-ended">Ended</h3>')
    expect(html).toContain('<h3 class="following-group-title is-discontinued">Discontinued</h3>')
    expect(html).toContain('class="following-group-count">2 series</span>')

    const productionIndex = html.indexOf('View details for Production Show')
    expect(productionIndex).toBeGreaterThan(ongoingIndex)
    expect(productionIndex).toBeLessThan(endedIndex)
    const darkIndex = html.indexOf('View details for Dark')
    expect(darkIndex).toBeGreaterThan(discontinuedIndex)
  })

  it('shows a watched badge on followed series covers when fully watched', () => {
    const base = fixture()
    const html = renderToStaticMarkup(
      <CalendarView
        data={fixture({
          series: [
            base.series[0]!,
            { ...base.series[1]!, completed: true },
          ],
        })}
      />,
    )

    expect(html.match(/class="watched-badge"/g)).toHaveLength(1)
    expect(html).toContain('aria-label="View details for Severance"')
  })

  it('renders followed series status as colored text without a badge border', () => {
    const html = renderToStaticMarkup(
      <CalendarView
        data={fixture({
          series: [
            ...fixture().series,
            {
              metaId: 'tt-c',
              name: 'Dark',
              poster: null,
              background: null,
              status: 'discontinued',
              nextEpisode: null,
              watchedEpisodes: 2,
              completed: false,
              releaseYear: 2017,
              nextEpisodeWatched: false,
            },
          ],
        })}
      />,
    )

    expect(html).toContain('class="following-status is-ongoing">Ongoing</small>')
    expect(html).toContain('class="following-status is-ended">Ended</small>')
    expect(html).toContain('class="following-status is-discontinued">Discontinued</small>')
    expect(html).not.toContain('series-status-badge')
  })

  it('renders empty states when no series are followed or no episodes air', () => {
    const html = renderToStaticMarkup(
      <CalendarView data={fixture({ series: [], episodes: [] })} />,
    )

    expect(html).toContain('No followed series yet')
    expect(html).toContain('No episodes air in December 2026.')
    expect(html).toContain('0 series')
  })

  it('renders multiple same-day episodes as stacked portrait covers', () => {
    const html = renderToStaticMarkup(
      <CalendarView
        data={fixture({
          episodes: [
            {
              date: '2026-12-20',
              metaId: 'tt-a',
              seriesName: 'Lanterns',
              poster: 'https://image/lanterns.jpg',
              season: 1,
              episode: 5,
              title: 'The Return',
              stillUrl: 'https://image/next.jpg',
            },
            {
              date: '2026-12-20',
              metaId: 'tt-b',
              seriesName: 'Severance',
              poster: null,
              season: 2,
              episode: 1,
              title: 'Hello',
              stillUrl: 'https://image/severance-still.jpg',
            },
          ],
        })}
      />,
    )

    expect((html.match(/class="calendar-episode /g) ?? []).length).toBe(2)
    expect(html).toContain('https://image/lanterns.jpg')
    expect(html).toContain('https://image/severance-still.jpg')
    expect(html).toContain('View details for Severance S2E1')
  })

  it('disables Today when already viewing the current month', () => {
    const html = renderToStaticMarkup(<CalendarView data={fixture()} />)

    expect(html).toMatch(/<button[^>]*disabled[^>]*>Today<\/button>/)
  })

  it('renders a loading state before the calendar data arrives', () => {
    const html = renderToStaticMarkup(<Calendar navigate={() => undefined} />)

    expect(html).toContain('class="centered-state"')
    expect(html).toContain('Loading calendar…')
    expect(html).toContain('href="/configure"')
  })
})

describe('Dashboard up next', () => {
  const historyItem = (overrides: Partial<HistoryItem> = {}): HistoryItem => ({
    metaId: 'tt-progress',
    type: 'series',
    name: 'Progress Show',
    poster: 'https://image/progress-poster.jpg',
    background: 'https://image/progress-bg.jpg',
    rating: null,
    episodeStillUrl: null,
    episodeRating: null,
    nextEpisode: null,
    season: 1,
    episode: 4,
    episodeTitle: 'Old Episode',
    positionMs: 600_000,
    durationMs: 1_800_000,
    progress: 33,
    state: 'in_progress',
    updatedAt: '2026-12-20T10:00:00.000Z',
    day: '2026-12-20',
    ...overrides,
  })

  it('renders released next episodes before in-progress cards in one Up next section', () => {
    const base = fixture()
    const html = renderToStaticMarkup(
      <UpNextSection
        followedSeries={[base.series[0]!]}
        continueItems={[historyItem()]}
        today="2026-12-20"
        loading={false}
        recentCount={1}
        onNavigate={() => undefined}
        onSelectTitle={() => undefined}
        onSelectSeries={() => undefined}
        onDismissContinue={() => undefined}
      />,
    )

    expect(html).toContain('READY TO WATCH')
    expect(html).toContain('>Up next<')
    expect(html).toContain('2 titles')
    expect(html.indexOf('Lanterns')).toBeLessThan(html.indexOf('Progress Show'))
    expect(html).toContain('media-card-new')
    expect((html.match(/class="media-card-shell"/g) ?? []).length).toBe(2)
    expect(html).toContain('>NEW<')
    expect(html).toContain('>SERIES<')
    expect(html).toContain('S1 E5 · The Return')
    expect(html).toContain('Released today')
    expect(html).toContain('Show details for Lanterns')
    expect(html).not.toContain('Remove Lanterns from continue watching')
    expect((html.match(/role="progressbar"/g) ?? []).length).toBe(1)
    expect(html).toContain('Show details for Progress Show')
    expect(html).toContain('Remove Progress Show from continue watching')
  })

  it('renders a series already in progress only once', () => {
    const base = fixture()
    const html = renderToStaticMarkup(
      <UpNextSection
        followedSeries={[base.series[0]!]}
        continueItems={[historyItem({
          metaId: 'tt-a',
          name: 'Lanterns',
          season: 1,
          episode: 5,
          episodeTitle: 'The Return',
        })]}
        today="2026-12-20"
        loading={false}
        recentCount={1}
        onNavigate={() => undefined}
        onSelectTitle={() => undefined}
        onSelectSeries={() => undefined}
        onDismissContinue={() => undefined}
      />,
    )

    expect((html.match(/Show details for Lanterns/g) ?? []).length).toBe(1)
    expect(html).not.toContain('media-card-new')
    expect(html).toContain('Progress for Lanterns')
  })

  it('renders loading, nothing-up-next, and no-history states distinctly', () => {
    const common = {
      continueItems: [] as HistoryItem[],
      followedSeries: [] as CalendarResponse['series'],
      today: '2026-12-20',
      onNavigate: () => undefined,
      onSelectTitle: () => undefined,
      onSelectSeries: () => undefined,
      onDismissContinue: () => undefined,
    }
    const loading = renderToStaticMarkup(
      <UpNextSection {...common} loading recentCount={0} />,
    )
    const nothing = renderToStaticMarkup(
      <UpNextSection {...common} loading={false} recentCount={5} />,
    )
    const noHistory = renderToStaticMarkup(
      <UpNextSection {...common} loading={false} recentCount={0} />,
    )

    expect(loading).toContain('Loading history…')
    expect(nothing).toContain('Nothing up next')
    expect(nothing).not.toContain('No titles in progress')
    expect(noHistory).toContain('No watch history yet')
  })

  it('shows released episodes even when there are no in-progress titles yet', () => {
    const base = fixture()
    const html = renderToStaticMarkup(
      <UpNextSection
        followedSeries={[base.series[0]!]}
        continueItems={[]}
        today="2026-12-20"
        loading={false}
        recentCount={0}
        onNavigate={() => undefined}
        onSelectTitle={() => undefined}
        onSelectSeries={() => undefined}
        onDismissContinue={() => undefined}
      />,
    )

    expect(html).toContain('1 title')
    expect(html).toContain('Show details for Lanterns')
    expect(html).not.toContain('No watch history yet')
  })
})

describe('Dashboard navigation', () => {
  it('links to the calendar, catalog, and settings pages from the dashboard header', () => {
    const html = renderToStaticMarkup(<Dashboard navigate={() => undefined} />)

    expect(html).toContain('href="/calendar"')
    expect(html).toContain('>Calendar<')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('>Catalogs<')
    expect(html).toContain('href="/configure"')
    expect(html).toContain('aria-label="Settings"')
    expect(html).toContain('aria-label="Search"')
  })

  it('no longer renders the watchlist section on the dashboard', () => {
    const html = renderToStaticMarkup(<Dashboard navigate={() => undefined} />)

    expect(html).not.toContain('watchlist-grid')
    expect(html).not.toContain('Loading watchlist.')
  })
})
