import type { Database } from './database'
import type { ProgressState } from '../domain/progress'
import { parseVideoId } from '../domain/progress'
import { getProgress, upsertProgress } from './progress'
import { removeFromWatchlist } from './watchlist'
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

export async function setLibraryState(
  db: Database,
  tokenId: number,
  metaId: string,
  inLibrary: boolean,
  now: string,
): Promise<void> {
  await db.query(`
    INSERT INTO library_items (token_id, meta_id, in_library, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      in_library = excluded.in_library,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, inLibrary ? 1 : 0, now)
}

export async function setMetaMark(
  db: Database,
  tokenId: number,
  metaId: string,
  state: MetaMarkState,
  now: string,
): Promise<void> {
  await db.query(`
    INSERT INTO meta_marks (token_id, meta_id, state, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      state = excluded.state,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, state, now)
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
  await db.query('DELETE FROM meta_marks WHERE token_id = ? AND meta_id = ?').run(tokenId, metaId)
}

async function applyMarkToVideo(
  db: Database,
  tokenId: number,
  metaId: string,
  state: ProgressState,
  video: MetaVideo,
  markedAt: string,
): Promise<void> {
  const prev = await getProgress(db, tokenId, video.id)
  if (prev && prev.updatedAt > markedAt) {
    return
  }
  const durationMs = prev?.durationMs ?? 0
  const parsed = parseVideoId(video.id)

  await upsertProgress(db, {
    tokenId,
    videoId: video.id,
    metaId: parsed.metaId || metaId,
    type: 'series',
    season: video.season,
    episode: video.episode,
    episodeTitle: video.title,
    positionMs: state === 'watched' ? durationMs : 0,
    durationMs,
    state,
    updatedAt: markedAt,
  })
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

  await db.transaction(async (tx) => {
    for (const mark of marks) {
      const progressState: ProgressState = mark.state === 'watched' ? 'watched' : 'in_progress'
      for (const video of videos) {
        await applyMarkToVideo(tx, mark.token_id, metaId, progressState, video, mark.updated_at || now)
      }
      await clearMetaMark(tx, mark.token_id, metaId)
    }
  })
}
