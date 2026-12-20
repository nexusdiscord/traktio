import type { Database } from 'bun:sqlite'
import { isMetaCompleted } from '../db/watchlist'

/**
 * TMDB ids of titles in this library that are fully watched.
 * Series count as watched only when every known episode is watched.
 */
export function completedTmdbIds(db: Database, tokenId: number, tmdbIds: number[]): Set<number> {
  const ids = [...new Set(tmdbIds.filter((id) => Number.isSafeInteger(id) && id > 0))]
  if (ids.length === 0) return new Set()
  const placeholders = ids.map(() => '?').join(', ')
  const rows = db.query(`SELECT meta_id, type, tmdb_id FROM items WHERE tmdb_id IN (${placeholders})`)
    .all(...ids) as Array<{ meta_id: string; type: 'movie' | 'series'; tmdb_id: number }>

  const completed = new Set<number>()
  for (const row of rows) {
    if (isMetaCompleted(db, tokenId, row.type, row.meta_id)) completed.add(row.tmdb_id)
  }
  return completed
}
