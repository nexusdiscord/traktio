import type { Logger } from '../logger'
import type { MetaInfo, MetaVideo, NextEpisode } from './types'

const IMDB_ID = /^tt\d+$/
const TMDB_API = 'https://api.themoviedb.org/3'
const TMDB_IMAGE = 'https://image.tmdb.org/t/p'
const REQUEST_TIMEOUT_MS = 8_000
const SEASON_CONCURRENCY = 4

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function integer(value: unknown, minimum = 0): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
    ? value
    : null
}

function validAirDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? value
    : null
}

function imageUrl(value: unknown, size: 'w500' | 'w780' | 'w1280' = 'w780'): string | null {
  if (typeof value !== 'string' || !/^\/[A-Za-z0-9._/-]+$/.test(value)) return null
  return `${TMDB_IMAGE}/${size}${value}`
}

function rating(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10) return null
  return Math.round(value * 10) / 10
}

function nextEpisode(value: unknown): NextEpisode | null {
  if (!isRecord(value)) return null
  const season = integer(value.season_number)
  const episode = integer(value.episode_number, 1)
  const airDate = validAirDate(value.air_date)
  if (season === null || episode === null || !airDate) return null
  return {
    season,
    episode,
    title: typeof value.name === 'string' ? value.name : null,
    airDate,
    stillUrl: imageUrl(value.still_path),
  }
}

function apiUrl(path: string, apiKey: string): URL {
  const url = new URL(`${TMDB_API}${path}`)
  url.searchParams.set('api_key', apiKey)
  url.searchParams.set('language', 'en-US')
  return url
}

interface FetchJsonResult {
  data: unknown | null
  permanentFailure: boolean
}

function isPermanentFailureStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

async function fetchJson(
  url: URL,
  signal: AbortSignal,
  metaId: string,
  logger?: Logger,
): Promise<FetchJsonResult> {
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) {
      logger?.warn('TMDB metadata lookup failed', { metaId, status: response.status, path: url.pathname })
      return { data: null, permanentFailure: isPermanentFailureStatus(response.status) }
    }
    return { data: await response.json() as unknown, permanentFailure: false }
  } catch {
    logger?.warn('TMDB metadata lookup failed', {
      metaId,
      reason: signal.aborted ? 'aborted' : 'network or invalid response',
    })
    return { data: null, permanentFailure: false }
  }
}

function getSeasonNumbers(videos: MetaVideo[] | null, tmdbSeasons: unknown): number[] {
  const seasons = new Set((videos ?? [])
    .map((video) => video.season)
    .filter((season): season is number => season !== null && Number.isSafeInteger(season) && season >= 0))
  if (Array.isArray(tmdbSeasons)) {
    for (const season of tmdbSeasons) {
      if (!isRecord(season)) continue
      const seasonNumber = integer(season.season_number)
      if (seasonNumber !== null) seasons.add(seasonNumber)
    }
  }
  return [...seasons].sort((a, b) => a - b)
}

