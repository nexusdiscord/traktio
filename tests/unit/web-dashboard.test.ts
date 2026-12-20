import { describe, expect, it } from 'bun:test'
import {
  continueEmptyState,
  defaultSeasonKey,
  groupEpisodesBySeason,
  resolveActiveSeason,
  historyArtwork,
  historyPoster,
  recentActivityArtwork,
  formatDayLabel,
  formatAirDate,
  formatAirCountdown,
  formatTimeAgo,
  formatRating,
  formatScores,
  formatSeriesStatus,
  groupHistoryByDay,
  paginationPages,
  progressPercent,
  scrollRailState,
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

  it('memberi label status series untuk badge detail', () => {
    expect(formatSeriesStatus('ongoing')).toBe('Ongoing')
    expect(formatSeriesStatus('discontinued')).toBe('Discontinued')
    expect(formatSeriesStatus('ended')).toBe('Ended')
    expect(formatSeriesStatus('in_production')).toBe('In production')
    expect(formatSeriesStatus(null)).toBeNull()
    expect(formatSeriesStatus(undefined)).toBeNull()
  })

  it('menyusun semua skor info utama dengan label dan format masing-masing', () => {
    const scores = formatScores({
      imdb: 8.1,
      tmdb: 7.6,
      rottenTomatoes: 97,
      metacritic: 87,
      trakt: 7.8,
      letterboxd: 8,
    })

    expect(scores.map((entry) => [entry.label, entry.value])).toEqual([
      ['IMDb', '8.1'],
      ['TMDB', '7.6'],
      ['Rotten Tomatoes', '97%'],
      ['Metacritic', '87'],
      ['Trakt', '7.8'],
      ['Letterboxd', '8.0'],
    ])
    expect(scores[0].ariaLabel).toBe('IMDb rating 8.1 out of 10')
    expect(scores[2].ariaLabel).toBe('Rotten Tomatoes 97% Fresh')
  })

  it('memilih ikon Rotten Tomatoes sesuai status fresh atau rotten', () => {
    const fresh = formatScores({ rottenTomatoes: 60 })[0]
    const rotten = formatScores({ rottenTomatoes: 59 })[0]

    expect(fresh).toMatchObject({
      logo: '/logos/rt-fresh.svg',
      ariaLabel: 'Rotten Tomatoes 60% Fresh',
    })
    expect(rotten).toMatchObject({
      logo: '/logos/rt-rotten.svg',
      ariaLabel: 'Rotten Tomatoes 59% Rotten',
    })
  })

  it('memakai rating TMDB cadangan dan menolak skor tidak valid', () => {
    expect(formatScores(null, 8.26).map((entry) => [entry.label, entry.value])).toEqual([['TMDB', '8.3']])
    expect(formatScores({ imdb: 0, tmdb: 11, rottenTomatoes: -5, metacritic: 150 })).toEqual([])
    expect(formatScores(undefined, null)).toEqual([])
  })

  it('menentukan tombol panah kiri dan kanan pada baris yang bisa digeser', () => {
    expect(scrollRailState(0, 400, 600)).toEqual({ canLeft: false, canRight: true })
    expect(scrollRailState(100, 400, 600)).toEqual({ canLeft: true, canRight: true })
    expect(scrollRailState(200, 400, 600)).toEqual({ canLeft: true, canRight: false })
    expect(scrollRailState(0, 400, 400)).toEqual({ canLeft: false, canRight: false })
    expect(scrollRailState(0, 400, 401)).toEqual({ canLeft: false, canRight: false })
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

  it('mengelompokkan episode ke tab season dengan Season 1 pertama dan Specials terakhir', () => {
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
      ['season:1', 'Season 1', ['s1e1', 's1e2']],
      ['season:2', 'Season 2', ['s2e1']],
      ['unknown', 'Other', ['other']],
      ['season:0', 'Specials', ['special']],
    ])

    expect(groupEpisodesBySeason([
      { id: 'special', season: 0, episode: 1 },
      { id: 's2e1', season: 2, episode: 1 },
    ]).map((group) => group.key)).toEqual(['season:2', 'season:0'])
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

  it('resolveActiveSeason menghormati pilihan lalu fallback ke season default', () => {
    const groups = groupEpisodesBySeason([
      { season: 1, episode: 1 },
      { season: 2, episode: 1, state: 'watched' as const, updatedAt: '2026-11-20T12:00:00.000Z' },
    ])

    expect(resolveActiveSeason(groups, 'season:1')?.key).toBe('season:1')
    expect(resolveActiveSeason(groups, 'season:9')?.key).toBe('season:2')
    expect(resolveActiveSeason(groups, null)?.key).toBe('season:2')
    expect(resolveActiveSeason([], null)).toBeNull()
  })
})

describe('formatAirDate', () => {
  it('memformat tanggal tayang atau null', () => {
    expect(formatAirDate('2026-01-05')).toBe('Jan 5, 2026')
    expect(formatAirDate(null)).toBeNull()
    expect(formatAirDate('')).toBeNull()
    expect(formatAirDate('bukan-tanggal')).toBeNull()
  })
})
