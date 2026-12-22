import type { Database } from '../db/database'
import { isMetaCompleted } from '../db/watchlist'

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
  const rows = await db.query(`SELECT meta_id, type, tmdb_id FROM items WHERE tmdb_id IN (${placeholders})`)
    .all(...ids) as Array<{ meta_id: string; type: 'movie' | 'series'; tmdb_id: number }>

  const completed = new Set<number>()
  for (const row of rows) {
    if (await isMetaCompleted(db, tokenId, row.type, row.meta_id)) completed.add(row.tmdb_id)
  }

  const mapped = new Set(rows.map((row) => row.tmdb_id))
  for (const candidate of unique.values()) {
    if (mapped.has(candidate.tmdbId) || !candidate.year) continue
    const matches = await db.query(`
      SELECT meta_id, type FROM items
      WHERE tmdb_id IS NULL AND lower(name) = lower(?) AND release_info LIKE ?
    `).all(candidate.title, `${candidate.year}%`) as Array<{ meta_id: string; type: 'movie' | 'series' }>
    if (matches.length !== 1) continue
    const match = matches[0]!
    await db.query('UPDATE items SET tmdb_id = ? WHERE meta_id = ?').run(candidate.tmdbId, match.meta_id)
    mapped.add(candidate.tmdbId)
    if (await isMetaCompleted(db, tokenId, match.type, match.meta_id)) completed.add(candidate.tmdbId)
  }
  return completed
}
