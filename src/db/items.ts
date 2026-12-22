import type { Database } from './database'
import type { CachedMeta } from '../metadata/types'

interface ItemDbRow {
  meta_id: string
  type: CachedMeta['type']
  name: string | null
  poster: string | null
  background: string | null
  release_info: string | null
  videos_json: string | null
  next_episode_json: string | null
  tmdb_id: number | null
  tmdb_checked_at: string | null
  mdblist_checked_at: string | null
  rating: number | null
  scores_json: string | null
  details_json: string | null
  fetched_at: string
}

function toCachedMeta(row: ItemDbRow): CachedMeta {
  let videos: CachedMeta['videos'] = null
  let nextEpisode: CachedMeta['nextEpisode']
  let scores: CachedMeta['scores']
  let details: CachedMeta['details'] = null
  if (row.videos_json !== null) {
    try {
      videos = JSON.parse(row.videos_json) as CachedMeta['videos']
    } catch {
      videos = null
    }
  }
  if (row.next_episode_json !== null) {
    try {
      nextEpisode = JSON.parse(row.next_episode_json) as CachedMeta['nextEpisode']
    } catch {
      nextEpisode = undefined
    }
  }
  if (row.scores_json !== null) {
    try {
      scores = JSON.parse(row.scores_json) as CachedMeta['scores']
    } catch {
      scores = undefined
    }
  }
  if (row.details_json !== null) {
    try {
      details = JSON.parse(row.details_json) as CachedMeta['details']
    } catch {
      details = null
    }
  }

  return {
    metaId: row.meta_id,
    type: row.type,
    name: row.name ?? row.meta_id,
    poster: row.poster,
    background: row.background,
    releaseInfo: row.release_info,
    videos,
    ...(nextEpisode !== undefined ? { nextEpisode } : {}),
    ...(row.tmdb_id !== null ? { tmdbId: row.tmdb_id } : {}),
    ...(row.tmdb_checked_at !== null ? { tmdbCheckedAt: row.tmdb_checked_at } : {}),
    ...(row.mdblist_checked_at !== null ? { mdblistCheckedAt: row.mdblist_checked_at } : {}),
    ...(row.rating !== null ? { rating: row.rating } : {}),
    ...(scores != null ? { scores } : {}),
    ...(details !== null ? { details } : {}),
    fetchedAt: row.fetched_at,
  }
}

export async function getItem(db: Database, metaId: string): Promise<CachedMeta | null> {
  const row = await db.query(`
    SELECT meta_id, type, name, poster, background, release_info, videos_json, next_episode_json,
      tmdb_id, tmdb_checked_at, mdblist_checked_at, rating, scores_json, details_json, fetched_at
    FROM items
    WHERE meta_id = ?
  `).get(metaId) as ItemDbRow | undefined

  return row ? toCachedMeta(row) : null
}

export async function getItemsByIds(db: Database, metaIds: string[]): Promise<Map<string, CachedMeta>> {
  const unique = [...new Set(metaIds)]
  if (unique.length === 0) return new Map()
  const placeholders = unique.map(() => '?').join(', ')
  const rows = await db.query(`
    SELECT meta_id, type, name, poster, background, release_info, videos_json, next_episode_json,
      tmdb_id, tmdb_checked_at, mdblist_checked_at, rating, scores_json, details_json, fetched_at
    FROM items
    WHERE meta_id IN (${placeholders})
  `).all(...unique) as ItemDbRow[]
  return new Map(rows.map((row) => [row.meta_id, toCachedMeta(row)]))
}

const ITEM_UPSERT_SQL = `
  INSERT INTO items (
    meta_id, type, name, poster, background, release_info, videos_json, next_episode_json,
    tmdb_id, tmdb_checked_at, mdblist_checked_at, rating, scores_json, details_json, fetched_at
  ) VALUES (
    @metaId, @type, @name, @poster, @background, @releaseInfo, @videosJson, @nextEpisodeJson,
    @tmdbId, @tmdbCheckedAt, @mdblistCheckedAt, @rating, @scoresJson, @detailsJson, @fetchedAt
  )
  ON CONFLICT(meta_id) DO UPDATE SET
    type = excluded.type,
    name = excluded.name,
    poster = excluded.poster,
    background = excluded.background,
    release_info = excluded.release_info,
    videos_json = excluded.videos_json,
    next_episode_json = excluded.next_episode_json,
    tmdb_id = COALESCE(excluded.tmdb_id, items.tmdb_id),
    tmdb_checked_at = excluded.tmdb_checked_at,
    mdblist_checked_at = excluded.mdblist_checked_at,
    rating = excluded.rating,
    scores_json = excluded.scores_json,
    details_json = excluded.details_json,
    fetched_at = excluded.fetched_at
`

export function itemUpsertStatement(item: CachedMeta): {
  sql: string
  params: Record<string, unknown>
} {
  return {
    sql: ITEM_UPSERT_SQL,
    params: {
      '@metaId': item.metaId,
      '@type': item.type,
      '@name': item.name,
      '@poster': item.poster,
      '@background': item.background,
      '@releaseInfo': item.releaseInfo,
      '@videosJson': item.videos === null ? null : JSON.stringify(item.videos),
      '@nextEpisodeJson': item.nextEpisode === undefined ? null : JSON.stringify(item.nextEpisode),
      '@tmdbId': item.tmdbId ?? null,
      '@tmdbCheckedAt': item.tmdbCheckedAt ?? null,
      '@mdblistCheckedAt': item.mdblistCheckedAt ?? null,
      '@rating': item.rating ?? null,
      '@scoresJson': item.scores == null ? null : JSON.stringify(item.scores),
      '@detailsJson': item.details == null ? null : JSON.stringify(item.details),
      '@fetchedAt': item.fetchedAt,
    },
  }
}

export async function upsertItem(db: Database, item: CachedMeta): Promise<void> {
  const statement = itemUpsertStatement(item)
  await db.query(statement.sql).run(statement.params)
}

export async function clearTmdbChecks(db: Database): Promise<void> {
  await db.run('UPDATE items SET tmdb_checked_at = NULL')
}

export async function clearMdblistChecks(db: Database): Promise<void> {
  await db.run('UPDATE items SET mdblist_checked_at = NULL')
}
