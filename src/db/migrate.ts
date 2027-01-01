import type { BatchStatement, Database } from './database'
import { MIGRATIONS, type Migration } from './migrations'
import { splitStatements } from './sql'

const OPTIONAL_ITEM_COLUMNS = ['next_episode_json', 'tmdb_checked_at'] as const
// The schema version is stored in a normal table so every adapter (including
// D1, which does not support `PRAGMA user_version`) can read it. Local SQLite
// databases still get the pragma for legacy tooling and to seed the table when
// upgrading an older database.
const SCHEMA_VERSION_TABLE = 'schema_migrations'

async function tableExists(db: Database, name: string): Promise<boolean> {
  const row = await db.query(
    "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = ?",
  ).get(name)
  return row !== undefined
}

async function readAppliedVersion(db: Database, hasSchemaTable: boolean): Promise<number> {
  if (!hasSchemaTable) {
    if (db.kind !== 'sqlite') return 0
    const legacy = await db.query<{ user_version: number }>('PRAGMA user_version').get()
    return legacy?.user_version ?? 0
  }
  const row = await db.query<{ version: number | null }>(
    `SELECT MAX(version) AS version FROM ${SCHEMA_VERSION_TABLE}`,
  ).get()
  return row?.version ?? 0
}

async function repairOptionalItemColumns(db: Database): Promise<void> {
  if (!await tableExists(db, 'items')) return

  const columns = await db.query('PRAGMA table_info(items)').all() as Array<{ name: string }>
  const existing = new Set(columns.map((column) => column.name))
  const missing = OPTIONAL_ITEM_COLUMNS.filter((column) => !existing.has(column))
  if (missing.length === 0) return

  await db.transaction(async (tx) => {
    for (const column of missing) {
      await tx.exec(`ALTER TABLE items ADD COLUMN ${column} TEXT`)
    }
  })
}

function migrationStatements(applications: Migration[]): BatchStatement[] {
  const statements: BatchStatement[] = []
  for (const migration of applications) {
    for (const sql of splitStatements(migration.sql)) statements.push({ sql })
    statements.push({
      sql: `INSERT INTO ${SCHEMA_VERSION_TABLE} (version) VALUES (?)`,
      params: [migration.version],
    })
  }
  return statements
}

export async function migrate(
  db: Database,
  migrations: Migration[] = MIGRATIONS,
): Promise<void> {
  const ordered = [...migrations].sort((a, b) => a.version - b.version)
  const hasSchemaTable = await tableExists(db, SCHEMA_VERSION_TABLE)
  const applied = await readAppliedVersion(db, hasSchemaTable)

  // Older SQLite databases could record a version without the optional columns.
  if (db.kind === 'sqlite' && applied >= 2 && applied < 26) {
    await repairOptionalItemColumns(db)
  }

  if (!hasSchemaTable) {
    const bootstrap: BatchStatement[] = [{
      sql: `CREATE TABLE IF NOT EXISTS ${SCHEMA_VERSION_TABLE} (version INTEGER PRIMARY KEY)`,
    }]
    if (applied > 0) {
      // Upgrade path: seed the new table from the legacy pragma version.
      bootstrap.push({
        sql: `INSERT INTO ${SCHEMA_VERSION_TABLE} (version) VALUES (?)`,
        params: [applied],
      })
    }
    await db.batch(bootstrap)
  }

  const pending = ordered.filter((migration) => migration.version > applied)
  if (pending.length === 0) return

  // One batch keeps migrations atomic on every adapter (SQLite runs it in a
  // transaction, D1 commits the whole batch in one transaction).
  await db.batch(migrationStatements(pending))

  const finalVersion = pending.at(-1)!.version
  if (db.kind === 'sqlite') {
    await db.exec(`PRAGMA user_version = ${finalVersion}`)
  }
}
