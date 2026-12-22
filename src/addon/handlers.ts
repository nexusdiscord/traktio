import { addonBuilder, type AddonInterface } from 'stremio-addon-sdk'
import { recordEvent } from '../db/events'
import { getCustomCatalog } from '../db/catalogs'
import { getMetaMarkRecord, setLibraryState } from '../db/library'
import { getProgress, upsertProgress } from '../db/progress'
import { isWatchlistEnabled } from '../db/settings'
import { findPrimaryTrackingIdByRawToken } from '../db/tokens'
import type { Deps } from '../deps'
import { applyLibraryEvent, expandPendingMark, type LibraryEvent } from '../domain/library'
import { applyPlayerEvent, parseVideoId, type MediaType, type ProgressRow } from '../domain/progress'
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
      let progress: ProgressRow | null = null
      await deps.db.transaction(async (tx) => {
        await recordEvent(tx, {
          tokenId,
          resource: 'player',
          action,
          type,
          metaId: parsed.metaId,
          videoId: args.id,
          positionMs,
          durationMs,
          createdAt: now,
        })
        progress = applyPlayerEvent(await getProgress(tx, tokenId, args.id), {
          tokenId,
          videoId: args.id,
          type,
          action,
          positionMs,
          durationMs,
          now,
          pendingMark: type === 'series'
            ? await getMetaMarkRecord(tx, tokenId, parsed.metaId)
            : null,
        })
        if (progress) {
          await upsertProgress(tx, progress)
        }
      })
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
      await deps.db.transaction(async (tx) => {
        if (action === 'libraryAdd' || action === 'libraryRemove') {
          await setLibraryState(tx, tokenId, args.id, action === 'libraryAdd', now)
        }
        await recordEvent(tx, {
          tokenId,
          resource: 'library',
          action,
          type,
          metaId: args.id,
          videoId: videoIds.length > 0 ? videoIds.join(',') : null,
          positionMs: null,
          durationMs: null,
          createdAt: now,
        })
        if (action === 'watched' || action === 'unwatched') {
          await applyLibraryEvent({ ...deps, db: tx }, event, { deferMetadata: true })
        }
      })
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
