import type { Database } from 'bun:sqlite'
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

export function setLibraryState(
  db: Database,
  tokenId: number,
  metaId: string,
  inLibrary: boolean,
  now: string,
): void {
  db.query(`
    INSERT INTO library_items (token_id, meta_id, in_library, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      in_library = excluded.in_library,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, inLibrary ? 1 : 0, now)
}

export function setMetaMark(
  db: Database,
  tokenId: number,
  metaId: string,
  state: MetaMarkState,
  now: string,
): void {
  db.query(`
    INSERT INTO meta_marks (token_id, meta_id, state, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      state = excluded.state,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, state, now)
  if (state === 'watched') {
    removeFromWatchlist(db, tokenId, metaId)
  }
}

export function getMetaMark(
  db: Database,
  tokenId: number,
  metaId: string,
): MetaMarkState | null {
  return getMetaMarkRecord(db, tokenId, metaId)?.state ?? null
}

export function getMetaMarkRecord(
  db: Database,
  tokenId: number,
  metaId: string,
): MetaMarkRecord | null {
  const row = db.query(`
    SELECT state, updated_at FROM meta_marks WHERE token_id = ? AND meta_id = ?
  `).get(tokenId, metaId) as { state: MetaMarkState; updated_at: string } | undefined

  return row ? { state: row.state, updatedAt: row.updated_at } : null
}

export function listMetaMarks(db: Database, tokenId: number): Array<MetaMarkRecord & { metaId: string }> {
  const rows = db.query(`
    SELECT meta_id, state, updated_at FROM meta_marks WHERE token_id = ?
  `).all(tokenId) as Array<{ meta_id: string; state: MetaMarkState; updated_at: string }>

  return rows.map((row) => ({
    metaId: row.meta_id,
    state: row.state,
    updatedAt: row.updated_at,
  }))
}

export function clearMetaMark(db: Database, tokenId: number, metaId: string): void {
  db.query('DELETE FROM meta_marks WHERE token_id = ? AND meta_id = ?').run(tokenId, metaId)
}

function applyMarkToVideo(
  db: Database,
  tokenId: number,
  metaId: string,
  state: ProgressState,
  video: MetaVideo,
  markedAt: string,
): void {
  const prev = getProgress(db, tokenId, video.id)
  if (prev && prev.updatedAt > markedAt) {
    return
  }
  const durationMs = prev?.durationMs ?? 0
  const parsed = parseVideoId(video.id)

  upsertProgress(db, {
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

export function expandMetaMarks(
  db: Database,
  metaId: string,
  videos: MetaVideo[],
  now: string,
): void {
  if (videos.length === 0) {
    return
  }

  const marks = db.query(`
    SELECT token_id, state, updated_at FROM meta_marks WHERE meta_id = ?
  `).all(metaId) as MetaMarkRow[]

  const expand = db.transaction(() => {
    for (const mark of marks) {
      const progressState: ProgressState = mark.state === 'watched' ? 'watched' : 'in_progress'
      for (const video of videos) {
        applyMarkToVideo(db, mark.token_id, metaId, progressState, video, mark.updated_at || now)
      }
      clearMetaMark(db, mark.token_id, metaId)
    }
  })
  expand()
}
