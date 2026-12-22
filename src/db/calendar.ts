import type { Database } from './database'

export interface FollowedSeriesRecord {
  metaId: string
  watchedEpisodes: number
  lastWatchedAt: string
}

export type SeriesFollowState = 'followed' | 'unfollowed'

/** Explicit follow/unfollow override for a series; null means "derive from watch history". */
export async function getSeriesFollow(db: Database, tokenId: number, metaId: string): Promise<boolean | null> {
  const row = await db.query(
    'SELECT state FROM series_follows WHERE token_id = ? AND meta_id = ?',
  ).get(tokenId, metaId) as { state: SeriesFollowState } | undefined
  return row ? row.state === 'followed' : null
}

export async function setSeriesFollow(
  db: Database,
  tokenId: number,
  metaId: string,
  following: boolean,
  now: string,
): Promise<void> {
  await db.query(`
    INSERT INTO series_follows (token_id, meta_id, state, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      state = excluded.state,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, following ? 'followed' : 'unfollowed', now)
}

export async function listFollowedSeries(db: Database, tokenId: number): Promise<FollowedSeriesRecord[]> {
  const watched = await db.query(`
    SELECT meta_id, COUNT(*) AS watched_episodes, MAX(updated_at) AS last_watched_at
    FROM progress
    WHERE token_id = ?
      AND type = 'series'
      AND state = 'watched'
      AND season IS NOT NULL
      AND episode IS NOT NULL
    GROUP BY meta_id
  `).all(tokenId) as Array<{
    meta_id: string
    watched_episodes: number
    last_watched_at: string
  }>

  const overrides = new Map(
    (await db.query('SELECT meta_id, state, updated_at FROM series_follows WHERE token_id = ?')
      .all(tokenId) as Array<{ meta_id: string; state: SeriesFollowState; updated_at: string }>)
      .map((row) => [row.meta_id, row]),
  )

  const result: FollowedSeriesRecord[] = []
  const seen = new Set<string>()
  for (const row of watched) {
    if (overrides.get(row.meta_id)?.state === 'unfollowed') continue
    seen.add(row.meta_id)
    result.push({
      metaId: row.meta_id,
      watchedEpisodes: row.watched_episodes,
      lastWatchedAt: row.last_watched_at,
    })
  }
  for (const [metaId, row] of overrides) {
    if (row.state !== 'followed' || seen.has(metaId)) continue
    result.push({ metaId, watchedEpisodes: 0, lastWatchedAt: row.updated_at })
  }

  return result.sort((a, b) =>
    b.lastWatchedAt.localeCompare(a.lastWatchedAt) || a.metaId.localeCompare(b.metaId))
}
