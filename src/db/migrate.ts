import path from 'node:path'
import type { Database } from 'bun:sqlite'

const MIGRATION_FILE = /^(\d+)_.*\.sql$/
const OPTIONAL_ITEM_COLUMNS = ['next_episode_json', 'tmdb_checked_at'] as const

function repairOptionalItemColumns(db: Database): void {
  const itemsTable = db.query(
    "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'items'",
  ).get()
  if (!itemsTable) return

  const columns = db.query('PRAGMA table_info(items)').all() as Array<{ name: string }>
  const existing = new Set(columns.map((column) => column.name))
  const missing = OPTIONAL_ITEM_COLUMNS.filter((column) => !existing.has(column))
  if (missing.length === 0) return

  const addMissingColumns = db.transaction(() => {
    for (const column of missing) {
      db.run(`ALTER TABLE items ADD COLUMN ${column} TEXT`)
    }
  })
  addMissingColumns()
}

export async function migrate(
  db: Database,
  migrationsDir = path.join(import.meta.dir, 'migrations'),
): Promise<void> {
  const files = Array.from(new Bun.Glob('*.sql').scanSync({ cwd: migrationsDir }))
    .map((name) => {
      const match = MIGRATION_FILE.exec(name)
      return match ? { name, version: Number.parseInt(match[1], 10) } : null
    })
    .filter((entry): entry is { name: string; version: number } => entry !== null)
    .sort((a, b) => a.version - b.version)

  const currentVersion = db.query<{ user_version: number }, []>('PRAGMA user_version').get()
  let applied = currentVersion?.user_version ?? 0
  if (applied >= 2) repairOptionalItemColumns(db)

  for (const file of files) {
    if (file.version <= applied) {
      continue
    }

    const sql = await Bun.file(path.join(migrationsDir, file.name)).text()
    const applyMigration = db.transaction(() => {
      db.run(sql)
      db.run(`PRAGMA user_version = ${file.version}`)
    })
    applyMigration()

    applied = file.version
  }

  // Repair databases that recorded the TMDB migration before all nullable fields existed.
  repairOptionalItemColumns(db)
}
