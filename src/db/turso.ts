import { createClient } from '@libsql/client'
import type { Database, RunResult, SqlStatement } from './database'

export interface LibsqlResultLike {
  columns: string[]
  rows: Array<Array<unknown> | Record<string, unknown>>
  rowsAffected: number
  lastInsertRowid?: number | bigint
}

export interface LibsqlTransactionLike {
  execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike>
  commit(): Promise<void>
  rollback(): Promise<void>
  close(): void
}

export interface LibsqlClientLike {
  execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike>
  transaction?(mode?: 'write' | 'read' | 'deferred'): Promise<LibsqlTransactionLike>
  close?(): void
}

type SqlExecutor = {
  execute(query: { sql: string; args: unknown[] } | string, args?: unknown[]): Promise<LibsqlResultLike>
  close?(): void
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeParams(sql: string, params: unknown[]): { sql: string; args: unknown[] } {
  if (params.length !== 1 || !isPlainObject(params[0])) {
    return { sql, args: params }
  }
  const values = params[0]
  const args: unknown[] = []
  const normalized = sql.replace(/([:@$])([A-Za-z_][A-Za-z0-9_]*)/g, (_match, prefix: string, name: string) => {
    const key = `${prefix}${name}`
    const fallback = prefix === '@' ? name : undefined
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      args.push(values[key])
    } else if (fallback !== undefined && Object.prototype.hasOwnProperty.call(values, fallback)) {
      args.push(values[fallback])
    } else if (Object.prototype.hasOwnProperty.call(values, name)) {
      args.push(values[name])
    } else {
      throw new Error(`Missing named parameter ${key}`)
    }
    return '?'
  })
  return { sql: normalized, args }
}

function rowValues(result: LibsqlResultLike): Array<Record<string, unknown>> {
  return result.rows.map((row) => {
    if (Array.isArray(row)) {
      return Object.fromEntries(result.columns.map((column, index) => [column, row[index]]))
    }
    return Object.fromEntries(result.columns.map((column) => [column, row[column]]))
  })
}

function splitStatements(sql: string): string[] {
  const statements: string[] = []
  let current = ''
  let quote: string | null = null
  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!
    if (quote !== null) {
      current += char
      if (char === quote && sql[index - 1] !== '\\') quote = null
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      current += char
      continue
    }
    if (char === ';') {
      const statement = current.trim()
      if (statement) statements.push(statement)
      current = ''
      continue
    }
    current += char
  }
  const tail = current.trim()
  if (tail) statements.push(tail)
  return statements.filter((statement) => statement.replace(/--[^\n]*/g, '').trim() !== '')
}

class TursoDatabase implements Database {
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
    for (const statement of splitStatements(sql)) {
      await this.client.execute({ sql: statement, args: [] })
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