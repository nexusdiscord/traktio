import { Database as BunSqliteDatabase } from 'bun:sqlite'
import type { Database } from './database'
import { createSqliteDatabase } from './sqlite'

export type { Database, RunResult, SqlStatement } from './database'

export function openDatabase(path: string): Database {
  const raw = new BunSqliteDatabase(path)

  if (path !== ':memory:') {
    raw.run('PRAGMA journal_mode = WAL')
  }
  raw.run('PRAGMA foreign_keys = ON')
  raw.run('PRAGMA busy_timeout = 5000')

  return createSqliteDatabase(raw)
}
