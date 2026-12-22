import { Database as BunSqliteDatabase } from 'bun:sqlite'
import type { BatchStatement, Database, RunResult, SqlStatement } from './database'

function toRunResult(result: { changes: number | bigint; lastInsertRowid: number | bigint }): RunResult {
  return {
    changes: Number(result.changes),
    lastInsertRowid: result.lastInsertRowid,
  }
}

class SqliteDatabase implements Database {
  readonly kind = 'sqlite'
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly raw: BunSqliteDatabase,
    private readonly serialize: boolean,
  ) {}

  private enqueue<T>(operation: () => T | Promise<T>): Promise<T> {
    if (!this.serialize) return Promise.resolve().then(operation)
    const next = this.queue.then(operation, operation)
    this.queue = next.then(() => undefined, () => undefined)
    return next
  }

  query<T = Record<string, unknown>>(sql: string): SqlStatement<T> {
    const execute = <R>(operation: () => R): Promise<R> => this.enqueue(operation)
    return {
      get: <R = T>(...params: unknown[]) =>
        execute(() => {
          const row = this.raw.query(sql).get(...(params as never[]))
          return (row === null || row === undefined ? undefined : row) as R | undefined
        }),
      all: <R = T>(...params: unknown[]) =>
        execute(() => this.raw.query(sql).all(...(params as never[])) as R[]),
      run: (...params: unknown[]) =>
        execute(() => toRunResult(this.raw.query(sql).run(...(params as never[])))),
    }
  }

  run(sql: string, ...params: unknown[]): Promise<RunResult> {
    return this.enqueue(() => toRunResult(this.raw.run(sql, ...(params as never[]))))
  }

  exec(sql: string): Promise<void> {
    return this.enqueue(() => {
      this.raw.run(sql)
    })
  }

  private runBatch(statements: BatchStatement[]): void {
    for (const statement of statements) {
      const prepared = this.raw.query(statement.sql)
      if (statement.params === undefined) prepared.run()
      else if (Array.isArray(statement.params)) prepared.run(...(statement.params as never[]))
      else prepared.run(statement.params as never)
    }
  }

  batch(statements: BatchStatement[]): Promise<void> {
    if (statements.length === 0) return Promise.resolve()
    if (!this.serialize) {
      this.runBatch(statements)
      return Promise.resolve()
    }
    return this.enqueue(() => {
      this.raw.run('BEGIN')
      try {
        this.runBatch(statements)
        this.raw.run('COMMIT')
      } catch (error) {
        this.raw.run('ROLLBACK')
        throw error
      }
    })
  }

  transaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      this.raw.run('BEGIN')
      try {
        const tx = new SqliteDatabase(this.raw, false)
        const result = await fn(tx)
        this.raw.run('COMMIT')
        return result
      } catch (error) {
        this.raw.run('ROLLBACK')
        throw error
      }
    })
  }

  close(): void {
    this.raw.close()
  }
}

export function createSqliteDatabase(raw: BunSqliteDatabase): Database {
  return new SqliteDatabase(raw, true)
}
