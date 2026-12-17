import { describe, expect, it } from 'bun:test'
import {
  continueEmptyState,
  defaultSeasonKey,
  groupEpisodesBySeason,
  historyArtwork,
  historyPoster,
  recentActivityArtwork,
  formatDayLabel,
  formatAirCountdown,
  formatTimeAgo,
  formatRating,
  groupHistoryByDay,
  paginationPages,
  progressPercent,
} from '../../web/src/dashboard'
import type { HistoryItem } from '../../web/src/api'

const item = (metaId: string, day: string): HistoryItem => ({
  metaId,
  type: 'movie',
  name: metaId,
  poster: null,
  background: null,
  rating: null,
  episodeStillUrl: null,
  episodeRating: null,
  season: null,
  episode: null,
  episodeTitle: null,
  positionMs: 0,
  durationMs: 0,
  progress: 0,
  state: 'in_progress',
  updatedAt: `${day}T10:00:00.000Z`,
  day,
})

describe('dashboard presentation helpers', () => {
  it('uses episode stills for series and keeps movie artwork for movies', () => {
    const movie = {
      ...item('movie', '2026-11-20'),
      poster: 'movie-poster.jpg',
      background: 'movie-background.jpg',
      episodeStillUrl: 'episode-still.jpg',
    }
    const series = {
      ...item('series', '2026-11-20'),
      type: 'series' as const,
      poster: 'series-poster.jpg',
      background: 'series-background.jpg',
      episodeStillUrl: 'episode-still.jpg',
    }
    const airingSeries = {
      ...series,
      nextEpisode: {
        season: 2,
        episode: 5,
        title: 'Upcoming episode',
        airDate: '2026-12-08',
        stillUrl: 'upcoming-episode-still.jpg',
      },
    }

    expect(historyArtwork(movie)).toBe('movie-background.jpg')
    expect(historyArtwork(series)).toBe('episode-still.jpg')
    expect(historyArtwork(airingSeries)).toBe('upcoming-episode-still.jpg')
    expect(historyArtwork({ ...airingSeries, nextEpisode: { ...airingSeries.nextEpisode, stillUrl: null } }))
      .toBe('series-background.jpg')
    expect(historyArtwork({ ...series, episodeStillUrl: null })).toBe('series-background.jpg')
    expect(historyPoster(movie)).toBe('movie-poster.jpg')
    expect(historyPoster(series)).toBe('series-poster.jpg')
    expect(historyPoster({ ...series, background: null, episodeStillUrl: null })).toBeNull()
    expect(historyPoster({ ...movie, poster: null })).toBeNull()
    expect(recentActivityArtwork(series)).toBe('series-poster.jpg')
    expect(recentActivityArtwork(movie)).toBe('movie-poster.jpg')
    expect(recentActivityArtwork({ ...series, poster: null })).toBe('series-background.jpg')
    expect(recentActivityArtwork({ ...movie, poster: null })).toBe('movie-background.jpg')
  })

  it('formats upcoming episode air dates as local calendar-day countdowns', () => {
    expect(formatAirCountdown('2026-12-01', '2026-12-01')).toBe('Airs today')
    expect(formatAirCountdown('2026-12-02', '2026-12-01')).toBe('Airs in 1 day')
    expect(formatAirCountdown('2026-12-04', '2026-12-01')).toBe('Airs in 3 days')
    expect(formatAirCountdown('2026-11-30', '2026-12-01')).toBeNull()
    expect(formatAirCountdown(null, '2026-12-01')).toBeNull()
    expect(formatAirCountdown('2026-02-30', '2026-03-01')).toBeNull()
  })

  it('mengubah rasio tontonan menjadi persen dengan batas 0–100', () => {
    expect(progressPercent(1, 4)).toBe(25)
    expect(progressPercent(-1, 4)).toBe(0)
    expect(progressPercent(8, 4)).toBe(100)
    expect(progressPercent(1, 0)).toBe(0)
  })

  it('menyusun nomor halaman dengan elipsis di sekitar halaman aktif', () => {
    expect(paginationPages(1, 5)).toEqual([1, 2, 3, 4, 5])
    expect(paginationPages(1, 10)).toEqual([1, 2, 3, 4, 5, null, 10])
    expect(paginationPages(5, 10)).toEqual([1, null, 4, 5, 6, null, 10])
    expect(paginationPages(10, 10)).toEqual([1, null, 6, 7, 8, 9, 10])
  })

  it('memformat rating TMDB satu desimal dan menolak nilai tidak valid', () => {
    expect(formatRating(8.26)).toBe('8.3')
    expect(formatRating(10)).toBe('10.0')
    for (const value of [0, -1, 11, Number.NaN, null, undefined]) {
      expect(formatRating(value)).toBeNull()
    }
  })

  it('memformat waktu terakhir ditonton', () => {
    const now = new Date('2026-11-20T12:00:00.000Z')
    expect(formatTimeAgo('2026-11-20T11:59:30.000Z', now)).toBe('Just now')
    expect(formatTimeAgo('2026-11-20T11:55:00.000Z', now)).toBe('5 minutes ago')
    expect(formatTimeAgo('2026-11-20T10:00:00.000Z', now)).toBe('2 hours ago')
    expect(formatTimeAgo('2026-11-19T12:00:00.000Z', now)).toBe('1 day ago')
  })

  it('memberi label hari ini, kemarin, atau tanggal lokal Indonesia', () => {
    expect(formatDayLabel('2026-11-20', '2026-11-20')).toBe('Today')
    expect(formatDayLabel('2026-11-19', '2026-11-20')).toBe('Yesterday')
    expect(formatDayLabel('2026-11-18', '2026-11-20')).toContain('18')
  })

  it('mengelompokkan history sesuai urutan hari yang datang dari API', () => {
    const groups = groupHistoryByDay([
      item('movie-new', '2026-11-20'),
      item('series-old', '2026-11-19'),
      item('movie-old', '2026-11-19'),
    ])

    expect(groups.map((group) => [group.day, group.items.map((entry) => entry.metaId)])).toEqual([
      ['2026-11-20', ['movie-new']],
      ['2026-11-19', ['series-old', 'movie-old']],
    ])
  })

  it('membedakan belum ada riwayat dari tidak ada yang perlu dilanjutkan', () => {
    expect(continueEmptyState(true, 0, 0)).toBe('loading')
    expect(continueEmptyState(false, 2, 3)).toBe('list')
    expect(continueEmptyState(false, 0, 0)).toBe('no-history')
    expect(continueEmptyState(false, 0, 5)).toBe('nothing-to-continue')
  })

  it('mengelompokkan episode ke tab season berurutan', () => {
    const groups = groupEpisodesBySeason([
      { id: 's2e1', season: 2, episode: 1 },
      { id: 's1e2', season: 1, episode: 2 },
      { id: 's1e1', season: 1, episode: 1 },
      { id: 'special', season: 0, episode: 1 },
      { id: 'other', season: null, episode: 1 },
    ])

    expect(groups.map((group) => [
      group.key,
      group.label,
      group.episodes.map((episode) => episode.id),
    ])).toEqual([
      ['season:0', 'Specials', ['special']],
      ['season:1', 'Season 1', ['s1e1', 's1e2']],
      ['season:2', 'Season 2', ['s2e1']],
      ['unknown', 'Other', ['other']],
    ])
  })

  it('memilih tab season dari progress terbaru atau season pertama', () => {
    const groups = groupEpisodesBySeason([
      { season: 1, episode: 1, state: 'in_progress' as const, progress: 0, updatedAt: '2026-11-20T12:00:00.000Z' },
      { season: 2, episode: 1, state: 'in_progress' as const, progress: 0.4, updatedAt: '2026-11-20T10:00:00.000Z' },
      { season: 3, episode: 1, state: 'in_progress' as const, progress: 0.2, updatedAt: '2026-11-20T11:00:00.000Z' },
    ])

    expect(defaultSeasonKey(groups)).toBe('season:3')
    expect(defaultSeasonKey(groupEpisodesBySeason([
      { season: 2, episode: 1, state: 'in_progress' as const, progress: 0 },
    ]))).toBe('season:2')
    expect(defaultSeasonKey([])).toBeNull()
  })
})