export async function enrichSeriesWithTmdb(
  meta: MetaInfo,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<MetaInfo> {
  if (meta.type !== 'series' || !IMDB_ID.test(meta.metaId) || !apiKey.trim() || signal.aborted) {
    return meta
  }

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const findUrl = apiUrl(`/find/${encodeURIComponent(meta.metaId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const lookupResult = await fetchJson(
      findUrl,
      controller.signal,
      meta.metaId,
      logger,
    )
    const lookup = lookupResult.data
    if (!isRecord(lookup) || !Array.isArray(lookup.tv_results)) {
      return lookupResult.permanentFailure
        ? { ...meta, tmdbCheckedAt: new Date().toISOString() }
        : meta
    }
    const tvId = isRecord(lookup.tv_results[0]) ? integer(lookup.tv_results[0].id, 1) : null
    if (tvId === null) return { ...meta, tmdbCheckedAt: new Date().toISOString() }

    const detailsResult = await fetchJson(apiUrl(`/tv/${tvId}`, apiKey), controller.signal, meta.metaId, logger)
    const details = detailsResult.data
    if (!isRecord(details)) {
      return detailsResult.permanentFailure
        ? { ...meta, tmdbCheckedAt: new Date().toISOString() }
        : meta
    }

    const tmdbVideosByEpisode = new Map<string, MetaVideo>()
    const seasons = getSeasonNumbers(meta.videos, details.seasons)
    let nextSeason = 0
    const loadSeason = async () => {
      while (nextSeason < seasons.length) {
        const season = seasons[nextSeason++]
        const seasonResult = await fetchJson(
          apiUrl(`/tv/${tvId}/season/${season}`, apiKey),
          controller.signal,
          meta.metaId,
          logger,
        )
        const seasonBody = seasonResult.data
        if (!isRecord(seasonBody) || !Array.isArray(seasonBody.episodes)) continue
        for (const entry of seasonBody.episodes) {
          if (!isRecord(entry)) continue
          const entrySeason = integer(entry.season_number)
          const episode = integer(entry.episode_number, 1)
          if (entrySeason === null || episode === null) continue
          const stillUrl = imageUrl(entry.still_path)
          const episodeRating = rating(entry.vote_average)
          tmdbVideosByEpisode.set(`${entrySeason}:${episode}`, {
            id: `${meta.metaId}:${entrySeason}:${episode}`,
            title: typeof entry.name === 'string' ? entry.name : `Episode ${episode}`,
            season: entrySeason,
            episode,
            ...(stillUrl ? { stillUrl } : {}),
            ...(episodeRating !== null ? { rating: episodeRating } : {}),
          })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(SEASON_CONCURRENCY, seasons.length) }, loadSeason))

    const videos = [...(meta.videos ?? [])]
    const videoIndexByEpisode = new Map<string, number>()
    videos.forEach((video, index) => {
      if (video.season !== null && video.episode !== null) {
        videoIndexByEpisode.set(`${video.season}:${video.episode}`, index)
      }
    })
    for (const [episodeKey, tmdbVideo] of tmdbVideosByEpisode) {
      const existingIndex = videoIndexByEpisode.get(episodeKey)
      if (existingIndex === undefined) {
        videoIndexByEpisode.set(episodeKey, videos.length)
        videos.push(tmdbVideo)
      } else {
        const existing = videos[existingIndex]
        if ((!existing.stillUrl && tmdbVideo.stillUrl) || (existing.rating == null && tmdbVideo.rating != null)) {
          videos[existingIndex] = {
            ...existing,
            ...(!existing.stillUrl && tmdbVideo.stillUrl ? { stillUrl: tmdbVideo.stillUrl } : {}),
            ...(existing.rating == null && tmdbVideo.rating != null ? { rating: tmdbVideo.rating } : {}),
          }
        }
      }
    }

    const seriesRating = rating(details.vote_average)
    return {
      ...meta,
      videos: videos.length > 0 ? videos : null,
      nextEpisode: nextEpisode(details.next_episode_to_air),
      ...(seriesRating !== null ? { rating: seriesRating } : {}),
      tmdbCheckedAt: new Date().toISOString(),
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export async function enrichMovieWithTmdb(
  meta: MetaInfo,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<MetaInfo> {
  if (meta.type !== 'movie' || !IMDB_ID.test(meta.metaId) || !apiKey.trim() || signal.aborted) {
    return meta
  }

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const findUrl = apiUrl(`/find/${encodeURIComponent(meta.metaId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const lookupResult = await fetchJson(findUrl, controller.signal, meta.metaId, logger)
    const lookup = lookupResult.data
    if (!isRecord(lookup) || !Array.isArray(lookup.movie_results)) {
      return lookupResult.permanentFailure
        ? { ...meta, tmdbCheckedAt: new Date().toISOString() }
        : meta
    }
    const movie = lookup.movie_results.find(isRecord)
    if (!movie) return { ...meta, tmdbCheckedAt: new Date().toISOString() }

    const movieRating = rating(movie.vote_average)
    return {
      ...meta,
      poster: meta.poster ?? imageUrl(movie.poster_path, 'w500'),
      background: meta.background ?? imageUrl(movie.backdrop_path, 'w1280'),
      ...(movieRating !== null ? { rating: movieRating } : {}),
      tmdbCheckedAt: new Date().toISOString(),
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
