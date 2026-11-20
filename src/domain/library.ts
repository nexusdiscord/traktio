import type { Deps } from '../deps'
import { clearMetaMark, setLibraryState, setMetaMark } from '../db/library'
import { getProgress, upsertProgress } from '../db/progress'
import { parseVideoId, type MediaType, type ProgressState } from './progress'

export interface LibraryEvent {
  tokenId: number
  type: MediaType
  metaId: string
  action: 'libraryAdd' | 'libraryRemove' | 'watched' | 'unwatched'
  videoIds: string[]
  now: string
}

function setVideoState(
  deps: Deps,
  event: LibraryEvent,
  videoId: string,
  state: ProgressState,
): void {
  const prev = getProgress(deps.db, event.tokenId, videoId)
  const parsed = parseVideoId(videoId)
  const durationMs = prev?.durationMs ?? 0

  upsertProgress(deps.db, {
    tokenId: event.tokenId,
    videoId,
    metaId: parsed.metaId,
    type: event.type,
    season: parsed.season,
    episode: parsed.episode,
    episodeTitle: prev?.episodeTitle ?? null,
    positionMs: state === 'watched' ? durationMs : 0,
    durationMs,
    state,
    updatedAt: event.now,
  })
}

export async function applyLibraryEvent(deps: Deps, event: LibraryEvent): Promise<void> {
  if (event.action === 'libraryAdd' || event.action === 'libraryRemove') {
    setLibraryState(deps.db, event.tokenId, event.metaId, event.action === 'libraryAdd', event.now)
    return
  }

  const state: ProgressState = event.action === 'watched' ? 'watched' : 'in_progress'
  if (event.videoIds.length > 0) {
    for (const videoId of event.videoIds) {
      setVideoState(deps, event, videoId, state)
    }
    clearMetaMark(deps.db, event.tokenId, event.metaId)
    return
  }

  if (event.type === 'movie') {
    setVideoState(deps, event, event.metaId, state)
    clearMetaMark(deps.db, event.tokenId, event.metaId)
    return
  }

  setMetaMark(deps.db, event.tokenId, event.metaId, event.action, event.now)
  const meta = await deps.metadata.ensure('series', event.metaId)
  if (meta?.videos && meta.videos.length > 0) {
    for (const video of meta.videos) {
      setVideoState(deps, event, video.id, state)
    }
    clearMetaMark(deps.db, event.tokenId, event.metaId)
    return
  }

}
