import { Database as BunSqliteDatabase } from 'bun:sqlite'
import type { D1DatabaseLike, D1PreparedStatementLike, D1ResultLike } from '../../src/db/d1'

/**
 * Mirrors the D1 restrictions the app has to respect: only positional (?) and
 * ordered (?NNN) parameters, no transaction control statements, and no
 * `PRAGMA user_version`. `batch()` commits atomically like D1 does.
 */
function assertD1Sql(sql: string): void {
  const trimmed = sql.trimStart()
  if (/^(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(trimmed)) {
    throw new Error(`D1 rejected transaction control statement: ${trimmed.slice(0, 40)}`)
  }
  if (/^PRAGMA\s+user_version\b/i.test(trimmed)) {
    throw new Error('D1 does not support PRAGMA user_version')
  }

  let quote: "'" | '"' | '`' | ']' | null = null
  let lineComment = false
  let blockComment = false
  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!
    const next = sql[index + 1]
    if (lineComment) {
      if (char === '\n') lineComment = false
      continue
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false
        index += 1
      }
      continue
    }
    if (quote !== null) {
      if (quote === ']') {
        if (char === ']') quote = null
      } else if (char === quote) {
        if (next === quote) index += 1
        else quote = null
      }
      continue
    }
    if (char === '-' && next === '-') {
      lineComment = true
      index += 1
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      index += 1
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      continue
    }
    if (char === '[') {
      quote = ']'
      continue
    }
    if ((char === ':' || char === '@' || char === '$') && next !== undefined && /[A-Za-z_]/.test(next)) {
      throw new Error(`D1 only supports positional parameters: ${sql.trim().slice(0, 60)}`)
    }
  }
}

export class SimulatedD1PreparedStatement implements D1PreparedStatementLike {
  constructor(
    private readonly owner: SimulatedD1Database,
    readonly sql: string,
    readonly params: unknown[] = [],
  ) {}

  bind(...values: unknown[]): D1PreparedStatementLike {
    return new SimulatedD1PreparedStatement(this.owner, this.sql, values)
  }

  async first<R = unknown>(columnName?: string): Promise<R | null> {
    const row = this.owner.raw.query(this.sql).get(...(this.params as never[])) as
      Record<string, unknown> | null | undefined
    if (row === null || row === undefined) return null
    if (columnName !== undefined) return (row[columnName] ?? null) as R
    return row as R
  }

  async all<R = Record<string, unknown>>(): Promise<D1ResultLike<R>> {
    const results = this.owner.raw.query(this.sql).all(...(this.params as never[])) as R[]
    return { results, success: true, meta: { changes: 0, last_row_id: 0 } }
  }

  async run(): Promise<D1ResultLike> {
    const result = this.owner.raw.query(this.sql).run(...(this.params as never[]))
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(result.changes),
        last_row_id: Number(result.lastInsertRowid),
      },
    }
  }
}

export class SimulatedD1Database implements D1DatabaseLike {
  readonly raw: BunSqliteDatabase

  constructor() {
    this.raw = new BunSqliteDatabase(':memory:')
    this.raw.run('PRAGMA foreign_keys = ON')
  }

  prepare(sql: string): D1PreparedStatementLike {
    assertD1Sql(sql)
    return new SimulatedD1PreparedStatement(this, sql)
  }

  async batch(statements: D1PreparedStatementLike[]): Promise<D1ResultLike[]> {
    this.raw.run('BEGIN')
    try {
      const results: D1ResultLike[] = []
      for (const statement of statements) results.push(await statement.run())
      this.raw.run('COMMIT')
      return results
    } catch (error) {
      this.raw.run('ROLLBACK')
      throw error
    }
  }

  async exec(sql: string): Promise<{ count: number }> {
    assertD1Sql(sql)
    this.raw.exec(sql)
    return { count: 1 }
  }

  close(): void {
    this.raw.close()
  }
}

export function createSimulatedD1(): SimulatedD1Database {
  return new SimulatedD1Database()
}
