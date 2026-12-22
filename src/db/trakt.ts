import type { Database } from './database'

export interface TraktAccount {
  username: string
  accessToken: string
  refreshToken: string
  expiresAt: string
  lastAttemptAt: string | null
  lastSyncedAt: string | null
  lastError: string | null
  importedCount: number
  updatedCount: number
  unchangedCount: number
  skippedCount: number
}

export interface TraktAccountStatus {
  connected: boolean
  username: string | null
  lastAttemptAt: string | null
  lastSyncedAt: string | null
  lastError: string | null
  importedCount: number
  updatedCount: number
  unchangedCount: number
  skippedCount: number
}

interface TraktAccountDbRow {
  username: string
  access_token: string
  refresh_token: string
  expires_at: string
  last_attempt_at: string | null
  last_synced_at: string | null
  last_error: string | null
  imported_count: number
  updated_count: number
  unchanged_count: number
  skipped_count: number
}

function toAccount(row: TraktAccountDbRow): TraktAccount {
  return {
    username: row.username,
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    expiresAt: row.expires_at,
    lastAttemptAt: row.last_attempt_at,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    importedCount: row.imported_count,
    updatedCount: row.updated_count,
    unchangedCount: row.unchanged_count,
    skippedCount: row.skipped_count,
  }
}

const SELECT_ACCOUNT = `
  SELECT username, access_token, refresh_token, expires_at, last_attempt_at, last_synced_at,
    last_error, imported_count, updated_count, unchanged_count, skipped_count
  FROM trakt_account WHERE singleton_id = 1
`

export async function getTraktAccount(db: Database): Promise<TraktAccount | null> {
  const row = await db.query(SELECT_ACCOUNT).get() as TraktAccountDbRow | undefined
  return row ? toAccount(row) : null
}

export async function getTraktAccountStatus(db: Database): Promise<TraktAccountStatus> {
  const account = await getTraktAccount(db)
  return {
    connected: account !== null,
    username: account?.username ?? null,
    lastAttemptAt: account?.lastAttemptAt ?? null,
    lastSyncedAt: account?.lastSyncedAt ?? null,
    lastError: account?.lastError ?? null,
    importedCount: account?.importedCount ?? 0,
    updatedCount: account?.updatedCount ?? 0,
    unchangedCount: account?.unchangedCount ?? 0,
    skippedCount: account?.skippedCount ?? 0,
  }
}

export async function saveTraktAccount(
  db: Database,
  account: Pick<TraktAccount, 'username' | 'accessToken' | 'refreshToken' | 'expiresAt'>,
): Promise<void> {
  await db.query(`
    INSERT INTO trakt_account (singleton_id, username, access_token, refresh_token, expires_at)
    VALUES (1, @username, @accessToken, @refreshToken, @expiresAt)
    ON CONFLICT(singleton_id) DO UPDATE SET
      username = excluded.username,
      access_token = excluded.access_token,
      refresh_token = excluded.refresh_token,
      expires_at = excluded.expires_at,
      last_error = NULL
  `).run({
    '@username': account.username,
    '@accessToken': account.accessToken,
    '@refreshToken': account.refreshToken,
    '@expiresAt': account.expiresAt,
  })
}

export async function updateTraktTokens(
  db: Database,
  tokens: Pick<TraktAccount, 'accessToken' | 'refreshToken' | 'expiresAt'>,
): Promise<void> {
  await db.query(`
    UPDATE trakt_account
    SET access_token = @accessToken, refresh_token = @refreshToken, expires_at = @expiresAt
    WHERE singleton_id = 1
  `).run({
    '@accessToken': tokens.accessToken,
    '@refreshToken': tokens.refreshToken,
    '@expiresAt': tokens.expiresAt,
  })
}

export async function recordTraktAttempt(db: Database, attemptedAt: string): Promise<void> {
  await db.query(`UPDATE trakt_account SET last_attempt_at = ?, last_error = NULL WHERE singleton_id = 1`)
    .run(attemptedAt)
}

export async function recordTraktSyncResult(
  db: Database,
  syncedAt: string,
  result: { imported: number; updated: number; unchanged: number; skipped: number },
): Promise<void> {
  await db.query(`
    UPDATE trakt_account SET
      last_attempt_at = @syncedAt,
      last_synced_at = @syncedAt,
      last_error = NULL,
      imported_count = @imported,
      updated_count = @updated,
      unchanged_count = @unchanged,
      skipped_count = @skipped
    WHERE singleton_id = 1
  `).run({
    '@syncedAt': syncedAt,
    '@imported': result.imported,
    '@updated': result.updated,
    '@unchanged': result.unchanged,
    '@skipped': result.skipped,
  })
}

export async function recordTraktSyncError(db: Database, attemptedAt: string, message: string): Promise<void> {
  await db.query(`UPDATE trakt_account SET last_attempt_at = ?, last_error = ? WHERE singleton_id = 1`)
    .run(attemptedAt, message.slice(0, 240))
}

export async function clearTraktAccount(db: Database): Promise<void> {
  await db.query('DELETE FROM trakt_account WHERE singleton_id = 1').run()
}
