import type Database from 'better-sqlite3'
import type { CachedMeta } from '../metadata/types'

interface ItemDbRow {
  meta_id: string
  type: CachedMeta['type']
  name: string | null
  poster: string | null
  background: string | null
  release_info: string | null
  videos_json: string | null
  fetched_at: string
}

function toCachedMeta(row: ItemDbRow): CachedMeta {
  let videos: CachedMeta['videos'] = null
  if (row.videos_json !== null) {
    try {
      videos = JSON.parse(row.videos_json) as CachedMeta['videos']
    } catch {
      videos = null
    }
  }

  return {
    metaId: row.meta_id,
    type: row.type,
    name: row.name ?? row.meta_id,
    poster: row.poster,
    background: row.background,
    releaseInfo: row.release_info,
    videos,
    fetchedAt: row.fetched_at,
  }
}

export function getItem(db: Database.Database, metaId: string): CachedMeta | null {
  const row = db.prepare(`
    SELECT meta_id, type, name, poster, background, release_info, videos_json, fetched_at
    FROM items
    WHERE meta_id = ?
  `).get(metaId) as ItemDbRow | undefined

  return row ? toCachedMeta(row) : null
}

export function upsertItem(db: Database.Database, item: CachedMeta): void {
  db.prepare(`
    INSERT INTO items (
      meta_id, type, name, poster, background, release_info, videos_json, fetched_at
    ) VALUES (
      @metaId, @type, @name, @poster, @background, @releaseInfo, @videosJson, @fetchedAt
    )
    ON CONFLICT(meta_id) DO UPDATE SET
      type = excluded.type,
      name = excluded.name,
      poster = excluded.poster,
      background = excluded.background,
      release_info = excluded.release_info,
      videos_json = excluded.videos_json,
      fetched_at = excluded.fetched_at
  `).run({
    metaId: item.metaId,
    type: item.type,
    name: item.name,
    poster: item.poster,
    background: item.background,
    releaseInfo: item.releaseInfo,
    videosJson: item.videos === null ? null : JSON.stringify(item.videos),
    fetchedAt: item.fetchedAt,
  })
}
