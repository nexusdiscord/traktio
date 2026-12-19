import type { CalendarEpisode, NextEpisode } from './api'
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
