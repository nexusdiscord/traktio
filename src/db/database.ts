export interface RunResult {
  changes: number
  lastInsertRowid: number | bigint
}

export interface BatchStatement {
  sql: string
  params?: unknown[] | Record<string, unknown>
}

export interface SqlStatement<T = Record<string, unknown>> {
  get<R = T>(...params: unknown[]): Promise<R | undefined>
  all<R = T>(...params: unknown[]): Promise<R[]>
  run(...params: unknown[]): Promise<RunResult>
}

export interface Database {
  readonly kind?: 'sqlite' | 'libsql' | 'd1'
  query<T = Record<string, unknown>>(sql: string): SqlStatement<T>
  run(sql: string, ...params: unknown[]): Promise<RunResult>
  exec(sql: string): Promise<void>
  batch(statements: BatchStatement[]): Promise<void>
  transaction<T>(fn: (tx: Database) => Promise<T>): Promise<T>
  close(): Promise<void> | void
}
