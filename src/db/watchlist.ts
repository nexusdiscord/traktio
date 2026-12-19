import type { Database } from 'bun:sqlite'
import type { MediaType } from '../domain/progress'

export interface WatchlistItemRow {
  metaId: string
  type: MediaType
  addedAt: string
}

interface WatchlistDbRow {
  meta_id: string
  type: MediaType
  added_at: string
}

export function addToWatchlist(
  db: Database,
  tokenId: number,
  type: MediaType,
  metaId: string,
  now: string,
): void {
  db.query(`
    INSERT INTO watchlist_items (token_id, meta_id, type, added_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO NOTHING
  `).run(tokenId, metaId, type, now)
}

export function removeFromWatchlist(db: Database, tokenId: number, metaId: string): void {
  db.query('DELETE FROM watchlist_items WHERE token_id = ? AND meta_id = ?').run(tokenId, metaId)
}

export function isInWatchlist(db: Database, tokenId: number, metaId: string): boolean {
  const row = db.query(`
    SELECT 1 AS present FROM watchlist_items WHERE token_id = ? AND meta_id = ? LIMIT 1
  `).get(tokenId, metaId)
  return Boolean(row)
}

export function listWatchlistItems(db: Database, tokenId: number): WatchlistItemRow[] {
  const rows = db.query(`
    SELECT meta_id, type, added_at
    FROM watchlist_items
    WHERE token_id = ?
    ORDER BY added_at DESC, meta_id ASC
  `).all(tokenId) as WatchlistDbRow[]

  return rows.map((row) => ({
    metaId: row.meta_id,
    type: row.type,
    addedAt: row.added_at,
  }))
}

export function isItemWatched(
  db: Database,
  tokenId: number,
  type: MediaType,
  metaId: string,
): boolean {
  if (type === 'movie') {
    const row = db.query(`
      SELECT 1 AS present FROM progress
      WHERE token_id = ? AND meta_id = ? AND type = 'movie' AND state = 'watched'
      LIMIT 1
    `).get(tokenId, metaId)
    return Boolean(row)
  }

  const mark = db.query(`
    SELECT state, updated_at FROM meta_marks WHERE token_id = ? AND meta_id = ?
  `).get(tokenId, metaId) as { state: 'watched' | 'unwatched'; updated_at: string } | undefined
  const stats = db.query(`
    SELECT MAX(updated_at) AS latest,
      MAX(CASE WHEN state = 'watched' THEN updated_at END) AS latest_watched
    FROM progress
    WHERE token_id = ? AND meta_id = ? AND type = 'series'
  `).get(tokenId, metaId) as { latest: string | null; latest_watched: string | null } | undefined

  if (mark) {
    if (stats?.latest && stats.latest > mark.updated_at) {
      return Boolean(stats.latest_watched && stats.latest_watched > mark.updated_at)
    }
    return mark.state === 'watched'
  }

  return Boolean(stats?.latest_watched)
}

export function removeWatchedFromWatchlist(db: Database, tokenId: number): number {
  let removed = 0
  for (const item of listWatchlistItems(db, tokenId)) {
    if (isItemWatched(db, tokenId, item.type, item.metaId)) {
      removeFromWatchlist(db, tokenId, item.metaId)
      removed += 1
    }
  }
  return removed
}
