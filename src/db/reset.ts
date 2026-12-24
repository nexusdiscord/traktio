import type { Database } from './database'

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
] as const

export async function resetAllData(db: Database): Promise<void> {
  await db.batch(APPLICATION_TABLES.map((table) => ({ sql: `DELETE FROM ${table}` })))
}
