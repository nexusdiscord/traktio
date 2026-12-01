export type MediaType = 'movie' | 'series'
export type ProgressState = 'in_progress' | 'watched'

export interface ProgressRow {
  tokenId: number; videoId: string; metaId: string; type: MediaType
  season: number | null; episode: number | null; episodeTitle: string | null
  positionMs: number; durationMs: number; state: ProgressState; updatedAt: string
  /** Trakt reports playback as a percentage and does not provide a reliable duration. */
  progressPercent?: number | null
}

export interface PendingMark {
  state: 'watched' | 'unwatched'
  updatedAt: string
}

export interface PlayerInput {
  tokenId: number; videoId: string; type: MediaType
  action: 'start' | 'pause' | 'stop'
  positionMs: number; durationMs: number; now: string
  pendingMark?: PendingMark | null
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

/**
 * Applies a pending whole-series mark that has not been expanded into per-episode
 * progress yet. Without this, a player event arriving before metadata resolves
 * would inherit a stale position from a row the mark already superseded.
 */
function applyPendingMark(
  prev: ProgressRow | null,
  mark: PendingMark | null | undefined,
  fallback: { tokenId: number; videoId: string; type: MediaType },
): { prev: ProgressRow | null; rewatchLike: boolean } {
  if (!mark) {
    return { prev, rewatchLike: false }
  }
  if (prev && prev.updatedAt > mark.updatedAt) {
    return { prev, rewatchLike: false }
  }

  if (mark.state === 'watched') {
    const durationMs = prev?.durationMs ?? 0
    const base: ProgressRow = prev ?? {
      tokenId: fallback.tokenId,
      videoId: fallback.videoId,
      metaId: parseVideoId(fallback.videoId).metaId,
      type: fallback.type,
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 0,
      durationMs: 0,
      state: 'in_progress',
      updatedAt: mark.updatedAt,
    }
    return {
      prev: {
        ...base,
        positionMs: durationMs,
        state: 'watched',
        updatedAt: mark.updatedAt,
      },
      rewatchLike: false,
    }
  }

  // An unwatched mark clears progress: the next player event starts fresh.
  return {
    prev: prev ? { ...prev, positionMs: 0, state: 'in_progress', updatedAt: mark.updatedAt } : null,
    rewatchLike: true,
  }
}

export function applyPlayerEvent(prev: ProgressRow | null, input: PlayerInput): ProgressRow | null {
  if (!Number.isFinite(input.durationMs) || input.durationMs <= 0) {
    return prev
  }

  const effective = applyPendingMark(prev, input.pendingMark, input)
  const base = effective.prev
  const durationMs = input.durationMs
  const position = Math.min(Math.max(0, input.positionMs), durationMs)
  const isRewatch = input.action === 'start' &&
    (base?.state === 'watched' || effective.rewatchLike) &&
    position < durationMs * REWATCH_THRESHOLD
  const resetFromMark = effective.rewatchLike && input.action === 'start'
  const positionMs = isRewatch
    ? position
    : resetFromMark
      ? position
      : Math.min(durationMs, Math.max(base?.positionMs ?? 0, position))
  const state: ProgressState = isRewatch
    ? 'in_progress'
    : base?.state === 'watched'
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
    episodeTitle: base?.episodeTitle ?? null,
    positionMs,
    durationMs,
    state,
    updatedAt: input.now,
  }
}
