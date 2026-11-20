import type Database from 'better-sqlite3'
import type { ProgressState } from '../domain/progress'
import { parseVideoId } from '../domain/progress'
import { getProgress, upsertProgress } from './progress'
import type { MetaVideo } from '../metadata/types'

interface MetaMarkRow {
  token_id: number
  state: MetaMarkState
}

export type MetaMarkState = 'watched' | 'unwatched'

export function setLibraryState(
  db: Database.Database,
  tokenId: number,
  metaId: string,
  inLibrary: boolean,
  now: string,
): void {
  db.prepare(`
    INSERT INTO library_items (token_id, meta_id, in_library, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      in_library = excluded.in_library,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, inLibrary ? 1 : 0, now)
}

export function setMetaMark(
  db: Database.Database,
  tokenId: number,
  metaId: string,
  state: MetaMarkState,
  now: string,
): void {
  db.prepare(`
    INSERT INTO meta_marks (token_id, meta_id, state, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET
      state = excluded.state,
      updated_at = excluded.updated_at
  `).run(tokenId, metaId, state, now)
}

export function getMetaMark(
  db: Database.Database,
  tokenId: number,
  metaId: string,
): MetaMarkState | null {
  const row = db.prepare(`
    SELECT state FROM meta_marks WHERE token_id = ? AND meta_id = ?
  `).get(tokenId, metaId) as { state: MetaMarkState } | undefined

  return row?.state ?? null
}

export function clearMetaMark(db: Database.Database, tokenId: number, metaId: string): void {
  db.prepare('DELETE FROM meta_marks WHERE token_id = ? AND meta_id = ?').run(tokenId, metaId)
}

function applyMarkToVideo(
  db: Database.Database,
  tokenId: number,
  metaId: string,
  state: ProgressState,
  video: MetaVideo,
  now: string,
): void {
  const prev = getProgress(db, tokenId, video.id)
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
    updatedAt: now,
  })
}

export function expandMetaMarks(
  db: Database.Database,
  metaId: string,
  videos: MetaVideo[],
  now: string,
): void {
  if (videos.length === 0) {
    return
  }

  const marks = db.prepare(`
    SELECT token_id, state FROM meta_marks WHERE meta_id = ?
  `).all(metaId) as MetaMarkRow[]

  const expand = db.transaction(() => {
    for (const mark of marks) {
      const progressState: ProgressState = mark.state === 'watched' ? 'watched' : 'in_progress'
      for (const video of videos) {
        applyMarkToVideo(db, mark.token_id, metaId, progressState, video, now)
      }
      clearMetaMark(db, mark.token_id, metaId)
    }
  })
  expand()
}
