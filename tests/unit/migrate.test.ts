import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'

let db: Database.Database | undefined
const temporaryDirs: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'traktio-migrate-'))
  temporaryDirs.push(dir)
  return dir
}

afterEach(() => {
  db?.close()
  db = undefined
  for (const dir of temporaryDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('migrate', () => {
  it('membuat semua tabel dan idempoten', () => {
    db = openDatabase(':memory:')
    migrate(db)
    migrate(db)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r: any) => r.name)
    expect(tables).toEqual(expect.arrayContaining(['tokens', 'items', 'progress', 'library_items', 'meta_marks', 'events']))
    expect(db.pragma('user_version', { simple: true })).toBe(1)
  })

  it('membuat kolom wajib dengan default yang benar', () => {
    db = openDatabase(':memory:')
    migrate(db)

    const columns = (table: string) =>
      db!.prepare(`PRAGMA table_info(${table})`).all() as Array<{
        name: string; notnull: number; dflt_value: string | null; pk: number
      }>

    const progress = columns('progress')
    expect(progress.find((column) => column.name === 'position_ms')).toMatchObject({ notnull: 1, dflt_value: '0' })
    expect(progress.find((column) => column.name === 'duration_ms')).toMatchObject({ notnull: 1, dflt_value: '0' })
    expect(progress.filter((column) => column.pk > 0).map((column) => column.name).sort())
      .toEqual(['token_id', 'video_id'])

    expect(columns('tokens').find((column) => column.name === 'last_seen_at')).toMatchObject({ notnull: 0, dflt_value: null })
    expect(columns('meta_marks').filter((column) => column.pk > 0).map((column) => column.name).sort())
      .toEqual(['meta_id', 'token_id'])
  })

  it('membuat semua indeks yang dijanjikan skema', () => {
    db = openDatabase(':memory:')
    migrate(db)

    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL")
      .all().map((row: any) => row.name)

    expect(indexes.sort()).toEqual([
      'idx_events_token_created',
      'idx_meta_marks_meta',
      'idx_progress_token_updated',
    ])
  })

  it('menegakkan unique pada token_hash', () => {
    db = openDatabase(':memory:')
    migrate(db)
    db.prepare('INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)').run('h', '2026-11-19T00:00:00.000Z')

    expect(() =>
      db!.prepare('INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)').run('h', '2026-11-19T00:00:00.000Z'),
    ).toThrow(/UNIQUE/)
  })

  it('me-rollback seluruh migrasi bila salah satu pernyataan gagal', () => {
    const dir = tempDir()
    writeFileSync(path.join(dir, '001_good.sql'), 'CREATE TABLE good (id INTEGER PRIMARY KEY);')
    writeFileSync(path.join(dir, '002_broken.sql'), [
      'CREATE TABLE partly (id INTEGER PRIMARY KEY);',
      'CREATE TABLE definitely invalid syntax;',
    ].join('\n'))
    db = openDatabase(':memory:')

    expect(() => migrate(db!, dir)).toThrow()
    // Migrations are per-file transactions: 001 stays applied, 002 rolls back whole.
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row: any) => row.name)
    expect(tables).toContain('good')
    expect(tables).not.toContain('partly')
  })

  it('mengabaikan file yang bukan pola migrasi dan menjalankan versi berurutan', () => {
    const dir = tempDir()
    writeFileSync(path.join(dir, '001_a.sql'), 'CREATE TABLE a (id INTEGER PRIMARY KEY);')
    writeFileSync(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id INTEGER PRIMARY KEY);')
    writeFileSync(path.join(dir, 'notes.txt'), 'ignore me')
    writeFileSync(path.join(dir, '003_c.sql.bak'), 'CREATE TABLE c (id INTEGER PRIMARY KEY);')
    db = openDatabase(':memory:')

    migrate(db, dir)

    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row: any) => row.name)
    expect(tables).toEqual(expect.arrayContaining(['a', 'b']))
    expect(tables).not.toContain('c')
    expect(db.pragma('user_version', { simple: true })).toBe(2)
  })

  it('mengaktifkan WAL untuk database berbasis file', () => {
    const dir = tempDir()
    db = openDatabase(path.join(dir, 'wal.db'))
    migrate(db)

    expect(db.pragma('journal_mode', { simple: true })).toBe('wal')
    expect(readdirSync(dir).some((name) => name.endsWith('-wal'))).toBe(true)
  })

  it('mengaktifkan foreign keys', () => {
    db = openDatabase(':memory:')
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})
