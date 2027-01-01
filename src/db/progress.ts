import type { Database } from './database'
import type { MediaType, ProgressRow, ProgressState } from '../domain/progress'
import { isMetaCompleted, removeFromWatchlist } from './watchlist'

export interface ContinueItem {
  metaId: string
  type: MediaType
  season: number | null
  episode: number | null
  episodeTitle: string | null
  positionMs: number
  durationMs: number
  state: ProgressState
  updatedAt: string
  progressPercent: number | null
}

interface ProgressDbRow {
  token_id: number
  video_id: string
  meta_id: string
  type: MediaType
  season: number | null
  episode: number | null
  episode_title: string | null
  position_ms: number
  duration_ms: number
  state: ProgressState
  updated_at: string
  progress_percent: number | null
}

interface ContinueDbRow {
  meta_id: string
  type: MediaType
  season: number | null
  episode: number | null
  episode_title: string | null
  position_ms: number
  duration_ms: number
  state: ProgressState
  updated_at: string
  progress_percent: number | null
}

function toProgressRow(row: ProgressDbRow): ProgressRow {
  return {
    tokenId: row.token_id,
    videoId: row.video_id,
    metaId: row.meta_id,
    type: row.type,
    season: row.season,
    episode: row.episode,
    episodeTitle: row.episode_title,
    positionMs: row.position_ms,
    durationMs: row.duration_ms,
    state: row.state,
    updatedAt: row.updated_at,
    ...(row.progress_percent !== null ? { progressPercent: row.progress_percent } : {}),
  }
}

function toContinueItem(row: ContinueDbRow): ContinueItem {
  return {
    metaId: row.meta_id,
    type: row.type,
    season: row.season,
    episode: row.episode,
    episodeTitle: row.episode_title,
    positionMs: row.position_ms,
    durationMs: row.duration_ms,
    state: row.state,
    updatedAt: row.updated_at,
    progressPercent: row.progress_percent,
  }
}

const PROGRESS_UPSERT_SQL = `
  INSERT INTO progress (
    token_id, video_id, meta_id, type, season, episode, episode_title,
    position_ms, duration_ms, state, updated_at, progress_percent
  ) VALUES (
    @tokenId, @videoId, @metaId, @type, @season, @episode, @episodeTitle,
    @positionMs, @durationMs, @state, @updatedAt, @progressPercent
  )
  ON CONFLICT(token_id, video_id) DO UPDATE SET
    meta_id = excluded.meta_id,
    type = excluded.type,
    season = excluded.season,
    episode = excluded.episode,
    episode_title = excluded.episode_title,
    position_ms = excluded.position_ms,
    duration_ms = excluded.duration_ms,
    state = excluded.state,
    updated_at = excluded.updated_at,
    progress_percent = excluded.progress_percent
`

export function progressUpsertStatement(row: ProgressRow): {
  sql: string
  params: Record<string, unknown>
} {
  return {
    sql: PROGRESS_UPSERT_SQL,
    params: {
      '@tokenId': row.tokenId,
      '@videoId': row.videoId,
      '@metaId': row.metaId,
      '@type': row.type,
      '@season': row.season,
      '@episode': row.episode,
      '@episodeTitle': row.episodeTitle,
      '@positionMs': row.positionMs,
      '@durationMs': row.durationMs,
      '@state': row.state,
      '@updatedAt': row.updatedAt,
      '@progressPercent': row.progressPercent ?? null,
    },
  }
}

export interface UpsertProgressOptions {
  /** Skip the watchlist completion check when the caller prunes in bulk later. */
  skipWatchlistCleanup?: boolean
}

export interface WatchlistCleanupTarget {
  tokenId: number
  type: MediaType
  metaId: string
  state: ProgressState
}

/** Drops a title from the watchlist once all known episodes are watched. */
export async function pruneCompletedFromWatchlist(
  db: Database,
  target: WatchlistCleanupTarget,
): Promise<void> {
  if (target.state !== 'watched') return
  if (await isMetaCompleted(db, target.tokenId, target.type, target.metaId)) {
    await removeFromWatchlist(db, target.tokenId, target.metaId)
  }
}

export async function upsertProgress(
  db: Database,
  row: ProgressRow,
  options: UpsertProgressOptions = {},
): Promise<void> {
  const statement = progressUpsertStatement(row)
  await db.query(statement.sql).run(statement.params)
  if (options.skipWatchlistCleanup) return
  await pruneCompletedFromWatchlist(db, row)
}

