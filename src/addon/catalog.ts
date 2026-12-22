import { listCatalogItems, type CustomCatalogRecord } from '../db/catalogs'
import { listWatchlistItems, type WatchlistItemRow } from '../db/watchlist'
import type { Deps } from '../deps'
import type { MediaType } from '../domain/progress'

export interface MetaPreview {
  id: string
  type: MediaType
  name: string
  poster?: string
  releaseInfo?: string
  description?: string
}

function toWatchlistMetaPreview(deps: Deps, item: WatchlistItemRow): MetaPreview {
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

  return preview
}

export function buildWatchlistCatalogResponse(
  deps: Deps,
  tokenId: number,
  type: MediaType,
): { metas: MetaPreview[] } {
  const items = listWatchlistItems(deps.db, tokenId).filter((item) => item.type === type)
  return { metas: items.map((item) => toWatchlistMetaPreview(deps, item)) }
}

export function buildCustomCatalogResponse(
  deps: Deps,
  catalog: CustomCatalogRecord,
): { metas: MetaPreview[] } {
  return {
    metas: listCatalogItems(deps.db, catalog.id).map((entry) => {
      const cached = deps.metadata.getCached(entry.metaId)
      const preview: MetaPreview = {
        id: entry.metaId,
        type: catalog.type,
        name: cached?.name ?? entry.metaId,
      }
      if (cached?.poster) preview.poster = cached.poster
      if (cached?.releaseInfo) preview.releaseInfo = cached.releaseInfo
      return preview
    }),
  }
}
