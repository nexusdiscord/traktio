import fs from 'node:fs'
import path from 'node:path'
import type Database from 'better-sqlite3'

const MIGRATION_FILE = /^(\d+)_.*\.sql$/

export function migrate(
  db: Database.Database,
  migrationsDir = path.join(__dirname, 'migrations'),
): void {
  const files = fs
    .readdirSync(migrationsDir)
    .map((name) => {
      const match = MIGRATION_FILE.exec(name)
      return match ? { name, version: Number.parseInt(match[1], 10) } : null
    })
    .filter((entry): entry is { name: string; version: number } => entry !== null)
    .sort((a, b) => a.version - b.version)

  let applied = db.pragma('user_version', { simple: true }) as number

  for (const file of files) {
    if (file.version <= applied) {
      continue
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file.name), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      db.pragma(`user_version = ${file.version}`)
    })()

    applied = file.version
  }
}
