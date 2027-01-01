import { addonBuilder, type AddonInterface } from 'stremio-addon-sdk'
import type { BatchStatement } from '../db/database'
import { eventStatement, type EventRecord } from '../db/events'
import { getCustomCatalog } from '../db/catalogs'
import { getMetaMarkRecord, libraryStateStatement } from '../db/library'
import { getProgress, progressUpsertStatement, pruneCompletedFromWatchlist } from '../db/progress'
import { isWatchlistEnabled } from '../db/settings'
import { findPrimaryTrackingIdByRawToken } from '../db/tokens'
import type { Deps } from '../deps'
import {
  expandPendingMark,
  planLibraryEvent,
  runLibraryCleanup,
  type LibraryEvent,
  type LibraryWritePlan,
} from '../domain/library'
import { applyPlayerEvent, parseVideoId, type MediaType } from '../domain/progress'
import { enrichInBackground } from '../metadata/service'
import { buildCustomCatalogResponse, buildWatchlistCatalogResponse } from './catalog'
import { withSuppressedManifestWarnings } from './linterFilter'
import { manifest } from './manifest'

function parseMillis(value: unknown): number {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

function validMediaType(value: string): value is MediaType {
  return value === 'movie' || value === 'series'
}

function logHandlerError(deps: Deps, resource: string, type: string, id: string, error: unknown): void {
  deps.logger.error(`${resource} event handler failed`, {
    resource,
    type,
    id,
    error: error instanceof Error ? error.message : String(error),
  })
}

async function getRequestTokenId(deps: Deps, config: unknown): Promise<number | null> {
  if (typeof config !== 'object' || config === null) return null
  return findPrimaryTrackingIdByRawToken(
    deps.db,
    (config as Record<string, unknown>).token,
    deps.clock().toISOString(),
  )
}

function scheduleBackground(deps: Deps, work: Promise<unknown>): void {
  if (deps.waitUntil) deps.waitUntil(work)
  else void work
}

export function createAddonInterface(deps: Deps): AddonInterface {
  // Construction is where the SDK linter runs and logs its stale resource warnings.
  const builder = withSuppressedManifestWarnings(() => new addonBuilder(manifest))

  const watchlistCatalogIds = new Set(['traktio-watchlist-movie', 'traktio-watchlist-series'])

  builder.defineCatalogHandler(async (args) => {
    const type = args.type
    if (type !== 'movie' && type !== 'series') return { metas: [] }

    const customMatch = /^traktio-custom-(\d+)$/.exec(args.id)
    if (customMatch) {
      const tokenId = await getRequestTokenId(deps, args.config)
      if (tokenId === null) return { metas: [] }
      const catalog = await getCustomCatalog(deps.db, Number(customMatch[1]))
      if (!catalog || !catalog.enabled || catalog.tokenId !== tokenId || catalog.type !== type) return { metas: [] }
      return buildCustomCatalogResponse(deps, catalog)
    }

    if (!watchlistCatalogIds.has(args.id) || !await isWatchlistEnabled(deps.db)) {
      return { metas: [] }
    }
    const tokenId = await getRequestTokenId(deps, args.config)
    if (tokenId === null) return { metas: [] }
    return buildWatchlistCatalogResponse(deps, tokenId, type)
  })

  builder.defineResourceHandler('player', async (args) => {
    if (!validMediaType(args.type) || !args.id || typeof args.id !== 'string') {
      return { success: false }
    }
    const type: MediaType = args.type
    const extra = args.extra ?? {}
    const action = extra.action
    if (action !== 'start' && action !== 'pause' && action !== 'stop') {
      return { success: false }
    }
    try {
      const now = deps.clock().toISOString()
      const tokenId = await getRequestTokenId(deps, args.config)
      if (tokenId === null) return { success: false }

      const positionMs = parseMillis(extra.currentTime)
      const durationMs = parseMillis(extra.duration)
      const parsed = parseVideoId(args.id)
      // D1 has no interactive transactions, so resolve every read first and
      // commit the event row and the progress upsert together as one batch.
      const event: EventRecord = {
        tokenId,
        resource: 'player',
        action,
        type,
        metaId: parsed.metaId,
        videoId: args.id,
        positionMs,
        durationMs,
        createdAt: now,
      }
      const pendingMark = type === 'series'
        ? await getMetaMarkRecord(deps.db, tokenId, parsed.metaId)
        : null
      const progress = applyPlayerEvent(await getProgress(deps.db, tokenId, args.id), {
        tokenId,
        videoId: args.id,
        type,
        action,
        positionMs,
        durationMs,
        now,
        pendingMark,
      })
      const statements: BatchStatement[] = [eventStatement(event)]
      if (progress) statements.push(progressUpsertStatement(progress))
      await deps.db.batch(statements)
      if (progress) await pruneCompletedFromWatchlist(deps.db, progress)
      scheduleBackground(deps, enrichInBackground(deps.metadata, args.type, parsed.metaId))
      return { success: true }
    } catch (error) {
      logHandlerError(deps, 'player', args.type, args.id, error)
      return { success: false }
    }
  })

  builder.defineResourceHandler('library', async (args) => {
    if (!validMediaType(args.type) || !args.id || typeof args.id !== 'string') {
      return { success: false }
    }
    const type: MediaType = args.type
    const extra = args.extra ?? {}
    const action = extra.action
    if (action !== 'libraryAdd' && action !== 'libraryRemove' &&
        action !== 'watched' && action !== 'unwatched') {
      return { success: false }
    }
    try {
      const now = deps.clock().toISOString()
      const tokenId = await getRequestTokenId(deps, args.config)
      if (tokenId === null) return { success: false }

      const videoIds = typeof extra.videoId === 'string'
        ? extra.videoId.split(',').map((id) => id.trim()).filter(Boolean)
        : []
      const event: LibraryEvent = {
        tokenId,
        type,
        metaId: args.id,
        action,
        videoIds,
        now,
      }
      // Collect every write into one batch: D1 rejects BEGIN/COMMIT and the
      // library/progress writes must stay atomic with the raw event row.
      const statements: BatchStatement[] = []
      if (action === 'libraryAdd' || action === 'libraryRemove') {
        statements.push(libraryStateStatement(tokenId, args.id, action === 'libraryAdd', now))
      }
      statements.push(eventStatement({
          tokenId,
          resource: 'library',
          action,
          type,
          metaId: args.id,
          videoId: videoIds.length > 0 ? videoIds.join(',') : null,
          positionMs: null,
          durationMs: null,
          createdAt: now,
        }))
      let plan: LibraryWritePlan | undefined
      if (action === 'watched' || action === 'unwatched') {
        plan = await planLibraryEvent(deps, event)
        statements.push(...plan.statements)
      }
      await deps.db.batch(statements)
      if (plan) await runLibraryCleanup(deps.db, plan)
      if ((action === 'watched' || action === 'unwatched') && type === 'series' && videoIds.length === 0) {
        scheduleBackground(deps, expandPendingMark(deps, args.id, now).catch((error) => {
          logHandlerError(deps, 'library', args.type, args.id, error)
        }))
      }
      if (action === 'libraryAdd' || action === 'libraryRemove' ||
          args.type === 'movie' || videoIds.length > 0) {
        scheduleBackground(deps, enrichInBackground(deps.metadata, args.type, args.id))
      }
      return { success: true }
    } catch (error) {
      logHandlerError(deps, 'library', args.type, args.id, error)
      return { success: false }
    }
  })

  return builder.getInterface()
}
