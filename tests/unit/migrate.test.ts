import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'

let db: Database.Database
afterEach(() => db?.close())

describe('migrate', () => {
  it('membuat semua tabel dan idempoten', () => {
    db = openDatabase(':memory:')
    migrate(db)
    migrate(db)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r: any) => r.name)
    expect(tables).toEqual(expect.arrayContaining(['tokens', 'items', 'progress', 'library_items', 'meta_marks', 'events']))
    expect(db.pragma('user_version', { simple: true })).toBe(1)
  })
  it('mengaktifkan foreign keys', () => {
    db = openDatabase(':memory:')
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})
