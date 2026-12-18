import type { MediaType, MetaInfo, MetaVideo } from './types'

interface CinemetaVideo {
  id?: unknown
  title?: unknown
  season?: unknown
  episode?: unknown
  rating?: unknown
}

interface CinemetaMeta {
  id?: unknown
  name?: unknown
  poster?: unknown
  background?: unknown
  releaseInfo?: unknown
  imdbRating?: unknown
  videos?: unknown
}

interface CinemetaResponse {
  meta?: CinemetaMeta
}

const IMDB_ID = /^tt\d+$/

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

const INTEGER = /^-?\d+$/

function nullableNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : null
  }
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  if (!INTEGER.test(trimmed)) {
    return null
  }
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) ? parsed : null
}

function ratingValue(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : Number.NaN
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10) return null
  return Math.round(parsed * 10) / 10
}

function mapVideos(value: unknown): MetaVideo[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  return value.flatMap((entry: CinemetaVideo) => {
    if (typeof entry?.id !== 'string' || typeof entry.title !== 'string') {
      return []
    }

    const rating = ratingValue(entry.rating)
    return [{
      id: entry.id,
      title: entry.title,
      season: nullableNumber(entry.season),
      episode: nullableNumber(entry.episode),
      ...(rating !== null ? { imdbRating: rating } : {}),
    }]
  })
}

export async function fetchCinemeta(
  type: MediaType,
  metaId: string,
  signal: AbortSignal,
): Promise<MetaInfo | null> {
  if (!IMDB_ID.test(metaId)) {
    return null
  }

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) {
    abort()
  } else {
    signal.addEventListener('abort', abort, { once: true })
  }
  const timeout = setTimeout(() => controller.abort(new Error('Cinemeta request timed out')), 2000)

  try {
    const response = await fetch(
      `https://v3-cinemeta.strem.io/meta/${type}/${encodeURIComponent(metaId)}.json`,
      { signal: controller.signal },
    )
    if (!response.ok) {
      return null
    }

    const body = await response.json() as CinemetaResponse
    const meta = body?.meta
    if (!meta) {
      return null
    }

    const imdbRating = ratingValue(meta.imdbRating)
    return {
      metaId,
      type,
      name: nullableString(meta.name) ?? metaId,
      poster: nullableString(meta.poster),
      background: nullableString(meta.background),
      releaseInfo: nullableString(meta.releaseInfo),
      videos: mapVideos(meta.videos),
      ...(imdbRating !== null ? { scores: { imdb: imdbRating } } : {}),
      fetchedAt: new Date().toISOString(),
    }
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
