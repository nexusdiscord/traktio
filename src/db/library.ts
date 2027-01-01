import type { BatchStatement, Database } from './database'
import type { ProgressState } from '../domain/progress'
import { parseVideoId } from '../domain/progress'
import { progressUpsertStatement } from './progress'
import { isMetaCompleted, removeFromWatchlist } from './watchlist'
import type { MetaVideo } from '../metadata/types'

interface MetaMarkRow {
  token_id: number
  state: MetaMarkState
  updated_at: string
}

export type MetaMarkState = 'watched' | 'unwatched'

export interface MetaMarkRecord {
  state: MetaMarkState
  updatedAt: string
}

export function libraryStateStatement(
  tokenId: number,
  metaId: string,
  inLibrary: boolean,
  now: string,
): BatchStatement {
  return {
    sql: `
      INSERT INTO library_items (token_id, meta_id, in_library, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(token_id, meta_id) DO UPDATE SET
        in_library = excluded.in_library,
        updated_at = excluded.updated_at
    `,
    params: [tokenId, metaId, inLibrary ? 1 : 0, now],
  }
}

export async function setLibraryState(
  db: Database,
  tokenId: number,
  metaId: string,
  inLibrary: boolean,
  now: string,
): Promise<void> {
  const statement = libraryStateStatement(tokenId, metaId, inLibrary, now)
  await db.query(statement.sql).run(...(statement.params as unknown[]))
}

export function metaMarkStatement(
  tokenId: number,
  metaId: string,
  state: MetaMarkState,
  now: string,
): BatchStatement {
  return {
    sql: `
      INSERT INTO meta_marks (token_id, meta_id, state, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(token_id, meta_id) DO UPDATE SET
        state = excluded.state,
        updated_at = excluded.updated_at
    `,
    params: [tokenId, metaId, state, now],
  }
}

export async function setMetaMark(
  db: Database,
  tokenId: number,
  metaId: string,
  state: MetaMarkState,
  now: string,
): Promise<void> {
  const statement = metaMarkStatement(tokenId, metaId, state, now)
  await db.query(statement.sql).run(...(statement.params as unknown[]))
  if (state === 'watched') {
    await removeFromWatchlist(db, tokenId, metaId)
  }
}

export async function getMetaMark(
  db: Database,
  tokenId: number,
  metaId: string,
): Promise<MetaMarkState | null> {
  return (await getMetaMarkRecord(db, tokenId, metaId))?.state ?? null
}

export async function getMetaMarkRecord(
  db: Database,
  tokenId: number,
  metaId: string,
): Promise<MetaMarkRecord | null> {
  const row = await db.query(`
    SELECT state, updated_at FROM meta_marks WHERE token_id = ? AND meta_id = ?
  `).get(tokenId, metaId) as { state: MetaMarkState; updated_at: string } | undefined

  return row ? { state: row.state, updatedAt: row.updated_at } : null
}

export async function listMetaMarks(db: Database, tokenId: number): Promise<Array<MetaMarkRecord & { metaId: string }>> {
  const rows = await db.query(`
    SELECT meta_id, state, updated_at FROM meta_marks WHERE token_id = ?
  `).all(tokenId) as Array<{ meta_id: string; state: MetaMarkState; updated_at: string }>

  return rows.map((row) => ({
    metaId: row.meta_id,
    state: row.state,
    updatedAt: row.updated_at,
  }))
}

export async function clearMetaMark(db: Database, tokenId: number, metaId: string): Promise<void> {
  const statement = clearMetaMarkStatement(tokenId, metaId)
  await db.query(statement.sql).run(...(statement.params as unknown[]))
}

export function clearMetaMarkStatement(tokenId: number, metaId: string): BatchStatement {
  return {
    sql: 'DELETE FROM meta_marks WHERE token_id = ? AND meta_id = ?',
    params: [tokenId, metaId],
  }
}

export function removeFromWatchlistStatement(tokenId: number, metaId: string): BatchStatement {
  return {
    sql: 'DELETE FROM watchlist_items WHERE token_id = ? AND meta_id = ?',
    params: [tokenId, metaId],
  }
}

export async function expandMetaMarks(
  db: Database,
  metaId: string,
  videos: MetaVideo[],
  now: string,
): Promise<void> {
  if (videos.length === 0) {
    return
  }

  const marks = await db.query(`
    SELECT token_id, state, updated_at FROM meta_marks WHERE meta_id = ?
  `).all(metaId) as MetaMarkRow[]
  if (marks.length === 0) return

  const statements: BatchStatement[] = []
  for (const mark of marks) {
    const markedAt = mark.updated_at || now
    const progressState: ProgressState = mark.state === 'watched' ? 'watched' : 'in_progress'
    const existing = await db.query<{
      video_id: string
      duration_ms: number
      updated_at: string
    }>(`
      SELECT video_id, duration_ms, updated_at FROM progress
      WHERE token_id = ? AND meta_id = ?
    `).all(mark.token_id, metaId)
    const existingByVideo = new Map(existing.map((row) => [row.video_id, row]))

    for (const video of videos) {
      const previous = existingByVideo.get(video.id)
      if (previous && previous.updated_at > markedAt) continue
      const parsed = parseVideoId(video.id)
      const durationMs = previous?.duration_ms ?? 0
      const statement = progressUpsertStatement({
        tokenId: mark.token_id,
        videoId: video.id,
        metaId: parsed.metaId || metaId,
        type: 'series',
        season: video.season,
        episode: video.episode,
        episodeTitle: video.title,
        positionMs: progressState === 'watched' ? durationMs : 0,
        durationMs,
        state: progressState,
        updatedAt: markedAt,
      })
      statements.push(statement)
    }
    statements.push({
      sql: 'DELETE FROM meta_marks WHERE token_id = ? AND meta_id = ?',
      params: [mark.token_id, metaId],
    })
  }

  await db.batch(statements)

  for (const mark of marks) {
    if (mark.state !== 'watched') continue
    if (await isMetaCompleted(db, mark.token_id, 'series', metaId)) {
      await removeFromWatchlist(db, mark.token_id, metaId)
    }
  }
}
