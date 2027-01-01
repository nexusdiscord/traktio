import type { Deps } from '../deps'
import type { BatchStatement, Database } from '../db/database'
import {
  clearMetaMarkStatement,
  expandMetaMarks,
  libraryStateStatement,
  metaMarkStatement,
  removeFromWatchlistStatement,
} from '../db/library'
import {
  getProgress,
  progressUpsertStatement,
  pruneCompletedFromWatchlist,
  type WatchlistCleanupTarget,
} from '../db/progress'
import { parseVideoId, type MediaType, type ProgressState } from './progress'

export interface LibraryEvent {
  tokenId: number
  type: MediaType
  metaId: string
  action: 'libraryAdd' | 'libraryRemove' | 'watched' | 'unwatched'
  videoIds: string[]
  now: string
}

export interface LibraryWritePlan {
  /** Writes to apply together in one atomic batch. */
  statements: BatchStatement[]
  /** Watchlist checks that must run after the writes are committed. */
  cleanup: WatchlistCleanupTarget[]
}

async function planVideoState(
  deps: Deps,
  event: LibraryEvent,
  videoId: string,
  state: ProgressState,
  plan: LibraryWritePlan,
): Promise<void> {
  const prev = await getProgress(deps.db, event.tokenId, videoId)
  const parsed = parseVideoId(videoId)
  const durationMs = prev?.durationMs ?? 0

  plan.statements.push(progressUpsertStatement({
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
  }))
  if (state === 'watched') {
    plan.cleanup.push({
      tokenId: event.tokenId,
      type: event.type,
      metaId: parsed.metaId,
      state,
    })
  }
}

export interface ApplyLibraryEventOptions {
  deferMetadata?: boolean
}

/**
 * Resolves the writes for a library event without executing them, so callers
 * can combine them with adjacent writes (for example the raw event row) into a
 * single atomic batch that works on D1 as well as SQLite.
 */
export async function planLibraryEvent(
  deps: Deps,
  event: LibraryEvent,
): Promise<LibraryWritePlan> {
  const plan: LibraryWritePlan = { statements: [], cleanup: [] }
  if (event.action === 'libraryAdd' || event.action === 'libraryRemove') {
    plan.statements.push(libraryStateStatement(
      event.tokenId,
      event.metaId,
      event.action === 'libraryAdd',
      event.now,
    ))
    return plan
  }

  const state: ProgressState = event.action === 'watched' ? 'watched' : 'in_progress'
  if (event.videoIds.length > 0) {
    for (const videoId of event.videoIds) {
      await planVideoState(deps, event, videoId, state, plan)
    }
    return plan
  }

  if (event.type === 'movie') {
    await planVideoState(deps, event, event.metaId, state, plan)
    plan.statements.push(clearMetaMarkStatement(event.tokenId, event.metaId))
    return plan
  }

  plan.statements.push(metaMarkStatement(event.tokenId, event.metaId, event.action, event.now))
  if (event.action === 'watched') {
    plan.statements.push(removeFromWatchlistStatement(event.tokenId, event.metaId))
  }
  return plan
}

export async function runLibraryCleanup(db: Database, plan: LibraryWritePlan): Promise<void> {
  for (const target of plan.cleanup) {
    await pruneCompletedFromWatchlist(db, target)
  }
}

export async function applyLibraryWritePlan(db: Database, plan: LibraryWritePlan): Promise<void> {
  await db.batch(plan.statements)
  await runLibraryCleanup(db, plan)
}

export async function applyLibraryEvent(
  deps: Deps,
  event: LibraryEvent,
  options: ApplyLibraryEventOptions = {},
): Promise<void> {
  // Start any metadata lookup before awaiting the database work so a slow
  // fetch overlaps with the local writes (and later marks win by timestamp
  // regardless of which metadata response arrives first).
  const shouldExpand = options.deferMetadata !== true &&
    event.type === 'series' &&
    event.videoIds.length === 0 &&
    (event.action === 'watched' || event.action === 'unwatched')
  const metaPromise = shouldExpand ? deps.metadata.ensure('series', event.metaId) : undefined

  const plan = await planLibraryEvent(deps, event)
  await applyLibraryWritePlan(deps.db, plan)
  if (!metaPromise) return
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
