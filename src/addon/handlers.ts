import { addonBuilder, type AddonInterface } from 'stremio-addon-sdk'
import { recordEvent } from '../db/events'
import { getProgress, upsertProgress } from '../db/progress'
import { findTokenIdByRawToken } from '../db/tokens'
import type { Deps } from '../deps'
import { applyLibraryEvent, type LibraryEvent } from '../domain/library'
import { applyPlayerEvent, parseVideoId, type MediaType } from '../domain/progress'
import { enrichInBackground } from '../metadata/service'
import { getCatalogForToken } from './catalog'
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

export function createAddonInterface(deps: Deps): AddonInterface {
  const builder = new addonBuilder(manifest)

  builder.defineCatalogHandler(async (args) => {
    const type = args.type
    if ((type !== 'movie' && type !== 'series') ||
        (args.id !== 'traktio-continue-movie' && args.id !== 'traktio-continue-series')) {
      return { metas: [] }
    }
    return getCatalogForToken(deps, type, args.config?.token)
  })

  builder.defineResourceHandler('player', async (args) => {
    if (!validMediaType(args.type) || !args.id || typeof args.id !== 'string') {
      return { success: false }
    }
    const extra = args.extra ?? {}
    const action = extra.action
    if (action !== 'start' && action !== 'pause' && action !== 'stop') {
      return { success: false }
    }

    try {
      const now = deps.clock().toISOString()
      const token = args.config?.token
      const tokenId = typeof token === 'string'
        ? findTokenIdByRawToken(deps.db, token, now)
        : null
      if (tokenId === null) {
        return { success: true }
      }

      const positionMs = parseMillis(extra.currentTime)
      const durationMs = parseMillis(extra.duration)
      const parsed = parseVideoId(args.id)
      recordEvent(deps.db, {
        tokenId,
        resource: 'player',
        action,
        type: args.type,
        metaId: parsed.metaId,
        videoId: args.id,
        positionMs,
        durationMs,
        createdAt: now,
      })
      const progress = applyPlayerEvent(getProgress(deps.db, tokenId, args.id), {
        tokenId,
        videoId: args.id,
        type: args.type,
        action,
        positionMs,
        durationMs,
        now,
      })
      if (progress) {
        upsertProgress(deps.db, progress)
      }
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
    const extra = args.extra ?? {}
    const action = extra.action
    if (action !== 'libraryAdd' && action !== 'libraryRemove' &&
        action !== 'watched' && action !== 'unwatched') {
      return { success: false }
    }

    try {
      const now = deps.clock().toISOString()
      const token = args.config?.token
      const tokenId = typeof token === 'string'
        ? findTokenIdByRawToken(deps.db, token, now)
        : null
      if (tokenId === null) {
        return { success: true }
      }

      const videoIds = typeof extra.videoId === 'string'
        ? extra.videoId.split(',').map((id) => id.trim()).filter(Boolean)
        : []
      recordEvent(deps.db, {
        tokenId,
        resource: 'library',
        action,
        type: args.type,
        metaId: args.id,
        videoId: videoIds.length > 0 ? videoIds.join(',') : null,
        positionMs: null,
        durationMs: null,
        createdAt: now,
      })
      const event: LibraryEvent = {
        tokenId,
        type: args.type,
        metaId: args.id,
        action,
        videoIds,
        now,
      }
      void applyLibraryEvent(deps, event).catch((error) => {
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
