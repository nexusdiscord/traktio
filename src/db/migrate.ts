import type { Database } from './database'
import { MIGRATIONS, type Migration } from './migrations'

const OPTIONAL_ITEM_COLUMNS = ['next_episode_json', 'tmdb_checked_at'] as const

async function repairOptionalItemColumns(db: Database): Promise<void> {
  const itemsTable = await db.query(
    "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'items'",
  ).get()
  if (!itemsTable) return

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

export async function migrate(
  db: Database,
  migrations: Migration[] = MIGRATIONS,
): Promise<void> {
  const ordered = [...migrations].sort((a, b) => a.version - b.version)
  const currentVersion = await db.query<{ user_version: number }>('PRAGMA user_version').get()
  let applied = currentVersion?.user_version ?? 0
  if (applied >= 2) await repairOptionalItemColumns(db)

  for (const migration of ordered) {
    if (migration.version <= applied) {
      continue
    }

    await db.transaction(async (tx) => {
      await tx.exec(migration.sql)
      await tx.exec(`PRAGMA user_version = ${migration.version}`)
    })

    applied = migration.version
  }

  // Repair databases that recorded the TMDB migration before all nullable fields existed.
  await repairOptionalItemColumns(db)
}
