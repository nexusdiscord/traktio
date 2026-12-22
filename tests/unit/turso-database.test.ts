import { describe, expect, it } from 'bun:test'
import {
  createTursoDatabase,
  type LibsqlClientLike,
  type LibsqlResultLike,
  type LibsqlTransactionLike,
} from '../../src/db/turso'

class FakeTransaction implements LibsqlTransactionLike {
  executed: Array<{ sql: string; args: unknown[] }> = []
  committed = false
  rolledBack = false
  closed = false

  constructor(private readonly result: (sql: string, args: unknown[]) => LibsqlResultLike) {}

  async execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike> {
    const sql = typeof query === 'string' ? query : query.sql
    const values = typeof query === 'string' ? args ?? [] : query.args
    this.executed.push({ sql, args: values })
    return this.result(sql, values)
  }

  async commit(): Promise<void> {
    this.committed = true
  }

  async rollback(): Promise<void> {
    this.rolledBack = true
  }

  close(): void {
    this.closed = true
  }
}

class FakeClient implements LibsqlClientLike {
  executed: Array<{ sql: string; args: unknown[] }> = []
  transactions: FakeTransaction[] = []

  constructor(private readonly result: (sql: string, args: unknown[]) => LibsqlResultLike) {}

  async execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike> {
    const sql = typeof query === 'string' ? query : query.sql
    const values = typeof query === 'string' ? args ?? [] : query.args
    this.executed.push({ sql, args: values })
    return this.result(sql, values)
  }

  async transaction(): Promise<FakeTransaction> {
    const tx = new FakeTransaction(this.result)
    this.transactions.push(tx)
    return tx
  }

  close(): void {}
}

function rows(columns: string[], values: unknown[][]): LibsqlResultLike {
  return { columns, rows: values, rowsAffected: 0, lastInsertRowid: 0 }
}

describe('Turso database adapter', () => {
  it('maps rows and write metadata', async () => {
    const client = new FakeClient((sql) => {
      if (sql.startsWith('SELECT')) return rows(['id', 'name'], [[1, 'Alpha']])
      return { columns: [], rows: [], rowsAffected: 1, lastInsertRowid: 9 }
    })
    const db = createTursoDatabase('libsql://example.turso.io', 'token', client)

    expect(await db.query('SELECT id, name FROM items').get()).toEqual({ id: 1, name: 'Alpha' })
    expect(await db.query('SELECT id, name FROM items').all()).toEqual([{ id: 1, name: 'Alpha' }])
    expect(await db.query('INSERT INTO items (name) VALUES (?)').run('Alpha')).toEqual({
      changes: 1,
      lastInsertRowid: 9,
    })
  })

  it('normalizes named parameters to positional arguments', async () => {
    const client = new FakeClient(() => ({ columns: [], rows: [], rowsAffected: 1, lastInsertRowid: 0 }))
    const db = createTursoDatabase('libsql://example.turso.io', 'token', client)

    await db.query('DELETE FROM events WHERE created_at < @cutoff').run({ '@cutoff': '2026-06-01' })

    expect(client.executed).toEqual([
      { sql: 'DELETE FROM events WHERE created_at < ?', args: ['2026-06-01'] },
    ])
  })

  it('executes multi-statement SQL as separate statements', async () => {
    const client = new FakeClient(() => ({ columns: [], rows: [], rowsAffected: 0, lastInsertRowid: 0 }))
    const db = createTursoDatabase('libsql://example.turso.io', 'token', client)

    await db.exec('CREATE TABLE a (id INTEGER); CREATE TABLE b (id INTEGER);')

    expect(client.executed.map((entry) => entry.sql)).toEqual([
      'CREATE TABLE a (id INTEGER)',
      'CREATE TABLE b (id INTEGER)',
    ])
  })

  it('commits and rolls back transactions', async () => {
    const client = new FakeClient(() => ({ columns: [], rows: [], rowsAffected: 1, lastInsertRowid: 0 }))
    const db = createTursoDatabase('libsql://example.turso.io', 'token', client)

    await db.transaction(async (tx) => {
      await tx.query('INSERT INTO items (name) VALUES (?)').run('Committed')
    })
    expect(client.transactions[0]?.committed).toBe(true)
    expect(client.transactions[0]?.executed[0]?.args).toEqual(['Committed'])

    await expect(db.transaction(async (tx) => {
      await tx.query('INSERT INTO items (name) VALUES (?)').run('Rolled back')
      throw new Error('boom')
    })).rejects.toThrow('boom')
    expect(client.transactions[1]?.rolledBack).toBe(true)
    expect(client.transactions[1]?.closed).toBe(true)
  })
})