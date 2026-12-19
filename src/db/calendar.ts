import type { Database } from 'bun:sqlite'

export interface FollowedSeriesRecord {
  metaId: string
  watchedEpisodes: number
  lastWatchedAt: string
}

export function listFollowedSeries(db: Database, tokenId: number): FollowedSeriesRecord[] {
  const rows = db.query(`
    SELECT meta_id, COUNT(*) AS watched_episodes, MAX(updated_at) AS last_watched_at
    FROM progress
    WHERE token_id = ?
      AND type = 'series'
      AND state = 'watched'
      AND season IS NOT NULL
      AND episode IS NOT NULL
    GROUP BY meta_id
    ORDER BY last_watched_at DESC, meta_id ASC
  `).all(tokenId) as Array<{
    meta_id: string
    watched_episodes: number
    last_watched_at: string
  }>

  return rows.map((row) => ({
    metaId: row.meta_id,
    watchedEpisodes: row.watched_episodes,
    lastWatchedAt: row.last_watched_at,
  }))
}
