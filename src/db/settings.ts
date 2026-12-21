import type { Database } from 'bun:sqlite'

export type TmdbKeySource = 'settings' | 'environment' | null

export interface TmdbKeyStatus {
  configured: boolean
  source: TmdbKeySource
}

interface SettingsRow {
  tmdb_api_key: string | null
  mdblist_api_key: string | null
}

export function getStoredTmdbApiKey(db: Database): string | null {
  const row = db.query('SELECT tmdb_api_key FROM app_settings WHERE singleton_id = 1').get() as SettingsRow | undefined
  const key = row?.tmdb_api_key?.trim()
  return key ? key : null
}

export function getEffectiveTmdbApiKey(db: Database, environmentKey?: string): string | null {
  const stored = getStoredTmdbApiKey(db)
  if (stored) return stored
  const fallback = environmentKey?.trim()
  return fallback ? fallback : null
}

export function getTmdbKeyStatus(db: Database, environmentKey?: string): TmdbKeyStatus {
  if (getStoredTmdbApiKey(db)) return { configured: true, source: 'settings' }
  if (environmentKey?.trim()) return { configured: true, source: 'environment' }
  return { configured: false, source: null }
}

export function saveTmdbApiKey(db: Database, apiKey: string, now = new Date().toISOString()): void {
  const trimmed = apiKey.trim()
  if (!trimmed) return
  db.query(`
    INSERT INTO app_settings (singleton_id, tmdb_api_key, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(singleton_id) DO UPDATE SET
      tmdb_api_key = excluded.tmdb_api_key,
      updated_at = excluded.updated_at
  `).run(trimmed, now)
}

export function removeStoredTmdbApiKey(db: Database): void {
  db.query('UPDATE app_settings SET tmdb_api_key = NULL WHERE singleton_id = 1').run()
}

export type MdblistKeySource = TmdbKeySource

export interface MdblistKeyStatus {
  configured: boolean
  source: MdblistKeySource
}

export function getStoredMdblistApiKey(db: Database): string | null {
  const row = db.query('SELECT mdblist_api_key FROM app_settings WHERE singleton_id = 1').get() as SettingsRow | undefined
  const key = row?.mdblist_api_key?.trim()
  return key ? key : null
}

export function getEffectiveMdblistApiKey(db: Database, environmentKey?: string): string | null {
  const stored = getStoredMdblistApiKey(db)
  if (stored) return stored
  const fallback = environmentKey?.trim()
  return fallback ? fallback : null
}

export function getMdblistKeyStatus(db: Database, environmentKey?: string): MdblistKeyStatus {
  if (getStoredMdblistApiKey(db)) return { configured: true, source: 'settings' }
  if (environmentKey?.trim()) return { configured: true, source: 'environment' }
  return { configured: false, source: null }
}

export function saveMdblistApiKey(db: Database, apiKey: string, now = new Date().toISOString()): void {
  const trimmed = apiKey.trim()
  if (!trimmed) return
  db.query(`
    INSERT INTO app_settings (singleton_id, mdblist_api_key, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(singleton_id) DO UPDATE SET
      mdblist_api_key = excluded.mdblist_api_key,
      updated_at = excluded.updated_at
  `).run(trimmed, now)
}

export function removeStoredMdblistApiKey(db: Database): void {
  db.query('UPDATE app_settings SET mdblist_api_key = NULL WHERE singleton_id = 1').run()
}

export function isTraktAutoSyncEnabled(db: Database): boolean {
  const row = db.query('SELECT trakt_auto_sync FROM app_settings WHERE singleton_id = 1').get() as
    | { trakt_auto_sync: number }
    | undefined
  return row ? row.trakt_auto_sync !== 0 : true
}

export function setTraktAutoSyncEnabled(
  db: Database,
  enabled: boolean,
  now = new Date().toISOString(),
): void {
  db.query(`
    INSERT INTO app_settings (singleton_id, trakt_auto_sync, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(singleton_id) DO UPDATE SET
      trakt_auto_sync = excluded.trakt_auto_sync,
      updated_at = excluded.updated_at
  `).run(enabled ? 1 : 0, now)
}

export function getWatchlistPosition(db: Database): number {
  const row = db.query('SELECT watchlist_position FROM app_settings WHERE singleton_id = 1')
    .get() as { watchlist_position: number } | undefined
  return row?.watchlist_position ?? 0
}

export function setWatchlistPosition(
  db: Database,
  position: number,
  now = new Date().toISOString(),
): void {
  db.query(`
    INSERT INTO app_settings (singleton_id, watchlist_position, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(singleton_id) DO UPDATE SET
      watchlist_position = excluded.watchlist_position,
      updated_at = excluded.updated_at
  `).run(position, now)
}

export function isWatchlistEnabled(db: Database): boolean {
  const row = db.query('SELECT watchlist_enabled FROM app_settings WHERE singleton_id = 1')
    .get() as { watchlist_enabled: number } | undefined
  return row ? row.watchlist_enabled !== 0 : true
}

export function setWatchlistEnabled(
  db: Database,
  enabled: boolean,
  now = new Date().toISOString(),
): void {
  db.query(`
    INSERT INTO app_settings (singleton_id, watchlist_enabled, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(singleton_id) DO UPDATE SET
      watchlist_enabled = excluded.watchlist_enabled,
      updated_at = excluded.updated_at
  `).run(enabled ? 1 : 0, now)
}
