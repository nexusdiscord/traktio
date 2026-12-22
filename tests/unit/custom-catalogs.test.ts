import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import {
  addCatalogItem,
  createCustomCatalog,
  deleteCustomCatalog,
  getCustomCatalog,
  listCatalogItems,
  listCustomCatalogs,
  reorderCatalogs,
  removeCatalogItem,
  renameCustomCatalog,
  setCatalogEnabled,
} from '../../src/db/catalogs'

const NOW = '2026-12-21T00:00:00.000Z'

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => db.close())

describe('custom catalogs repository', () => {
  it('creates, lists, renames, and deletes catalogs per token', async () => {
    const created = await createCustomCatalog(db, 1, 'Sci-Fi', 'movie', NOW)
    await createCustomCatalog(db, 2, 'Other', 'series', NOW)

    expect(created).toMatchObject({ tokenId: 1, name: 'Sci-Fi', type: 'movie', itemCount: 0 })
    expect((await listCustomCatalogs(db, 1)).map((catalog) => catalog.name)).toEqual(['Sci-Fi'])
    expect(await listCustomCatalogs(db, 1, 'series')).toEqual([])

    expect(await renameCustomCatalog(db, 1, created.id, 'Sci-Fi Picks', NOW)).toBe(true)
    expect((await getCustomCatalog(db, created.id))?.name).toBe('Sci-Fi Picks')

    expect(await deleteCustomCatalog(db, 2, created.id)).toBe(false)
    expect(await deleteCustomCatalog(db, 1, created.id)).toBe(true)
    expect(await getCustomCatalog(db, created.id)).toBeNull()
  })

  it('keeps enabled state and manual order', async () => {
    const a = await createCustomCatalog(db, 1, 'A', 'movie', NOW)
    const b = await createCustomCatalog(db, 1, 'B', 'movie', NOW)

    expect((await listCustomCatalogs(db, 1)).map((catalog) => catalog.name)).toEqual(['A', 'B'])
    expect(await setCatalogEnabled(db, 1, a.id, false, NOW)).toBe(true)
    expect((await listCustomCatalogs(db, 1))[0]?.enabled).toBe(false)

    await reorderCatalogs(db, 1, [b.id, a.id])

    expect((await listCustomCatalogs(db, 1)).map((catalog) => catalog.name)).toEqual(['B', 'A'])
  })

  it('rejects duplicate names for the same token', async () => {
    await createCustomCatalog(db, 1, 'Picks', 'movie', NOW)

    await expect(createCustomCatalog(db, 1, 'Picks', 'series', NOW)).rejects.toThrow()
  })

  it('adds and removes items with increasing positions and cascades on delete', async () => {
    const catalog = await createCustomCatalog(db, 1, 'Picks', 'movie', NOW)

    await addCatalogItem(db, catalog.id, 'tt1', NOW)
    await addCatalogItem(db, catalog.id, 'tt2', NOW)
    await addCatalogItem(db, catalog.id, 'tt1', NOW)

    expect((await listCatalogItems(db, catalog.id)).map((item) => ({ id: item.metaId, pos: item.position })))
      .toEqual([{ id: 'tt1', pos: 0 }, { id: 'tt2', pos: 1 }])
    expect((await listCustomCatalogs(db, 1))[0]?.itemCount).toBe(2)

    expect(await removeCatalogItem(db, catalog.id, 'tt1')).toBe(true)
    expect((await listCatalogItems(db, catalog.id)).map((item) => item.metaId)).toEqual(['tt2'])

    await deleteCustomCatalog(db, 1, catalog.id)
    expect(await listCatalogItems(db, catalog.id)).toEqual([])
  })
})
