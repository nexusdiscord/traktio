import type { Database } from './database'
import type { MediaType } from '../domain/progress'
import { getItemsByIds } from './items'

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

export async function addToWatchlist(
  db: Database,
  tokenId: number,
  type: MediaType,
  metaId: string,
  now: string,
): Promise<void> {
  await db.query(`
    INSERT INTO watchlist_items (token_id, meta_id, type, added_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO NOTHING
  `).run(tokenId, metaId, type, now)
}

export async function removeFromWatchlist(db: Database, tokenId: number, metaId: string): Promise<void> {
  await db.query('DELETE FROM watchlist_items WHERE token_id = ? AND meta_id = ?').run(tokenId, metaId)
}

export async function isInWatchlist(db: Database, tokenId: number, metaId: string): Promise<boolean> {
  const row = await db.query(`
    SELECT 1 AS present FROM watchlist_items WHERE token_id = ? AND meta_id = ? LIMIT 1
  `).get(tokenId, metaId)
  return Boolean(row)
}

export async function listWatchlistItems(db: Database, tokenId: number): Promise<WatchlistItemRow[]> {
  const rows = await db.query(`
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

export async function isItemWatched(
  db: Database,
  tokenId: number,
  type: MediaType,
  metaId: string,
): Promise<boolean> {
  if (type === 'movie') {
    const row = await db.query(`
      SELECT 1 AS present FROM progress
      WHERE token_id = ? AND meta_id = ? AND type = 'movie' AND state = 'watched'
      LIMIT 1
    `).get(tokenId, metaId)
    return Boolean(row)
  }

  const mark = await db.query(`
    SELECT state, updated_at FROM meta_marks WHERE token_id = ? AND meta_id = ?
  `).get(tokenId, metaId) as { state: 'watched' | 'unwatched'; updated_at: string } | undefined
  const stats = await db.query(`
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

export interface CompletionTarget {
  type: MediaType
  metaId: string
}

function placeholders(values: unknown[]): string {
  return values.map(() => '?').join(', ')
}

/**
 * Completion state for many titles with a fixed number of queries, so a large
 * watchlist or history does not turn into one database round trip per item.
 */
export async function getCompletedMetaIds(
  db: Database,
  tokenId: number,
  targets: CompletionTarget[],
  today = new Date().toISOString().slice(0, 10),
): Promise<Set<string>> {
  const completed = new Set<string>()
  const movies = new Set<string>()
  const series = new Set<string>()
  for (const target of targets) {
    if (target.type === 'movie') movies.add(target.metaId)
    else series.add(target.metaId)
  }

  if (movies.size > 0) {
    const ids = [...movies]
    const rows = await db.query(`
      SELECT DISTINCT meta_id FROM progress
      WHERE token_id = ? AND type = 'movie' AND state = 'watched'
        AND meta_id IN (${placeholders(ids)})
    `).all(tokenId, ...ids) as Array<{ meta_id: string }>
    for (const row of rows) completed.add(row.meta_id)
  }

  if (series.size === 0) return completed

  const ids = [...series]
  const list = placeholders(ids)
  const marks = await db.query<{ meta_id: string; state: 'watched' | 'unwatched'; updated_at: string }>(`
    SELECT meta_id, state, updated_at FROM meta_marks
    WHERE token_id = ? AND meta_id IN (${list})
  `).all(tokenId, ...ids)
  const latestRows = await db.query<{ meta_id: string; latest: string | null }>(`
    SELECT meta_id, MAX(updated_at) AS latest FROM progress
    WHERE token_id = ? AND meta_id IN (${list})
    GROUP BY meta_id
  `).all(tokenId, ...ids)
  const watchedRows = await db.query<{ meta_id: string; video_id: string }>(`
    SELECT DISTINCT meta_id, video_id FROM progress
    WHERE token_id = ? AND state = 'watched' AND meta_id IN (${list})
  `).all(tokenId, ...ids)
  const items = await getItemsByIds(db, ids)

  const markByMeta = new Map(marks.map((mark) => [mark.meta_id, mark]))
  const latestByMeta = new Map(latestRows.map((row) => [row.meta_id, row.latest]))
  const watchedByMeta = new Map<string, Set<string>>()
  for (const row of watchedRows) {
    const watched = watchedByMeta.get(row.meta_id) ?? new Set<string>()
    watched.add(row.video_id)
    watchedByMeta.set(row.meta_id, watched)
  }

  for (const metaId of ids) {
    const mark = markByMeta.get(metaId)
    const latest = latestByMeta.get(metaId) ?? null
    if (mark && (!latest || latest <= mark.updated_at)) {
      if (mark.state === 'watched') completed.add(metaId)
      continue
    }

    const videos = (items.get(metaId)?.videos ?? []).filter((video) =>
      (video.season ?? 1) > 0 && video.airDate && video.airDate <= today)
    if (videos.length === 0) continue
    const watched = watchedByMeta.get(metaId) ?? new Set<string>()
    if (videos.every((video) => watched.has(video.id))) completed.add(metaId)
  }

  return completed
}

/**
 * A series is completed only when every known episode is watched (or a whole-series
 * watched mark supersedes progress). Movies keep the single-progress rule.
 */
export async function isMetaCompleted(
  db: Database,
  tokenId: number,
  type: MediaType,
  metaId: string,
  today = new Date().toISOString().slice(0, 10),
): Promise<boolean> {
  return (await getCompletedMetaIds(db, tokenId, [{ type, metaId }], today)).has(metaId)
}

/** Removes completed titles from the watchlist and returns the completed ids. */
export async function pruneWatchedFromWatchlist(
  db: Database,
  tokenId: number,
): Promise<Set<string>> {
  const items = await listWatchlistItems(db, tokenId)
  if (items.length === 0) return new Set()

  const completed = await getCompletedMetaIds(db, tokenId, items)
  if (completed.size === 0) return completed

  await db.batch(items
    .filter((item) => completed.has(item.metaId))
    .map((item) => ({
      sql: 'DELETE FROM watchlist_items WHERE token_id = ? AND meta_id = ?',
      params: [tokenId, item.metaId],
    })))
  return completed
}

export async function removeWatchedFromWatchlist(db: Database, tokenId: number): Promise<number> {
  return (await pruneWatchedFromWatchlist(db, tokenId)).size
}
