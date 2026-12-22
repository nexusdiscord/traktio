import type { Deps } from '../deps'
import { clearMetaMark, expandMetaMarks, setLibraryState, setMetaMark } from '../db/library'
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

async function setVideoState(
  deps: Deps,
  event: LibraryEvent,
  videoId: string,
  state: ProgressState,
): Promise<void> {
  const prev = await getProgress(deps.db, event.tokenId, videoId)
  const parsed = parseVideoId(videoId)
  const durationMs = prev?.durationMs ?? 0

  await upsertProgress(deps.db, {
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
    progressPercent: state === 'watched' ? 100 : 0,
    updatedAt: event.now,
  })
}

export interface ApplyLibraryEventOptions {
  deferMetadata?: boolean
}

export async function applyLibraryEvent(
  deps: Deps,
  event: LibraryEvent,
  options: ApplyLibraryEventOptions = {},
): Promise<void> {
  if (event.action === 'libraryAdd' || event.action === 'libraryRemove') {
    await setLibraryState(deps.db, event.tokenId, event.metaId, event.action === 'libraryAdd', event.now)
    return
  }

  const state: ProgressState = event.action === 'watched' ? 'watched' : 'in_progress'
  if (event.videoIds.length > 0) {
    for (const videoId of event.videoIds) {
      await setVideoState(deps, event, videoId, state)
    }
    return
  }

  if (event.type === 'movie') {
    await setVideoState(deps, event, event.metaId, state)
    await clearMetaMark(deps.db, event.tokenId, event.metaId)
    return
  }

  const markWork = setMetaMark(deps.db, event.tokenId, event.metaId, event.action, event.now)
  if (options.deferMetadata) {
    await markWork
    return
  }
  const metaPromise = deps.metadata.ensure('series', event.metaId)
  await markWork
  const meta = await metaPromise
  if (meta?.videos && meta.videos.length > 0) {
    await expandMetaMarks(deps.db, event.metaId, meta.videos, event.now)
  }
}

export async function expandPendingMark(deps: Deps, metaId: string, now: string): Promise<void> {
  const meta = await deps.metadata.ensure('series', metaId)
  if (meta?.videos && meta.videos.length > 0) {
    await expandMetaMarks(deps.db, metaId, meta.videos, now)
  }
}
