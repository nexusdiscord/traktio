import type { BatchStatement, Database, RunResult, SqlStatement } from './database'
import { normalizeParams } from './params'

/**
 * The subset of Cloudflare's D1 Workers binding used by the app. Keeping a
 * structural interface here avoids pulling the global Workers types into the
 * Bun-based typecheck.
 */
export interface D1ResultLike<T = Record<string, unknown>> {
  results?: T[]
  success?: boolean
  meta?: {
    changes?: number
    last_row_id?: number
  }
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike
  first<R = unknown>(): Promise<R | null>
  all<R = Record<string, unknown>>(): Promise<D1ResultLike<R>>
  run(): Promise<D1ResultLike>
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike
  batch(statements: D1PreparedStatementLike[]): Promise<unknown>
  exec(sql: string): Promise<unknown>
}

function toRunResult(result: D1ResultLike | undefined): RunResult {
  return {
    changes: result?.meta?.changes ?? 0,
    lastInsertRowid: result?.meta?.last_row_id ?? 0,
  }
}

class D1Database implements Database {
  readonly kind = 'd1' as const

  constructor(private readonly raw: D1DatabaseLike) {}

  private prepare(sql: string, params: unknown[]): D1PreparedStatementLike {
    const normalized = normalizeParams(sql, params)
    const statement = this.raw.prepare(normalized.sql)
    return normalized.args.length > 0 ? statement.bind(...normalized.args) : statement
  }

  query<T = Record<string, unknown>>(sql: string): SqlStatement<T> {
    return {
      get: async <R = T>(...params: unknown[]) => {
        const row = await this.prepare(sql, params).first<R>()
        return row ?? undefined
      },
      all: async <R = T>(...params: unknown[]) => {
        const result = await this.prepare(sql, params).all<R>()
        return result.results ?? []
      },
      run: async (...params: unknown[]) => toRunResult(await this.prepare(sql, params).run()),
    }
  }

  async run(sql: string, ...params: unknown[]): Promise<RunResult> {
    return toRunResult(await this.prepare(sql, params).run())
  }

  async exec(sql: string): Promise<void> {
    await this.raw.exec(sql)
  }

  async batch(statements: BatchStatement[]): Promise<void> {
    if (statements.length === 0) return
    const prepared = statements.map((statement) =>
      this.prepare(
        statement.sql,
        statement.params === undefined
          ? []
          : Array.isArray(statement.params) ? statement.params : [statement.params],
      ),
    )
    await this.raw.batch(prepared)
  }

  async transaction<T>(_fn: (tx: Database) => Promise<T>): Promise<T> {
    // D1 commits `batch()` atomically but rejects BEGIN/COMMIT and has no
    // interactive transactions. Callers must collect writes into one batch.
    throw new Error('Cloudflare D1 does not support interactive transactions; use batch() instead')
  }

  close(): void {}
}

export function createD1Database(binding: D1DatabaseLike): Database {
  if (
    !binding ||
    typeof binding.prepare !== 'function' ||
    typeof binding.batch !== 'function' ||
    typeof binding.exec !== 'function'
  ) {
    throw new Error('Cloudflare D1 binding "DB" is not configured')
  }
  return new D1Database(binding)
}
