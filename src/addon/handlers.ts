import { addonBuilder, type AddonInterface } from 'stremio-addon-sdk'
import { recordEvent } from '../db/events'
import { getCustomCatalog } from '../db/catalogs'
import { getMetaMarkRecord } from '../db/library'
import { getProgress, upsertProgress } from '../db/progress'
import { findPrimaryTrackingIdByRawToken } from '../db/tokens'
import type { Deps } from '../deps'
import { applyLibraryEvent, type LibraryEvent } from '../domain/library'
import { applyPlayerEvent, parseVideoId, type MediaType, type ProgressRow } from '../domain/progress'
import { enrichInBackground } from '../metadata/service'
import { buildCatalogResponse, buildCustomCatalogResponse, buildWatchlistCatalogResponse } from './catalog'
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

function getRequestTokenId(deps: Deps, config: unknown): number | null {
  if (typeof config !== 'object' || config === null) return null
  return findPrimaryTrackingIdByRawToken(
    deps.db,
    (config as Record<string, unknown>).token,
    deps.clock().toISOString(),
  )
}

export function createAddonInterface(deps: Deps): AddonInterface {
  // Construction is where the SDK linter runs and logs its stale resource warnings.
  const builder = withSuppressedManifestWarnings(() => new addonBuilder(manifest))

  const continueCatalogIds = new Set(['traktio-continue-movie', 'traktio-continue-series'])
  const watchlistCatalogIds = new Set(['traktio-watchlist-movie', 'traktio-watchlist-series'])

  builder.defineCatalogHandler(async (args) => {
    const type = args.type
    if (type !== 'movie' && type !== 'series') return { metas: [] }

    const customMatch = /^traktio-custom-(\d+)-(movie|series)$/.exec(args.id)
    if (customMatch) {
      const tokenId = getRequestTokenId(deps, args.config)
      if (tokenId === null) return { metas: [] }
      const catalog = getCustomCatalog(deps.db, Number(customMatch[1]))
      if (!catalog || catalog.tokenId !== tokenId || customMatch[2] !== type) return { metas: [] }
      return buildCustomCatalogResponse(deps, catalog, type)
    }

    if (!continueCatalogIds.has(args.id) && !watchlistCatalogIds.has(args.id)) {
      return { metas: [] }
    }
    const tokenId = getRequestTokenId(deps, args.config)
    if (tokenId === null) return { metas: [] }
    return watchlistCatalogIds.has(args.id)
      ? buildWatchlistCatalogResponse(deps, tokenId, type)
      : buildCatalogResponse(deps, tokenId, type)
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
      const tokenId = getRequestTokenId(deps, args.config)
      if (tokenId === null) return { success: false }

      const positionMs = parseMillis(extra.currentTime)
      const durationMs = parseMillis(extra.duration)
      const parsed = parseVideoId(args.id)
      let progress: ProgressRow | null = null
      const persistEvent = deps.db.transaction(() => {
        recordEvent(deps.db, {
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
        progress = applyPlayerEvent(getProgress(deps.db, tokenId, args.id), {
          tokenId,
          videoId: args.id,
          type,
          action,
          positionMs,
          durationMs,
          now,
          pendingMark: type === 'series'
            ? getMetaMarkRecord(deps.db, tokenId, parsed.metaId)
            : null,
        })
        if (progress) {
          upsertProgress(deps.db, progress)
        }
      })
      persistEvent()
      enrichInBackground(deps.metadata, args.type, parsed.metaId)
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
      const tokenId = getRequestTokenId(deps, args.config)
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
      let libraryWork = Promise.resolve()
      const persistEvent = deps.db.transaction(() => {
        recordEvent(deps.db, {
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
        libraryWork = applyLibraryEvent(deps, event)
      })
      persistEvent()
      void libraryWork.catch((error) => {
        logHandlerError(deps, 'library', args.type, args.id, error)
      })
      if (action === 'libraryAdd' || action === 'libraryRemove' ||
          args.type === 'movie' || videoIds.length > 0) {
        enrichInBackground(deps.metadata, args.type, args.id)
      }
      return { success: true }
    } catch (error) {
      logHandlerError(deps, 'library', args.type, args.id, error)
      return { success: false }
    }
  })

  return builder.getInterface()
}
