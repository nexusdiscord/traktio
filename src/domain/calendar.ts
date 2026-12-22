import type { FollowedSeriesRecord } from '../db/calendar'
import type { CachedMeta, NextEpisode, SeriesStatus } from '../metadata/types'

export interface CalendarSeries {
  metaId: string
  name: string
  poster: string | null
  background: string | null
  status: SeriesStatus | null
  nextEpisode: NextEpisode | null
  watchedEpisodes: number
  completed: boolean
}

export interface CalendarEpisode {
  date: string
  metaId: string
  seriesName: string
  poster: string | null
  season: number
  episode: number
  title: string | null
  stillUrl: string | null
}

export interface CalendarPayload {
  today: string
  month: string
  series: CalendarSeries[]
  episodes: CalendarEpisode[]
}

const AIR_DATE = /^\d{4}-\d{2}-\d{2}$/

function inMonth(value: string | null | undefined, month: string): value is string {
  return typeof value === 'string' && AIR_DATE.test(value) && value.startsWith(`${month}-`)
}

function episodeKey(metaId: string, season: number, episode: number): string {
  return `${metaId}:${season}:${episode}`
}

function validSeason(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function validEpisode(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
}

export function buildCalendarPayload(
  month: string,
  today: string,
  followed: FollowedSeriesRecord[],
  items: Map<string, CachedMeta | null>,
  completedMetaIds: ReadonlySet<string>,
): CalendarPayload {
  const series: CalendarSeries[] = []
  const episodesByKey = new Map<string, CalendarEpisode>()

  for (const followedSeries of followed) {
    const item = items.get(followedSeries.metaId) ?? null
    const name = item?.name ?? followedSeries.metaId
    const poster = item?.poster ?? null
    series.push({
      metaId: followedSeries.metaId,
      name,
      poster,
      background: item?.background ?? null,
      status: item?.details?.status ?? null,
      nextEpisode: item?.nextEpisode ?? null,
      watchedEpisodes: followedSeries.watchedEpisodes,
      completed: completedMetaIds.has(followedSeries.metaId),
    })

    for (const video of item?.videos ?? []) {
      if (!validSeason(video.season) || !validEpisode(video.episode)) continue
      if (!inMonth(video.airDate, month)) continue
      const key = episodeKey(followedSeries.metaId, video.season, video.episode)
      episodesByKey.set(key, {
        date: video.airDate,
        metaId: followedSeries.metaId,
        seriesName: name,
        poster,
        season: video.season,
        episode: video.episode,
        title: video.title || null,
        stillUrl: video.stillUrl ?? null,
      })
    }

    const next = item?.nextEpisode
    if (next && validSeason(next.season) && validEpisode(next.episode) && inMonth(next.airDate, month)) {
      const key = episodeKey(followedSeries.metaId, next.season, next.episode)
      const existing = episodesByKey.get(key)
      if (existing) {
        episodesByKey.set(key, {
          ...existing,
          title: existing.title ?? next.title,
          stillUrl: existing.stillUrl ?? next.stillUrl,
        })
      } else {
        episodesByKey.set(key, {
          date: next.airDate,
          metaId: followedSeries.metaId,
          seriesName: name,
          poster,
          season: next.season,
          episode: next.episode,
          title: next.title,
          stillUrl: next.stillUrl,
        })
      }
    }
  }

  const episodes = [...episodesByKey.values()].sort((a, b) =>
    a.date.localeCompare(b.date) ||
    a.seriesName.localeCompare(b.seriesName) ||
    a.season - b.season ||
    a.episode - b.episode ||
    a.metaId.localeCompare(b.metaId))

  return { today, month, series, episodes }
}
