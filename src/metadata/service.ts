import type Database from 'better-sqlite3'
import { getItem, upsertItem } from '../db/items'
import { expandMetaMarks } from '../db/library'
import type { Logger } from '../logger'
import { createLogger } from '../logger'
import type { CachedMeta, MediaType, MetadataService, MetaInfo } from './types'
import { fetchCinemeta } from './cinemeta'

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000

type MetadataFetcher = (
  type: MediaType,
  metaId: string,
  signal: AbortSignal,
) => Promise<MetaInfo | null>

export function createMetadataService(
  db: Database.Database,
  fetcher: MetadataFetcher = fetchCinemeta,
  logger: Logger = createLogger(),
): MetadataService {
  function getCached(metaId: string): CachedMeta | null {
    return getItem(db, metaId)
  }

  async function ensure(type: MediaType, metaId: string): Promise<MetaInfo | null> {
    const cached = getCached(metaId)
    const fetchedAt = cached ? Date.parse(cached.fetchedAt) : Number.NaN
    if (cached && Date.now() - fetchedAt < CACHE_TTL_MS) {
      return cached
    }

    const controller = new AbortController()
    try {
      const fetched = await fetcher(type, metaId, controller.signal)
      if (!fetched) {
        if (metaId.startsWith('tt')) {
          logger.warn('Cinemeta metadata lookup failed', { type, metaId })
        }
        return cached
      }
      upsertItem(db, fetched)
      if (fetched.videos && fetched.videos.length > 0) {
        expandMetaMarks(db, fetched.metaId, fetched.videos, fetched.fetchedAt)
      }
      return fetched
    } catch (error) {
      logger.warn('Cinemeta metadata lookup failed', {
        type,
        metaId,
        error: error instanceof Error ? error.message : String(error),
      })
      return cached
    }
  }

  return { ensure, getCached }
}

export function enrichInBackground(
  metadata: MetadataService,
  type: MediaType,
  metaId: string,
): void {
  void metadata.ensure(type, metaId).catch(() => undefined)
}
