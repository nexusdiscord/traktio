import { describe, expect, it } from 'vitest'
import {
  continueEmptyState,
  formatDayLabel,
  formatTimeAgo,
  groupHistoryByDay,
  progressPercent,
} from '../../web/src/dashboard'
import type { HistoryItem } from '../../web/src/api'

const item = (metaId: string, day: string): HistoryItem => ({
  metaId,
  type: 'movie',
  name: metaId,
  poster: null,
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
  it('mengubah rasio tontonan menjadi persen dengan batas 0–100', () => {
    expect(progressPercent(1, 4)).toBe(25)
    expect(progressPercent(-1, 4)).toBe(0)
    expect(progressPercent(8, 4)).toBe(100)
    expect(progressPercent(1, 0)).toBe(0)
  })

  it('memformat waktu terakhir ditonton', () => {
    const now = new Date('2026-11-20T12:00:00.000Z')
    expect(formatTimeAgo('2026-11-20T11:59:30.000Z', now)).toBe('Baru saja')
    expect(formatTimeAgo('2026-11-20T11:55:00.000Z', now)).toBe('5 menit lalu')
    expect(formatTimeAgo('2026-11-20T10:00:00.000Z', now)).toBe('2 jam lalu')
    expect(formatTimeAgo('2026-11-19T12:00:00.000Z', now)).toBe('1 hari lalu')
  })

  it('memberi label hari ini, kemarin, atau tanggal lokal Indonesia', () => {
    expect(formatDayLabel('2026-11-20', '2026-11-20')).toBe('Hari ini')
    expect(formatDayLabel('2026-11-19', '2026-11-20')).toBe('Kemarin')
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
})
