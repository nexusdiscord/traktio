import type { Database } from '../db/database'
import type { Logger } from '../logger'

export interface TmdbBackfillDeps {
  db: Database
  logger: Logger
  resolve: (type: 'movie' | 'series', metaId: string) => Promise<number | null>
  limit?: number
  concurrency?: number
}

/**
 * Fills items.tmdb_id for titles that have watch activity but no TMDB mapping yet,
 * so covers elsewhere can show watched badges without opening each detail first.
 */
export async function backfillItemTmdbIds(deps: TmdbBackfillDeps): Promise<number> {
  const rows = await deps.db.query(`
    SELECT i.meta_id AS metaId, i.type AS type
    FROM items i
    WHERE i.tmdb_id IS NULL
      AND (
        EXISTS (SELECT 1 FROM progress p WHERE p.meta_id = i.meta_id)
        OR EXISTS (SELECT 1 FROM meta_marks m WHERE m.meta_id = i.meta_id)
      )
  `).all() as Array<{ metaId: string; type: 'movie' | 'series' }>

  const queue = rows.slice(0, deps.limit ?? rows.length)
  let updated = 0
  const workers = Math.min(deps.concurrency ?? 4, queue.length)
  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length > 0) {
      const row = queue.shift()!
      try {
        const tmdbId = await deps.resolve(row.type, row.metaId)
        if (tmdbId === null) continue
        await deps.db.query('UPDATE items SET tmdb_id = ? WHERE meta_id = ? AND tmdb_id IS NULL')
          .run(tmdbId, row.metaId)
        updated += 1
      } catch (error) {
        deps.logger.warn('TMDB id backfill failed', {
          metaId: row.metaId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }))
  return updated
}
