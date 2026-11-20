export type MediaType = 'movie' | 'series'
export type ProgressState = 'in_progress' | 'watched'

export interface ProgressRow {
  tokenId: number; videoId: string; metaId: string; type: MediaType
  season: number | null; episode: number | null; episodeTitle: string | null
  positionMs: number; durationMs: number; state: ProgressState; updatedAt: string
}

export interface PlayerInput {
  tokenId: number; videoId: string; type: MediaType
  action: 'start' | 'pause' | 'stop'
  positionMs: number; durationMs: number; now: string
}

export interface ParsedVideoId {
  metaId: string
  season: number | null
  episode: number | null
}

const DIGITS = /^\d+$/
const REWATCH_THRESHOLD = 0.1
const WATCHED_THRESHOLD = 0.9

export function parseVideoId(videoId: string): ParsedVideoId {
  const parts = videoId.split(':')

  if (parts.length >= 3) {
    const seasonPart = parts[parts.length - 2]
    const episodePart = parts[parts.length - 1]

    if (DIGITS.test(seasonPart) && DIGITS.test(episodePart)) {
      return {
        metaId: parts.slice(0, -2).join(':'),
        season: Number(seasonPart),
        episode: Number(episodePart),
      }
    }
  }

  return { metaId: videoId, season: null, episode: null }
}

export function applyPlayerEvent(prev: ProgressRow | null, input: PlayerInput): ProgressRow | null {
  if (!Number.isFinite(input.durationMs) || input.durationMs <= 0) {
    return prev
  }

  const durationMs = input.durationMs
  const position = Math.min(Math.max(0, input.positionMs), durationMs)
  const isRewatch = input.action === 'start' &&
    prev?.state === 'watched' &&
    position < durationMs * REWATCH_THRESHOLD
  const positionMs = isRewatch
    ? position
    : Math.min(durationMs, Math.max(prev?.positionMs ?? 0, position))
  const state: ProgressState = isRewatch
    ? 'in_progress'
    : prev?.state === 'watched'
      ? 'watched'
      : positionMs / durationMs >= WATCHED_THRESHOLD
        ? 'watched'
        : 'in_progress'
  const parsed = parseVideoId(input.videoId)

  return {
    tokenId: input.tokenId,
    videoId: input.videoId,
    metaId: parsed.metaId,
    type: input.type,
    season: parsed.season,
    episode: parsed.episode,
    episodeTitle: prev?.episodeTitle ?? null,
    positionMs,
    durationMs,
    state,
    updatedAt: input.now,
  }
}
