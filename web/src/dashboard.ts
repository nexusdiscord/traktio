import type { HistoryItem, ItemScores, SeriesStatus } from './api'

export interface HistoryGroup {
  day: string
  items: HistoryItem[]
}

export function historyArtwork(item: HistoryItem): string | null {
  const episodeStill = item.type !== 'series'
    ? null
    : item.nextEpisode
      ? item.nextEpisode.stillUrl
      : item.episodeStillUrl
  return episodeStill || item.background || item.poster
}

export function historyPoster(item: HistoryItem): string | null {
  return item.poster && item.poster !== historyArtwork(item) ? item.poster : null
}

export function recentActivityArtwork(item: HistoryItem): string | null {
  return item.poster || item.background
}

export const seriesStatusLabels: Record<SeriesStatus, string> = {
  ongoing: 'Ongoing',
  in_production: 'In production',
  post_production: 'Post production',
  planned: 'Planned',
  pilot: 'Pilot',
  ended: 'Ended',
  discontinued: 'Discontinued',
}

export function formatSeriesStatus(status: SeriesStatus | null | undefined): string | null {
  if (!status) return null
  return seriesStatusLabels[status] ?? null
}

export function formatRating(rating: number | null | undefined): string | null {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0 || rating > 10) return null
  return (Math.round(rating * 10) / 10).toFixed(1)
}

export interface ScoreDisplay {
  key: keyof ItemScores
  label: string
  logo: string
  value: string
  ariaLabel: string
}

const providerLogos: Record<keyof ItemScores, string> = {
  imdb: '/logos/imdb.svg',
  tmdb: '/logos/tmdb.svg',
  rottenTomatoes: '/logos/rt-fresh.svg',
  metacritic: '/logos/metacritic.svg',
  trakt: '/logos/trakt.svg',
  letterboxd: '/logos/letterboxd.svg',
}

function formatHundredPoint(score: number | null | undefined): string | null {
  if (typeof score !== 'number' || !Number.isFinite(score) || score <= 0 || score > 100) return null
  return String(Math.round(score))
}

export function formatScores(
  scores?: ItemScores | null,
  fallbackRating?: number | null,
): ScoreDisplay[] {
  const entries: ScoreDisplay[] = []
  const addTenPoint = (key: keyof ItemScores, label: string, value: number | null | undefined) => {
    const formatted = formatRating(value)
    if (!formatted) return
    entries.push({
      key,
      label,
      logo: providerLogos[key],
      value: formatted,
      ariaLabel: `${label} rating ${formatted} out of 10`,
    })
  }

  addTenPoint('imdb', 'IMDb', scores?.imdb)
  addTenPoint('tmdb', 'TMDB', scores?.tmdb ?? fallbackRating)

  const tomatoScore = formatHundredPoint(scores?.rottenTomatoes)
  if (tomatoScore) {
    const fresh = Number(tomatoScore) >= 60
    entries.push({
      key: 'rottenTomatoes',
      label: 'Rotten Tomatoes',
      logo: fresh ? '/logos/rt-fresh.svg' : '/logos/rt-rotten.svg',
      value: `${tomatoScore}%`,
      ariaLabel: `Rotten Tomatoes ${tomatoScore}%${fresh ? ' Fresh' : ' Rotten'}`,
    })
  }

  const metacritic = formatHundredPoint(scores?.metacritic)
  if (metacritic) {
    entries.push({
      key: 'metacritic',
      label: 'Metacritic',
      logo: providerLogos.metacritic,
      value: metacritic,
      ariaLabel: `Metacritic ${metacritic} out of 100`,
    })
  }

  addTenPoint('trakt', 'Trakt', scores?.trakt)
  addTenPoint('letterboxd', 'Letterboxd', scores?.letterboxd)
  return entries
}

export function progressPercent(positionMs: number, durationMs: number): number {
  if (durationMs <= 0) return 0
  return Math.round(Math.min(100, Math.max(0, (positionMs / durationMs) * 100)))
}

export function scrollRailState(scrollLeft: number, clientWidth: number, scrollWidth: number) {
  const maxScroll = Math.max(0, scrollWidth - clientWidth)
  return {
    canLeft: maxScroll > 1 && scrollLeft > 1,
    canRight: maxScroll > 1 && scrollLeft < maxScroll - 1,
  }
}

function dateOnlyMillis(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.getTime()
}

