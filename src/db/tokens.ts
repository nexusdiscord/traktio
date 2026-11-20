import type Database from 'better-sqlite3'
import { hashToken } from '../domain/token'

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

export function createToken(
  db: Database.Database,
  tokenHash: string,
  now: string,
  label?: string | null,
): TokenRecord {
  const info = db
    .prepare('INSERT INTO tokens (token_hash, label, created_at) VALUES (?, ?, ?)')
    .run(tokenHash, label ?? null, now)

  return {
    id: Number(info.lastInsertRowid),
    tokenHash,
    label: label ?? null,
    createdAt: now,
    lastSeenAt: null,
  }
}

export function findTokenByHash(
  db: Database.Database,
  hash: string,
): TokenRecord | null {
  const row = db
    .prepare(
      'SELECT id, token_hash, label, created_at, last_seen_at FROM tokens WHERE token_hash = ?',
    )
    .get(hash) as TokenRow | undefined

  return row ? toRecord(row) : null
}

export function findTokenIdByRawToken(
  db: Database.Database,
  raw: string,
  now: string = new Date().toISOString(),
): number | null {
  if (typeof raw !== 'string' || raw === '') {
    return null
  }

  const record = findTokenByHash(db, hashToken(raw))
  if (!record) {
    return null
  }

  touchToken(db, record.id, now)
  return record.id
}

export function touchToken(db: Database.Database, id: number, now: string): void {
  db.prepare('UPDATE tokens SET last_seen_at = ? WHERE id = ?').run(now, id)
}
