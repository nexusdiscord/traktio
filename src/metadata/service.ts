import type { Database } from '../db/database'
import { getItem, upsertItem } from '../db/items'
import { expandMetaMarks } from '../db/library'
import type { Logger } from '../logger'
import { createLogger } from '../logger'
import type { CachedMeta, MediaType, MetadataService, MetaInfo } from './types'
import { fetchCinemeta } from './cinemeta'
import { enrichWithMdblist } from './mdblist'
import { enrichMovieWithTmdb, enrichSeriesWithTmdb } from './tmdb'

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000

type MetadataFetcher = (
  type: MediaType,
  metaId: string,
  signal: AbortSignal,
) => Promise<MetaInfo | null>

interface MetadataServiceOptions {
  shouldRefreshCached?: (cached: CachedMeta) => boolean | Promise<boolean>
}

interface MetadataFetcherOptions {
  mdblistApiKey?: ApiKeyProvider
}

type ApiKeyProvider = string | undefined | (() => string | undefined | null | Promise<string | undefined | null>)

async function resolveApiKey(apiKey: ApiKeyProvider): Promise<string | undefined> {
  const value = typeof apiKey === 'function' ? await apiKey() : apiKey
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export function createMetadataFetcher(
  apiKey: ApiKeyProvider,
  logger: Logger = createLogger(),
  options: MetadataFetcherOptions = {},
): MetadataFetcher {
  return async (type, metaId, signal) => {
    const metadata = await fetchCinemeta(type, metaId, signal)
    if (!metadata) return metadata
    const tmdbKey = await resolveApiKey(apiKey)
    let enriched = metadata
    if (tmdbKey) {
      enriched = type === 'series'
        ? await enrichSeriesWithTmdb(metadata, tmdbKey, signal, logger)
        : await enrichMovieWithTmdb(metadata, tmdbKey, signal, logger)
    }
    const mdblistKey = await resolveApiKey(options.mdblistApiKey)
    if (mdblistKey) {
      enriched = await enrichWithMdblist(enriched, mdblistKey, signal, logger)
    }
    return enriched
  }
}

function preserveCachedEnrichment(fetched: MetaInfo, cached: CachedMeta | null): MetaInfo {
  if (!cached) return fetched
  const cachedById = new Map((cached.videos ?? []).map((video) => [video.id, video]))
  const videos = fetched.videos?.map((video) => {
    const cachedVideo = cachedById.get(video.id)
    if ((video.stillUrl || !cachedVideo?.stillUrl)
      && (video.rating != null || cachedVideo?.rating == null)
      && (video.overview || !cachedVideo?.overview)
      && (video.imdbRating != null || cachedVideo?.imdbRating == null)) return video
    return {
      ...video,
      ...(!video.stillUrl && cachedVideo?.stillUrl ? { stillUrl: cachedVideo.stillUrl } : {}),
      ...(video.rating == null && cachedVideo?.rating != null ? { rating: cachedVideo.rating } : {}),
      ...(video.overview == null && cachedVideo?.overview ? { overview: cachedVideo.overview } : {}),
      ...(video.imdbRating == null && cachedVideo?.imdbRating != null ? { imdbRating: cachedVideo.imdbRating } : {}),
    }
  }) ?? fetched.videos
  const mergedScores = cached.scores || fetched.scores
    ? { ...(cached.scores ?? {}), ...(fetched.scores ?? {}) }
    : null
  const scores = mergedScores && Object.keys(mergedScores).length > 0 ? mergedScores : undefined

  return {
    ...fetched,
    videos,
    ...(scores ? { scores } : {}),
    ...(fetched.nextEpisode === undefined && cached.nextEpisode !== undefined
      ? { nextEpisode: cached.nextEpisode }
      : {}),
    ...(fetched.tmdbCheckedAt === undefined && cached.tmdbCheckedAt !== undefined
      ? { tmdbCheckedAt: cached.tmdbCheckedAt }
      : {}),
    ...(fetched.mdblistCheckedAt === undefined && cached.mdblistCheckedAt !== undefined
      ? { mdblistCheckedAt: cached.mdblistCheckedAt }
      : {}),
    ...(fetched.rating == null && cached.rating != null
      ? { rating: cached.rating }
      : {}),
    ...(fetched.details == null && cached.details != null
      ? { details: cached.details }
      : {}),
  }
}

export function createMetadataService(
  db: Database,
  fetcher: MetadataFetcher = fetchCinemeta,
  logger: Logger = createLogger(),
  options: MetadataServiceOptions = {},
): MetadataService {
  async function getCached(metaId: string): Promise<CachedMeta | null> {
    return getItem(db, metaId)
  }

  async function ensure(type: MediaType, metaId: string): Promise<MetaInfo | null> {
    const cached = await getCached(metaId)
    const fetchedAt = cached ? Date.parse(cached.fetchedAt) : Number.NaN
    if (cached && Date.now() - fetchedAt < CACHE_TTL_MS && !await options.shouldRefreshCached?.(cached)) {
      return cached
    }

    const controller = new AbortController()
    try {
      const fetched = await fetcher(type, metaId, controller.signal)
      if (!fetched) {
        if (metaId.startsWith('tt')) {
          logger.warn('Cinemeta metadata lookup failed', { type, metaId })
        }
        return cached
      }
      const enriched = preserveCachedEnrichment(fetched, cached)
      await upsertItem(db, enriched)
      if (enriched.videos && enriched.videos.length > 0) {
        await expandMetaMarks(db, enriched.metaId, enriched.videos, enriched.fetchedAt)
      }
      return enriched
    } catch (error) {
      logger.warn('Cinemeta metadata lookup failed', {
        type,
        metaId,
        error: error instanceof Error ? error.message : String(error),
      })
      return cached
    }
  }

  return { ensure, getCached }
}

export function enrichInBackground(
  metadata: MetadataService,
  type: MediaType,
  metaId: string,
): Promise<void> {
  return metadata.ensure(type, metaId).then(() => undefined).catch(() => undefined)
}
