import type { Database } from './database'
import { hashToken, verifyTokenHash } from '../domain/token'

export interface TokenRecord {
  id: number
  tokenHash: string
  label: string | null
  createdAt: string
  lastSeenAt: string | null
}

interface TokenRow {
  id: number
  token_hash: string
  label: string | null
  created_at: string
  last_seen_at: string | null
}

function toRecord(row: TokenRow): TokenRecord {
  return {
    id: row.id,
    tokenHash: row.token_hash,
    label: row.label,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  }
}

export async function createToken(
  db: Database,
  tokenHash: string,
  now: string,
  label?: string | null,
  tokenValue?: string | null,
): Promise<TokenRecord> {
  const info = await db
    .query('INSERT INTO tokens (token_hash, token_value, label, created_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash, tokenValue ?? null, label ?? null, now)

  return {
    id: Number(info.lastInsertRowid),
    tokenHash,
    label: label ?? null,
    createdAt: now,
    lastSeenAt: null,
  }
}

export async function hasAnyToken(db: Database): Promise<boolean> {
  return Boolean(await db.query('SELECT 1 AS present FROM tokens LIMIT 1').get())
}

/** Returns the internal single-tracking key without exposing or validating a raw token. */
export async function getPrimaryTrackingId(db: Database): Promise<number> {
  const row = await db.query('SELECT id FROM tokens ORDER BY id LIMIT 1').get() as { id: number } | undefined
  return row?.id ?? 1
}

export async function findPrimaryTrackingIdByRawToken(
  db: Database,
  raw: unknown,
  now: string = new Date().toISOString(),
): Promise<number | null> {
  if (typeof raw !== 'string' || raw.length === 0) return null
  const row = await db.query('SELECT id, token_hash FROM tokens ORDER BY id LIMIT 1').get() as
    { id: number; token_hash: string } | undefined
  if (!row || !verifyTokenHash(raw, row.token_hash)) return null
  await touchToken(db, row.id, now)
  return row.id
}

export async function regeneratePrimaryToken(
  db: Database,
  tokenHash: string,
  now: string,
  tokenValue?: string | null,
): Promise<number> {
  const primary = await db.query('SELECT id FROM tokens ORDER BY id LIMIT 1').get() as
    { id: number } | undefined
  if (!primary) return (await createToken(db, tokenHash, now, null, tokenValue)).id

  await db.query('UPDATE tokens SET token_hash = ?, token_value = COALESCE(?, token_value), last_seen_at = NULL WHERE id = ?')
    .run(tokenHash, tokenValue ?? null, primary.id)
  return primary.id
}

/** Raw primary token, kept only so the owner can see and copy the install URL again. */
export async function getPrimaryTokenValue(db: Database): Promise<string | null> {
  const row = await db.query('SELECT token_value FROM tokens ORDER BY id LIMIT 1').get() as
    { token_value: string | null } | undefined
  return row?.token_value ?? null
}

export async function findTokenByHash(
  db: Database,
  hash: string,
): Promise<TokenRecord | null> {
  const row = await db
    .query(
      'SELECT id, token_hash, label, created_at, last_seen_at FROM tokens WHERE token_hash = ?',
    )
    .get(hash) as TokenRow | undefined

  return row ? toRecord(row) : null
}

export async function findTokenIdByRawToken(
  db: Database,
  raw: string,
  now: string = new Date().toISOString(),
): Promise<number | null> {
  if (typeof raw !== 'string' || raw === '') {
    return null
  }

  const record = await findTokenByHash(db, hashToken(raw))
  if (!record) {
    return null
  }

  await touchToken(db, record.id, now)
  return record.id
}

export async function touchToken(db: Database, id: number, now: string): Promise<void> {
  await db.query('UPDATE tokens SET last_seen_at = ? WHERE id = ?').run(now, id)
}
