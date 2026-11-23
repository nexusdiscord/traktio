import type { HistoryItem } from './api'

export interface HistoryGroup {
  day: string
  items: HistoryItem[]
}

export function progressPercent(positionMs: number, durationMs: number): number {
  if (durationMs <= 0) return 0
  return Math.round(Math.min(100, Math.max(0, (positionMs / durationMs) * 100)))
}

export function formatTimeAgo(iso: string, now = new Date()): string {
  const elapsed = Math.max(0, now.getTime() - new Date(iso).getTime())
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 1) return 'Baru saja'
  if (minutes < 60) return `${minutes} menit lalu`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} jam lalu`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} hari lalu`
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

function previousDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 1, date - 1))
  return previous.toISOString().slice(0, 10)
}

export function formatDayLabel(day: string, today: string): string {
  if (day === today) return 'Hari ini'
  if (day === previousDay(today)) return 'Kemarin'
  return new Date(`${day}T12:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function groupHistoryByDay(items: HistoryItem[]): HistoryGroup[] {
  const groups = new Map<string, HistoryItem[]>()
  for (const item of items) {
    const group = groups.get(item.day)
    if (group) group.push(item)
    else groups.set(item.day, [item])
  }
  return Array.from(groups, ([day, entries]) => ({ day, items: entries }))
}

export type ContinueEmptyState = 'loading' | 'no-history' | 'nothing-to-continue' | 'list'

/**
 * "Belum ada riwayat" and "tidak ada yang perlu dilanjutkan" are different
 * states: a user can have watched things with nothing left mid-progress.
 */
export function continueEmptyState(loading: boolean, continueCount: number, recentCount: number): ContinueEmptyState {
  if (loading) return 'loading'
  if (continueCount > 0) return 'list'
  return recentCount > 0 ? 'nothing-to-continue' : 'no-history'
}

