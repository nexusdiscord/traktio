import { listCatalogItems, type CustomCatalogRecord } from '../db/catalogs'
import { getItemsByIds } from '../db/items'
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

function toPreview(item: WatchlistItemRow, cached: Awaited<ReturnType<typeof getItemsByIds>> extends Map<string, infer T> ? T | undefined : never): MetaPreview {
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
  const cached = await getItemsByIds(deps.db, items.map((item) => item.metaId))
  return { metas: items.map((item) => toPreview(item, cached.get(item.metaId))) }
}

export async function buildCustomCatalogResponse(
  deps: Deps,
  catalog: CustomCatalogRecord,
): Promise<{ metas: MetaPreview[] }> {
  const entries = await listCatalogItems(deps.db, catalog.id)
  const cached = await getItemsByIds(deps.db, entries.map((entry) => entry.metaId))
  return {
    metas: entries.map((entry) => {
      const item = cached.get(entry.metaId)
      const preview: MetaPreview = {
        id: entry.metaId,
        type: catalog.type,
        name: item?.name ?? entry.metaId,
      }
      if (item?.poster) preview.poster = item.poster
      if (item?.releaseInfo) preview.releaseInfo = item.releaseInfo
      return preview
    }),
  }
}
