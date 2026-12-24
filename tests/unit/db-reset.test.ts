import { describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { resetAllData } from '../../src/db/reset'

const timestamp = '2026-12-24T00:00:00.000Z'
const APPLICATION_TABLES = [
  'custom_catalog_items',
  'custom_catalogs',
  'watchlist_items',
  'series_follows',
  'dismissed_continue',
  'meta_marks',
  'library_items',
  'events',
  'progress',
  'items',
  'tokens',
  'trakt_account',
  'app_settings',
]

async function countRows(db: ReturnType<typeof openDatabase>, table: string): Promise<number> {
  const row = await db.query<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`).get()
  return row?.count ?? 0
}

describe('resetAllData', () => {
  it('clears every application table while preserving migrations', async () => {
    const db = openDatabase(':memory:')
    try {
      await migrate(db)
      await db.query(
        "INSERT INTO tokens (id, token_hash, token_value, label, created_at) VALUES (1, 'hash', 'raw', 'primary', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO items (meta_id, type, name, fetched_at) VALUES ('tt1', 'movie', 'Film', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO progress (token_id, video_id, meta_id, type, state, updated_at) VALUES (1, 'tt1', 'tt1', 'movie', 'watched', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO library_items (token_id, meta_id, in_library, updated_at) VALUES (1, 'tt1', 1, ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO meta_marks (token_id, meta_id, state, updated_at) VALUES (1, 'tt1', 'watched', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO events (token_id, resource, action, type, meta_id, created_at) VALUES (1, 'library', 'put', 'movie', 'tt1', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO watchlist_items (token_id, meta_id, type, added_at) VALUES (1, 'tt1', 'movie', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO series_follows (token_id, meta_id, state, updated_at) VALUES (1, 'tt2', 'followed', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO dismissed_continue (token_id, meta_id, dismissed_at) VALUES (1, 'tt3', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO custom_catalogs (id, token_id, name, type, created_at, updated_at) VALUES (1, 1, 'Favorites', 'movie', ?, ?)",
      ).run(timestamp, timestamp)
      await db.query(
        "INSERT INTO custom_catalog_items (catalog_id, meta_id, position, added_at) VALUES (1, 'tt1', 0, ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO trakt_account (singleton_id, username, access_token, refresh_token, expires_at) VALUES (1, 'viewer', 'access', 'refresh', ?)",
      ).run(timestamp)
      await db.query(
        "INSERT INTO app_settings (singleton_id, tmdb_api_key, updated_at) VALUES (1, 'key', ?)",
      ).run(timestamp)

      await resetAllData(db)

      for (const table of APPLICATION_TABLES) {
        expect(await countRows(db, table)).toBe(0)
      }
      expect(await countRows(db, 'schema_migrations')).toBeGreaterThan(0)
    } finally {
      await db.close()
    }
  })
})
