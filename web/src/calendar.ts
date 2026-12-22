import type { CalendarEpisode, CalendarSeries, NextEpisode } from './api'
import { formatAirCountdown } from './dashboard'

export function currentMonth(today: string): string {
  return today.slice(0, 7)
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  const index = year * 12 + (monthNumber - 1) + delta
  const nextYear = Math.floor(index / 12)
  const nextMonth = (index % 12 + 12) % 12 + 1
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`
}

export function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function calendarCells(month: string): Array<string | null> {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return []
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const cells: Array<string | null> = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, '0')}`)
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function groupEpisodesByDate(episodes: CalendarEpisode[]): Record<string, CalendarEpisode[]> {
  const grouped: Record<string, CalendarEpisode[]> = {}
  for (const episode of episodes) {
    const bucket = grouped[episode.date]
    if (bucket) bucket.push(episode)
    else grouped[episode.date] = [episode]
  }
  return grouped
}

export type FollowingGroupStatus = 'ongoing' | 'ended' | 'discontinued'

export interface FollowingGroup {
  status: FollowingGroupStatus
  label: string
  series: CalendarSeries[]
}

const FOLLOWING_GROUPS: Array<{ status: FollowingGroupStatus; label: string }> = [
  { status: 'ongoing', label: 'Ongoing' },
  { status: 'ended', label: 'Ended' },
  { status: 'discontinued', label: 'Discontinued' },
]

export function groupFollowingSeries(series: CalendarSeries[]): FollowingGroup[] {
  const buckets: Record<FollowingGroupStatus, CalendarSeries[]> = {
    ongoing: [],
    ended: [],
    discontinued: [],
  }
  for (const item of series) {
    // Ended and discontinued are their own groups; every other status (including
    // in production, planned, pilot, unknown) stays with active ongoing shows.
    const status: FollowingGroupStatus = item.status === 'ended'
      ? 'ended'
      : item.status === 'discontinued'
        ? 'discontinued'
        : 'ongoing'
    buckets[status].push(item)
  }
  // Ongoing shows air soonest first; shows without a known next episode go last.
  buckets.ongoing.sort((a, b) => {
    const airDateA = a.nextEpisode?.airDate ?? ''
    const airDateB = b.nextEpisode?.airDate ?? ''
    if (airDateA !== airDateB) {
      if (!airDateA) return 1
      if (!airDateB) return -1
      return airDateA < airDateB ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })
  // Finished shows are history: newest release first, unknown years last.
  for (const status of ['ended', 'discontinued'] as const) {
    buckets[status].sort((a, b) => {
      const yearA = a.releaseYear ?? Number.NEGATIVE_INFINITY
      const yearB = b.releaseYear ?? Number.NEGATIVE_INFINITY
      if (yearA !== yearB) return yearB - yearA
      return a.name.localeCompare(b.name)
    })
  }
  return FOLLOWING_GROUPS
    .map((group) => ({ ...group, series: buckets[group.status] }))
    .filter((group) => group.series.length > 0)
}

export function formatNextEpisodeLabel(
  nextEpisode: NextEpisode | null | undefined,
  today: string,
): string | null {
  if (!nextEpisode) return null
  const code = `S${nextEpisode.season}E${nextEpisode.episode}`
  const countdown = formatAirCountdown(nextEpisode.airDate, today)
  if (countdown) return `Next ${code} · ${countdown}`
  const [year, month, day] = nextEpisode.airDate.split('-').map(Number)
  if (!year || !month || !day) return `Next ${code}`
  const formatted = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return `Next ${code} · ${formatted}`
}
