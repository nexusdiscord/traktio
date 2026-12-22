import { createClient } from '@libsql/client'
import { afterEach, describe, expect, it } from 'bun:test'
import { addCatalogItem, createCustomCatalog, deleteCustomCatalog, listCatalogItems } from '../../src/db/catalogs'
import { migrate } from '../../src/db/migrate'
import { createTursoDatabase, type LibsqlClientLike } from '../../src/db/turso'

const clients: Array<{ close(): void }> = []
let db: ReturnType<typeof createTursoDatabase> | undefined

function openLibsql(): ReturnType<typeof createTursoDatabase> {
  const client = createClient({ url: 'file::memory:' })
  clients.push(client)
  db = createTursoDatabase('libsql://example.turso.io', 'token', client as unknown as LibsqlClientLike)
  return db
}

afterEach(async () => {
  await db?.close()
  db = undefined
  for (const client of clients.splice(0)) client.close()
})

describe('libSQL database contract', () => {
  it('tracks migrations in schema_migrations without writing user_version', async () => {
    const database = openLibsql()

    await migrate(database)
    await migrate(database)

    const version = await database.query<{ version: number }>(
      'SELECT MAX(version) AS version FROM schema_migrations',
    ).get()
    expect(version?.version).toBe(26)
    const legacy = await database.query<{ user_version: number }>('PRAGMA user_version').get()
    expect(legacy?.user_version).toBe(0)
    const tables = (await database.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    ).all()).map((row) => row.name)
    expect(tables).toEqual(expect.arrayContaining(['tokens', 'items', 'progress', 'custom_catalogs']))
  })

  it('rolls back a read-then-write transaction', async () => {
    const database = openLibsql()
    await migrate(database)
    await database.query("INSERT INTO tokens (token_hash, created_at) VALUES ('a', '2026-01-01')").run()

    await expect(database.transaction(async (tx) => {
      const row = await tx.query<{ token_hash: string }>('SELECT token_hash FROM tokens LIMIT 1').get()
      expect(row?.token_hash).toBe('a')
      await tx.query("UPDATE tokens SET token_hash = 'b' WHERE token_hash = 'a'").run()
      throw new Error('rollback')
    })).rejects.toThrow('rollback')

    expect(await database.query('SELECT token_hash FROM tokens').all()).toEqual([{ token_hash: 'a' }])
  })

  it('deletes catalog items without relying on foreign key cascades', async () => {
    const database = openLibsql()
    await migrate(database)
    const catalog = await createCustomCatalog(database, 1, 'Favorites', 'movie', '2026-12-01T00:00:00.000Z')
    await addCatalogItem(database, catalog.id, 'tt1', '2026-12-01T00:00:00.000Z')
    expect(await listCatalogItems(database, catalog.id)).toHaveLength(1)

    expect(await deleteCustomCatalog(database, 1, catalog.id)).toBe(true)
    expect(await database.query('SELECT catalog_id FROM custom_catalog_items').all()).toEqual([])
    expect(await deleteCustomCatalog(database, 1, catalog.id)).toBe(false)
  })
})