export function formatAirCountdown(airDate: string | null, today: string): string | null {
  if (!airDate) return null
  const airMillis = dateOnlyMillis(airDate)
  const todayMillis = dateOnlyMillis(today)
  if (airMillis === null || todayMillis === null || airMillis < todayMillis) return null
  const days = Math.floor((airMillis - todayMillis) / 86_400_000)
  if (days === 0) return 'Airs today'
  return `Airs in ${days} day${days === 1 ? '' : 's'}`
}

export function formatTimeAgo(iso: string, now = new Date()): string {
  const elapsed = Math.max(0, now.getTime() - new Date(iso).getTime())
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
}

function previousDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 1, date - 1))
  return previous.toISOString().slice(0, 10)
}

export function formatDayLabel(day: string, today: string): string {
  if (day === today) return 'Today'
  if (day === previousDay(today)) return 'Yesterday'
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-US', {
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

export function paginationPages(current: number, total: number): Array<number | null> {
  if (total <= 0) return []
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  if (current <= 4) return [1, 2, 3, 4, 5, null, total]
  if (current >= total - 3) return [1, null, total - 4, total - 3, total - 2, total - 1, total]
  return [1, null, current - 1, current, current + 1, null, total]
}

export type ContinueEmptyState = 'loading' | 'no-history' | 'nothing-to-continue' | 'list'

export interface SeasonEpisode {
  season: number | null
  episode?: number | null
  state?: 'in_progress' | 'watched'
  progress?: number
  updatedAt?: string
}

export interface SeasonGroup<T extends SeasonEpisode = SeasonEpisode> {
  key: string
  season: number | null
  label: string
  episodes: T[]
}

export function groupEpisodesBySeason<T extends SeasonEpisode>(episodes: T[]): SeasonGroup<T>[] {
  const groups = new Map<string, SeasonGroup<T>>()
  for (const episode of episodes) {
    const key = episode.season === null ? 'unknown' : `season:${episode.season}`
    let group = groups.get(key)
    if (!group) {
      const label = episode.season === null
        ? 'Other'
        : episode.season === 0 ? 'Specials' : `Season ${episode.season}`
      group = { key, season: episode.season, label, episodes: [] }
      groups.set(key, group)
    }
    group.episodes.push(episode)
  }
  const seasonRank = (season: number | null) => season === null ? 1 : season === 0 ? 2 : 0
  const compareSeasons = (a: number | null, b: number | null) => {
    const rankDiff = seasonRank(a) - seasonRank(b)
    if (rankDiff !== 0) return rankDiff
    if (a === null || b === null) return 0
    return a - b
  }
  const episodeOrder = (episode: number | null | undefined) => episode ?? Number.POSITIVE_INFINITY
  return Array.from(groups.values())
    .sort((a, b) => compareSeasons(a.season, b.season))
    .map((group) => ({
      ...group,
      episodes: [...group.episodes].sort((a, b) => episodeOrder(a.episode) - episodeOrder(b.episode)),
    }))
}

export function defaultSeasonKey<T extends SeasonEpisode>(groups: SeasonGroup<T>[]): string | null {
  let selected: { key: string; updatedAt: string } | null = null
  for (const group of groups) {
    for (const episode of group.episodes) {
      const active = episode.state === 'watched' ||
        (episode.state === 'in_progress' && (episode.progress ?? 0) > 0)
      if (!active) continue
      const updatedAt = episode.updatedAt ?? ''
      if (!selected || updatedAt > selected.updatedAt) selected = { key: group.key, updatedAt }
    }
  }
  return selected?.key ?? groups[0]?.key ?? null
}

/** The explicitly selected season when it exists, otherwise the default one. */
export function resolveActiveSeason<T extends SeasonEpisode>(
  groups: SeasonGroup<T>[],
  selectedKey: string | null,
): SeasonGroup<T> | null {
  return groups.find((group) => group.key === selectedKey)
    ?? groups.find((group) => group.key === defaultSeasonKey(groups))
    ?? groups[0]
    ?? null
}

/**
 * "No watch history" and "nothing to continue" are different states: a user
 * can have watched things with nothing left mid-progress.
 */
export function continueEmptyState(loading: boolean, continueCount: number, recentCount: number): ContinueEmptyState {
  if (loading) return 'loading'
  if (continueCount > 0) return 'list'
  return recentCount > 0 ? 'nothing-to-continue' : 'no-history'
}


export function formatAirDate(value: string | null | undefined): string | null {
  if (!value) return null
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}
