import type { Database } from '../db/database'
import { getCompletedMetaIds } from '../db/watchlist'

export interface TmdbCandidate {
  tmdbId: number
  title: string
  year: string | null
}

/**
 * TMDB ids of titles in this library that are fully watched.
 * Matches by stored tmdb_id, backfilling it from an exact title + year match
 * for cached items that predate the mapping.
 */
export async function completedTmdbIds(
  db: Database,
  tokenId: number,
  candidates: TmdbCandidate[],
): Promise<Set<number>> {
  const unique = new Map<number, TmdbCandidate>()
  for (const candidate of candidates) {
    if (!Number.isSafeInteger(candidate.tmdbId) || candidate.tmdbId <= 0) continue
    if (!unique.has(candidate.tmdbId)) unique.set(candidate.tmdbId, candidate)
  }
  if (unique.size === 0) return new Set()

  const ids = [...unique.keys()]
  const placeholders = ids.map(() => '?').join(', ')
  const rows = await db.query<{ meta_id: string; type: 'movie' | 'series'; tmdb_id: number }>(
    `SELECT meta_id, type, tmdb_id FROM items WHERE tmdb_id IN (${placeholders})`,
  ).all(...ids)

  const matchedRows = [...rows]
  const updates: Array<{ sql: string; params: unknown[] }> = []
  const mapped = new Set(rows.map((row) => row.tmdb_id))
  for (const candidate of unique.values()) {
    if (mapped.has(candidate.tmdbId) || !candidate.year) continue
    const matches = await db.query<{ meta_id: string; type: 'movie' | 'series' }>(`
      SELECT meta_id, type FROM items
      WHERE tmdb_id IS NULL AND lower(name) = lower(?) AND release_info LIKE ?
    `).all(candidate.title, `${candidate.year}%`)
    if (matches.length !== 1) continue
    const match = matches[0]!
    updates.push({
      sql: 'UPDATE items SET tmdb_id = ? WHERE meta_id = ?',
      params: [candidate.tmdbId, match.meta_id],
    })
    mapped.add(candidate.tmdbId)
    matchedRows.push({
      meta_id: match.meta_id,
      type: match.type,
      tmdb_id: candidate.tmdbId,
    })
  }
  if (updates.length > 0) await db.batch(updates)

  const completedIds = await getCompletedMetaIds(
    db,
    tokenId,
    matchedRows.map((row) => ({ type: row.type, metaId: row.meta_id })),
  )
  const completed = new Set<number>()
  for (const row of matchedRows) {
    if (completedIds.has(row.meta_id)) completed.add(row.tmdb_id)
  }
  return completed
}
