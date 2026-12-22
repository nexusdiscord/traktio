import { afterEach, describe, expect, it } from 'bun:test'
import { openDatabase, type Database } from '../../src/db'

describe('Database adapter', () => {
  let db: Database | undefined

  afterEach(async () => {
    await db?.close()
    db = undefined
  })

  it('runs queries and returns rows and write metadata', async () => {
    db = openDatabase(':memory:')
    await db.run('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)')

    const inserted = await db.query('INSERT INTO items (name) VALUES (?)').run('Alpha')
    expect(Number(inserted.lastInsertRowid)).toBe(1)
    expect(inserted.changes).toBe(1)
    expect(await db.query('SELECT id, name FROM items WHERE name = ?').get('Alpha')).toEqual({
      id: 1,
      name: 'Alpha',
    })
    expect(await db.query('SELECT id, name FROM items').all()).toEqual([
      { id: 1, name: 'Alpha' },
    ])

    const updated = await db.run('UPDATE items SET name = ? WHERE id = ?', 'Beta', 1)
    expect(updated.changes).toBe(1)
    expect(await db.query('SELECT name FROM items WHERE id = ?').get(1)).toEqual({ name: 'Beta' })
  })

  it('returns undefined when no row matches', async () => {
    db = openDatabase(':memory:')
    await db.run('CREATE TABLE items (id INTEGER PRIMARY KEY)')

    expect(await db.query('SELECT id FROM items WHERE id = ?').get(1)).toBeUndefined()
  })

  it('supports named parameters', async () => {
    db = openDatabase(':memory:')
    await db.exec('CREATE TABLE events (id INTEGER PRIMARY KEY, created_at TEXT)')
    await db.query('INSERT INTO events (created_at) VALUES (?)').run('2026-01-01')
    await db.query('INSERT INTO events (created_at) VALUES (?)').run('2026-12-01')

    const result = await db
      .query('DELETE FROM events WHERE created_at < @cutoff')
      .run({ '@cutoff': '2026-06-01' })

    expect(result.changes).toBe(1)
    expect(await db.query('SELECT created_at FROM events').all()).toEqual([
      { created_at: '2026-12-01' },
    ])
  })

  it('executes multi-statement SQL', async () => {
    db = openDatabase(':memory:')

    await db.exec('CREATE TABLE first (id INTEGER PRIMARY KEY); CREATE TABLE second (id INTEGER PRIMARY KEY);')

    const tables = await db
      .query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>
    expect(tables.map((table) => table.name)).toEqual(['first', 'second'])
  })

  it('commits and rolls back transactions', async () => {
    db = openDatabase(':memory:')
    await db.run('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)')

    await db.transaction(async (tx) => {
      await tx.query('INSERT INTO items (name) VALUES (?)').run('Committed')
    })

    await expect(db.transaction(async (tx) => {
      await tx.query('INSERT INTO items (name) VALUES (?)').run('Rolled back')
      throw new Error('boom')
    })).rejects.toThrow('boom')

    expect(await db.query('SELECT name FROM items').all()).toEqual([{ name: 'Committed' }])
  })

  it('applies a batch atomically and supports named parameters', async () => {
    db = openDatabase(':memory:')
    await db.run('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)')

    await db.batch([
      { sql: 'INSERT INTO items (name) VALUES (@name)', params: { '@name': 'Alpha' } },
      { sql: 'INSERT INTO items (name) VALUES (?)', params: ['Beta'] },
    ])
    expect(await db.query('SELECT name FROM items ORDER BY id').all()).toEqual([
      { name: 'Alpha' },
      { name: 'Beta' },
    ])

    await expect(db.batch([
      { sql: 'INSERT INTO items (name) VALUES (?)', params: ['Gamma'] },
      { sql: 'INSERT INTO missing_table (name) VALUES (?)', params: ['Delta'] },
    ])).rejects.toThrow()
    expect(await db.query('SELECT name FROM items ORDER BY id').all()).toEqual([
      { name: 'Alpha' },
      { name: 'Beta' },
    ])
  })
})
