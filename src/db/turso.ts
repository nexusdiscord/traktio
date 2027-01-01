import { createClient } from '@libsql/client/web'
import type { BatchStatement, Database, RunResult, SqlStatement } from './database'
import { normalizeParams } from './params'
import { splitStatements } from './sql'

export interface LibsqlResultLike {
  columns: string[]
  rows: Array<Array<unknown> | Record<string, unknown>>
  rowsAffected: number
  lastInsertRowid?: number | bigint
}

export interface LibsqlTransactionLike {
  execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike>
  executeMultiple?(sql: string): Promise<void>
  batch?(statements: Array<{ sql: string; args: unknown[] }>): Promise<unknown>
  commit(): Promise<void>
  rollback(): Promise<void>
  close(): void
}

export interface LibsqlClientLike {
  execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike>
  executeMultiple?(sql: string): Promise<void>
  batch?(statements: Array<{ sql: string; args: unknown[] }>, mode?: string): Promise<unknown>
  transaction?(mode?: 'write' | 'read' | 'deferred'): Promise<LibsqlTransactionLike>
  close?(): void
}

type SqlExecutor = {
  execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike>
  executeMultiple?(sql: string): Promise<void>
  batch?(statements: Array<{ sql: string; args: unknown[] }>, mode?: string): Promise<unknown>
  close?(): void
}

function rowValues(result: LibsqlResultLike): Array<Record<string, unknown>> {
  return result.rows.map((row) => {
    if (Array.isArray(row)) {
      return Object.fromEntries(result.columns.map((column, index) => [column, row[index]]))
    }
    return Object.fromEntries(result.columns.map((column) => [column, row[column]]))
  })
}

class TursoDatabase implements Database {
  readonly kind = 'libsql'

  constructor(private readonly client: SqlExecutor) {}

  private async execute(sql: string, params: unknown[]): Promise<LibsqlResultLike> {
    const normalized = normalizeParams(sql, params)
    return this.client.execute({ sql: normalized.sql, args: normalized.args })
  }

  query<T = Record<string, unknown>>(sql: string): SqlStatement<T> {
    return {
      get: async <R = T>(...params: unknown[]) => {
        const result = await this.execute(sql, params)
        return rowValues(result)[0] as R | undefined
      },
      all: async <R = T>(...params: unknown[]) => {
        const result = await this.execute(sql, params)
        return rowValues(result) as R[]
      },
      run: async (...params: unknown[]) => {
        const result = await this.execute(sql, params)
        return {
          changes: result.rowsAffected,
          lastInsertRowid: result.lastInsertRowid ?? 0,
        }
      },
    }
  }

  async run(sql: string, ...params: unknown[]): Promise<RunResult> {
    const result = await this.execute(sql, params)
    return {
      changes: result.rowsAffected,
      lastInsertRowid: result.lastInsertRowid ?? 0,
    }
  }

  async exec(sql: string): Promise<void> {
    if (this.client.executeMultiple) {
      await this.client.executeMultiple(sql)
      return
    }
    for (const statement of splitStatements(sql)) {
      await this.client.execute({ sql: statement, args: [] })
    }
  }

  async batch(statements: BatchStatement[]): Promise<void> {
    if (statements.length === 0) return
    const normalized = statements.map((statement) => {
      const args = statement.params === undefined
        ? []
        : Array.isArray(statement.params) ? statement.params : [statement.params]
      return normalizeParams(statement.sql, args)
    })
    if (this.client.batch) {
      await this.client.batch(normalized, 'write')
      return
    }
    for (const statement of normalized) {
      await this.client.execute(statement)
    }
  }

  async transaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
    if (!('transaction' in this.client) || typeof this.client.transaction !== 'function') {
      throw new Error('The configured database client does not support transactions')
    }
    const transaction = await this.client.transaction('write')
    const tx = new TursoDatabase(transaction)
    try {
      const result = await fn(tx)
      await transaction.commit()
      return result
    } catch (error) {
      await transaction.rollback()
      throw error
    } finally {
      transaction.close()
    }
  }

  close(): void {
    this.client.close?.()
  }
}

export function createTursoDatabase(
  url: string,
  authToken?: string,
  client?: LibsqlClientLike,
): Database {
  const executor = client ?? createClient({ url, ...(authToken ? { authToken } : {}) }) as unknown as LibsqlClientLike
  return new TursoDatabase(executor)
}