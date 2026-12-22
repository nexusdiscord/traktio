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

async function toWatchlistMetaPreview(deps: Deps, item: WatchlistItemRow): Promise<MetaPreview> {
  const cached = await deps.metadata.getCached(item.metaId)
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

export async function buildWatchlistCatalogResponse(
  deps: Deps,
  tokenId: number,
  type: MediaType,
): Promise<{ metas: MetaPreview[] }> {
  const items = (await listWatchlistItems(deps.db, tokenId)).filter((item) => item.type === type)
  return { metas: await Promise.all(items.map((item) => toWatchlistMetaPreview(deps, item))) }
}

export async function buildCustomCatalogResponse(
  deps: Deps,
  catalog: CustomCatalogRecord,
): Promise<{ metas: MetaPreview[] }> {
  const entries = await listCatalogItems(deps.db, catalog.id)
  const metas = await Promise.all(entries.map(async (entry) => {
    const cached = await deps.metadata.getCached(entry.metaId)
    const preview: MetaPreview = {
      id: entry.metaId,
      type: catalog.type,
      name: cached?.name ?? entry.metaId,
    }
    if (cached?.poster) preview.poster = cached.poster
    if (cached?.releaseInfo) preview.releaseInfo = cached.releaseInfo
    return preview
  }))
  return { metas }
}
