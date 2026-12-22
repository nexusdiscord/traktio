import { createClient } from '@libsql/client/web'
import type { BatchStatement, Database, RunResult, SqlStatement } from './database'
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parameterValue(
  values: Record<string, unknown>,
  prefix: string,
  name: string,
): unknown {
  const key = `${prefix}${name}`
  const fallback = prefix === '@' ? name : undefined
  if (Object.prototype.hasOwnProperty.call(values, key)) return values[key]
  if (fallback !== undefined && Object.prototype.hasOwnProperty.call(values, fallback)) {
    return values[fallback]
  }
  if (Object.prototype.hasOwnProperty.call(values, name)) return values[name]
  throw new Error(`Missing named parameter ${key}`)
}

/**
 * libSQL expects positional arguments, while the app uses SQLite named
 * parameters. Only replace parameter tokens outside literals and comments.
 */
function normalizeParams(sql: string, params: unknown[]): { sql: string; args: unknown[] } {
  if (params.length !== 1 || !isPlainObject(params[0])) {
    return { sql, args: params }
  }
  const values = params[0]
  const args: unknown[] = []
  let normalized = ''
  let quote: "'" | '"' | '`' | ']' | null = null
  let lineComment = false
  let blockComment = false

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!
    const next = sql[index + 1]

    if (lineComment) {
      normalized += char
      if (char === '\n') lineComment = false
      continue
    }
    if (blockComment) {
      normalized += char
      if (char === '*' && next === '/') {
        normalized += next
        index += 1
        blockComment = false
      }
      continue
    }
    if (quote !== null) {
      normalized += char
      if (quote === ']') {
        if (char === ']') quote = null
      } else if (char === quote) {
        if (next === quote) {
          normalized += next
          index += 1
        } else {
          quote = null
        }
      }
      continue
    }

    if (char === '-' && next === '-') {
      lineComment = true
      normalized += char + next
      index += 1
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      normalized += char + next
      index += 1
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      normalized += char
      continue
    }
    if (char === '[') {
      quote = ']'
      normalized += char
      continue
    }

    if ((char === ':' || char === '@' || char === '$') && next !== undefined && /[A-Za-z_]/.test(next)) {
      let end = index + 2
      while (end < sql.length && /[A-Za-z0-9_]/.test(sql[end]!)) end += 1
      const name = sql.slice(index + 1, end)
      args.push(parameterValue(values, char, name))
      normalized += '?'
      index = end - 1
      continue
    }

    normalized += char
  }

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