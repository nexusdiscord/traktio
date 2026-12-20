import type { Database } from 'bun:sqlite'
import { getItem } from '../db/items'
import { getMetaMarkRecord } from '../db/library'
import { isItemWatched } from '../db/watchlist'

/**
 * TMDB ids of titles in this library that are fully watched.
 * Series count as watched only when every known episode is watched.
 */
export function completedTmdbIds(db: Database, tokenId: number, tmdbIds: number[]): Set<number> {
  const ids = [...new Set(tmdbIds.filter((id) => Number.isSafeInteger(id) && id > 0))]
  if (ids.length === 0) return new Set()
  const placeholders = ids.map(() => '?').join(', ')
  const rows = db.query(`SELECT meta_id, tmdb_id FROM items WHERE tmdb_id IN (${placeholders})`)
    .all(...ids) as Array<{ meta_id: string; tmdb_id: number }>

  const completed = new Set<number>()
  for (const row of rows) {
    if (isMetaCompleted(db, tokenId, row.meta_id)) completed.add(row.tmdb_id)
  }
  return completed
}

function isMetaCompleted(db: Database, tokenId: number, metaId: string): boolean {
  const cached = getItem(db, metaId)
  if (!cached || cached.type === 'movie') {
    return isItemWatched(db, tokenId, cached?.type ?? 'movie', metaId)
  }

  const mark = getMetaMarkRecord(db, tokenId, metaId)
  const latest = db.query(
    'SELECT MAX(updated_at) AS latest FROM progress WHERE token_id = ? AND meta_id = ?',
  ).get(tokenId, metaId) as { latest: string | null } | undefined
  if (mark?.state === 'watched' && (!latest?.latest || mark.updatedAt >= latest.latest)) return true

  const videos = cached.videos ?? []
  if (videos.length === 0) return false
  const watched = new Set(
    (db.query("SELECT video_id FROM progress WHERE token_id = ? AND meta_id = ? AND state = 'watched'")
      .all(tokenId, metaId) as Array<{ video_id: string }>).map((row) => row.video_id),
  )
  return videos.every((video) => watched.has(video.id))
}
