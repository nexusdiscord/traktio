import { listContinueWatching, type ContinueItem } from '../db/progress'
import type { Deps } from '../deps'
import { findTokenIdByRawToken } from '../db/tokens'
import type { MediaType } from '../domain/progress'

export interface MetaPreview {
  id: string
  type: MediaType
  name: string
  poster?: string
  releaseInfo?: string
  description?: string
}

function toMetaPreview(deps: Deps, item: ContinueItem): MetaPreview {
  const cached = deps.metadata.getCached(item.metaId)
  const preview: MetaPreview = {
    id: item.metaId,
    type: item.type,
    name: cached?.name ?? item.metaId,
  }

  if (cached?.poster) {
    preview.poster = cached.poster
  }
  if (cached?.releaseInfo) {
    preview.releaseInfo = cached.releaseInfo
  }
  if (item.type === 'series' && item.season !== null && item.episode !== null) {
    preview.description = `S${item.season}E${item.episode}`
  }

  return preview
}

export function buildCatalogResponse(
  deps: Deps,
  tokenId: number,
  type: MediaType,
): { metas: MetaPreview[] } {
  const items = listContinueWatching(deps.db, tokenId, 50, type)
  return { metas: items.map((item) => toMetaPreview(deps, item)) }
}

export function getCatalogForToken(
  deps: Deps,
  type: MediaType,
  rawToken: unknown,
): { metas: MetaPreview[] } {
  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    return { metas: [] }
  }

  const tokenId = findTokenIdByRawToken(deps.db, rawToken, deps.clock().toISOString())
  return tokenId === null ? { metas: [] } : buildCatalogResponse(deps, tokenId, type)
}