export async function listAllProgress(db: Database, tokenId: number): Promise<ProgressRow[]> {
  const rows = await db.query(`
    SELECT token_id, video_id, meta_id, type, season, episode, episode_title,
      position_ms, duration_ms, state, updated_at, progress_percent
    FROM progress
    WHERE token_id = ?
  `).all(tokenId) as ProgressDbRow[]

  return rows.map(toProgressRow)
}

export async function getProgress(
  db: Database,
  tokenId: number,
  videoId: string,
): Promise<ProgressRow | null> {
  const row = await db.query(`
    SELECT token_id, video_id, meta_id, type, season, episode, episode_title,
      position_ms, duration_ms, state, updated_at, progress_percent
    FROM progress
    WHERE token_id = ? AND video_id = ?
  `).get(tokenId, videoId) as ProgressDbRow | undefined

  return row ? toProgressRow(row) : null
}

/** Hides a title from Continue watching until newer progress arrives. */
export async function dismissContinueItem(
  db: Database,
  tokenId: number,
  metaId: string,
  now: string,
): Promise<void> {
  await db.query(`
    INSERT INTO dismissed_continue (token_id, meta_id, dismissed_at)
    VALUES (?, ?, ?)
    ON CONFLICT(token_id, meta_id) DO UPDATE SET dismissed_at = excluded.dismissed_at
  `).run(tokenId, metaId, now)
}

export async function listContinueWatching(
  db: Database,
  tokenId: number,
  limit = 50,
  type?: MediaType,
): Promise<ContinueItem[]> {
  const rows = await db.query(`
    SELECT meta_id, type, season, episode, episode_title, position_ms, duration_ms, state, updated_at,
      progress_percent
    FROM (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY meta_id ORDER BY updated_at DESC) AS rn
      FROM progress
      WHERE token_id = @tokenId
        AND state = 'in_progress'
        AND ((duration_ms > 0 AND (position_ms >= 60000 OR position_ms * 100 >= duration_ms * 2))
          OR (progress_percent IS NOT NULL AND progress_percent >= 2))
        AND (@type IS NULL OR type = @type)
        AND NOT EXISTS (
          SELECT 1
          FROM meta_marks
          WHERE meta_marks.token_id = progress.token_id
            AND meta_marks.meta_id = progress.meta_id
            AND progress.updated_at <= meta_marks.updated_at
        )
        AND NOT EXISTS (
          SELECT 1
          FROM dismissed_continue
          WHERE dismissed_continue.token_id = progress.token_id
            AND dismissed_continue.meta_id = progress.meta_id
            AND dismissed_continue.dismissed_at >= progress.updated_at
        )
    ) WHERE rn = 1
    ORDER BY updated_at DESC
    LIMIT @limit
  `).all({ '@tokenId': tokenId, '@limit': limit, '@type': type ?? null }) as ContinueDbRow[]

  return rows.map(toContinueItem)
}

export async function listRecent(
  db: Database,
  tokenId: number,
  limit: number | null = 100,
): Promise<ContinueItem[]> {
  const rows = await db.query(`
    SELECT meta_id, type, season, episode, episode_title, position_ms, duration_ms, state, updated_at,
      progress_percent
    FROM (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY meta_id ORDER BY updated_at DESC) AS rn
      FROM progress
      WHERE token_id = @tokenId
    ) WHERE rn = 1
    ORDER BY updated_at DESC
    LIMIT @limit
  `).all({ '@tokenId': tokenId, '@limit': limit ?? -1 }) as ContinueDbRow[]

  return rows.map(toContinueItem)
}

export async function listItemProgress(
  db: Database,
  tokenId: number,
  metaId: string,
): Promise<ProgressRow[]> {
  const rows = await db.query(`
    SELECT token_id, video_id, meta_id, type, season, episode, episode_title,
      position_ms, duration_ms, state, updated_at, progress_percent
    FROM progress
    WHERE token_id = ? AND meta_id = ?
    ORDER BY season NULLS FIRST, episode NULLS FIRST, updated_at DESC
  `).all(tokenId, metaId) as ProgressDbRow[]

  return rows.map(toProgressRow)
}
