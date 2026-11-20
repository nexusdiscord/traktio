import type { MediaType, MetaInfo, MetaVideo } from './types'

interface CinemetaVideo {
  id?: unknown
  title?: unknown
  season?: unknown
  episode?: unknown
}

interface CinemetaMeta {
  id?: unknown
  name?: unknown
  poster?: unknown
  background?: unknown
  releaseInfo?: unknown
  videos?: unknown
}

interface CinemetaResponse {
  meta?: CinemetaMeta
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function mapVideos(value: unknown): MetaVideo[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  return value.flatMap((entry: CinemetaVideo) => {
    if (typeof entry?.id !== 'string' || typeof entry.title !== 'string') {
      return []
    }

    const season = Number(entry.season)
    const episode = Number(entry.episode)
    return [{
      id: entry.id,
      title: entry.title,
      season: Number.isInteger(season) ? season : 0,
      episode: Number.isInteger(episode) ? episode : 0,
    }]
  })
}

export async function fetchCinemeta(
  type: MediaType,
  metaId: string,
  signal: AbortSignal,
): Promise<MetaInfo | null> {
  if (!metaId.startsWith('tt')) {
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

    return {
      metaId,
      type,
      name: nullableString(meta.name) ?? metaId,
      poster: nullableString(meta.poster),
      background: nullableString(meta.background),
      releaseInfo: nullableString(meta.releaseInfo),
      videos: mapVideos(meta.videos),
      fetchedAt: new Date().toISOString(),
    }
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
