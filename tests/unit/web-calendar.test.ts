import { describe, expect, it } from 'bun:test'
import {
  calendarCells,
  currentMonth,
  formatMonthLabel,
  formatNextEpisodeLabel,
  formatReleasedDate,
  groupEpisodesByDate,
  groupFollowingSeries,
  releasedFollowedSeries,
  shiftMonth,
  upNextNewEpisodes,
} from '../../web/src/calendar'
import type { CalendarEpisode, CalendarSeries } from '../../web/src/api'

const episode = (date: string, metaId: string): CalendarEpisode => ({
  date,
  metaId,
  seriesName: metaId,
  poster: null,
  season: 1,
  episode: 1,
  title: 'Pilot',
  stillUrl: null,
})

const series = (
  metaId: string,
  status: CalendarSeries['status'],
  airDate: string | null,
  releaseYear: number | null = null,
): CalendarSeries => ({
  metaId,
  name: metaId,
  poster: null,
  background: null,
  status,
  nextEpisode: airDate
    ? { season: 1, episode: 1, title: null, airDate, stillUrl: null }
    : null,
  watchedEpisodes: 0,
  completed: false,
  releaseYear,
  nextEpisodeWatched: false,
})

describe('calendar helpers', () => {
  it('derives the current month and shifts across year boundaries', () => {
    expect(currentMonth('2026-12-19')).toBe('2026-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', -1)).toBe('2026-11')
  })

  it('formats month labels', () => {
    expect(formatMonthLabel('2026-12')).toBe('December 2026')
    expect(formatMonthLabel('2027-01')).toBe('January 2027')
  })

  it('builds a Sunday-first month grid padded to full weeks', () => {
    const cells = calendarCells('2026-12')

    expect(cells.slice(0, 5)).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03'])
    expect(cells.length % 7).toBe(0)
    expect(cells.length).toBe(35)
    expect(cells.filter(Boolean)).toHaveLength(31)
    expect(cells[32]).toBe('2026-12-31')
    expect(cells.slice(33)).toEqual([null, null])
  })

  it('starts on Sunday without leading blanks when the month begins on Sunday', () => {
    const cells = calendarCells('2026-11')

    expect(cells[0]).toBe('2026-11-01')
    expect(cells.length).toBe(35)
  })

  it('groups episodes by date', () => {
    const grouped = groupEpisodesByDate([
      episode('2026-12-01', 'a'),
      episode('2026-12-01', 'b'),
      episode('2026-12-05', 'c'),
    ])

    expect(Object.keys(grouped)).toEqual(['2026-12-01', '2026-12-05'])
    expect(grouped['2026-12-01']?.map((entry) => entry.metaId)).toEqual(['a', 'b'])
  })

  it('formats next episode labels using the air countdown when upcoming', () => {
    expect(formatNextEpisodeLabel(null, '2026-12-19')).toBeNull()
    expect(formatNextEpisodeLabel({
      season: 1,
      episode: 5,
      title: 'Episode title',
      airDate: '2026-12-20',
      stillUrl: null,
    }, '2026-12-19')).toBe('Next S1E5 · Airs in 1 day')
    expect(formatNextEpisodeLabel({
      season: 2,
      episode: 1,
      title: null,
      airDate: '2026-12-10',
      stillUrl: null,
    }, '2026-12-19')).toBe('Next S2E1 · Dec 10')
  })

  it('sorts ended and discontinued series by newest release first', () => {
    const groups = groupFollowingSeries([
      series('ended-old', 'ended', null, 2005),
      series('discontinued-new', 'discontinued', null, 2024),
      series('ended-new', 'ended', null, 2022),
      series('ended-unknown', 'ended', null, null),
      series('ongoing', 'ongoing', '2026-12-20', 2026),
      series('discontinued-old', 'discontinued', null, 1999),
    ])

    const ended = groups.find((group) => group.status === 'ended')
    expect(ended?.series.map((entry) => entry.metaId)).toEqual([
      'ended-new',
      'ended-old',
      'ended-unknown',
    ])
    const discontinued = groups.find((group) => group.status === 'discontinued')
    expect(discontinued?.series.map((entry) => entry.metaId)).toEqual([
      'discontinued-new',
      'discontinued-old',
    ])
  })

  it('lists released unwatched next episodes from followed series', () => {
    const released = releasedFollowedSeries([
      series('future', 'ongoing', '2026-12-25'),
      series('today', 'ongoing', '2026-12-24'),
      series('past', 'ongoing', '2026-12-20'),
      { ...series('watched', 'ongoing', '2026-12-24'), nextEpisodeWatched: true },
      series('unscheduled', 'ongoing', null),
      {
        ...series('invalid', 'ongoing', null),
        nextEpisode: { season: 1, episode: 1, title: null, airDate: 'soon', stillUrl: null },
      },
    ], '2026-12-24')

    expect(released.map((entry) => entry.metaId)).toEqual(['today', 'past'])
  })

  it('sorts released next episodes newest first and then by series name', () => {
    const released = releasedFollowedSeries([
      series('older', 'ongoing', '2026-12-20'),
      { ...series('beta', 'ongoing', '2026-12-24'), name: 'Beta' },
      { ...series('alpha', 'ongoing', '2026-12-24'), name: 'Alpha' },
    ], '2026-12-24')

    expect(released.map((entry) => entry.metaId)).toEqual(['alpha', 'beta', 'older'])
  })

  it('formats released dates without future or invalid values', () => {
    expect(formatReleasedDate('2026-12-24', '2026-12-24')).toBe('Released today')
    expect(formatReleasedDate('2026-12-20', '2026-12-24')).toBe('Released Dec 20')
    expect(formatReleasedDate('2026-12-25', '2026-12-24')).toBeNull()
    expect(formatReleasedDate('soon', '2026-12-24')).toBeNull()
  })

  it('lists released next episodes for up next newest first', () => {
    const episodes = upNextNewEpisodes([
      series('older', 'ongoing', '2026-12-20'),
      series('today', 'ongoing', '2026-12-24'),
    ], [], '2026-12-24')

    expect(episodes.map((entry) => entry.metaId)).toEqual(['today', 'older'])
  })

  it('excludes series already in progress without letting movies hide series episodes', () => {
    const episodes = upNextNewEpisodes([
      series('in-progress', 'ongoing', '2026-12-24'),
      series('same-id-movie', 'ongoing', '2026-12-24'),
    ], [
      { metaId: 'in-progress', type: 'series' },
      { metaId: 'same-id-movie', type: 'movie' },
    ], '2026-12-24')

    expect(episodes.map((entry) => entry.metaId)).toEqual(['same-id-movie'])
  })

  it('keeps future and watched next episodes out of up next', () => {
    expect(upNextNewEpisodes([
      series('future', 'ongoing', '2026-12-25'),
      { ...series('watched', 'ongoing', '2026-12-24'), nextEpisodeWatched: true },
    ], [], '2026-12-24')).toEqual([])
    expect(upNextNewEpisodes([], [], '2026-12-24')).toEqual([])
  })

  it('sorts ongoing series by the soonest next air date, unscheduled last', () => {
    const groups = groupFollowingSeries([
      series('later', 'ongoing', '2026-12-30'),
      series('unscheduled', 'ongoing', null),
      series('ended', 'ended', '2026-12-21'),
      series('sooner', 'in_production', '2026-12-20'),
      series('past', 'planned', '2026-12-10'),
    ])

    const ongoing = groups.find((group) => group.status === 'ongoing')
    expect(ongoing?.series.map((entry) => entry.metaId)).toEqual([
      'past',
      'sooner',
      'later',
      'unscheduled',
    ])
    const ended = groups.find((group) => group.status === 'ended')
    expect(ended?.series.map((entry) => entry.metaId)).toEqual(['ended'])
  })
})
