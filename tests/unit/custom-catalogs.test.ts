import { Database } from 'bun:sqlite'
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

afterEach(() => db.close())

describe('custom catalogs repository', () => {
  it('creates, lists, renames, and deletes catalogs per token', () => {
    const created = createCustomCatalog(db, 1, 'Sci-Fi', 'movie', NOW)
    createCustomCatalog(db, 2, 'Other', 'series', NOW)

    expect(created).toMatchObject({ tokenId: 1, name: 'Sci-Fi', type: 'movie', itemCount: 0 })
    expect(listCustomCatalogs(db, 1).map((catalog) => catalog.name)).toEqual(['Sci-Fi'])
    expect(listCustomCatalogs(db, 1, 'series')).toEqual([])

    expect(renameCustomCatalog(db, 1, created.id, 'Sci-Fi Picks', NOW)).toBe(true)
    expect(getCustomCatalog(db, created.id)?.name).toBe('Sci-Fi Picks')

    expect(deleteCustomCatalog(db, 2, created.id)).toBe(false)
    expect(deleteCustomCatalog(db, 1, created.id)).toBe(true)
    expect(getCustomCatalog(db, created.id)).toBeNull()
  })

  it('keeps enabled state and manual order', () => {
    const a = createCustomCatalog(db, 1, 'A', 'movie', NOW)
    const b = createCustomCatalog(db, 1, 'B', 'movie', NOW)

    expect(listCustomCatalogs(db, 1).map((catalog) => catalog.name)).toEqual(['A', 'B'])
    expect(setCatalogEnabled(db, 1, a.id, false, NOW)).toBe(true)
    expect(listCustomCatalogs(db, 1)[0]?.enabled).toBe(false)

    reorderCatalogs(db, 1, [b.id, a.id])

    expect(listCustomCatalogs(db, 1).map((catalog) => catalog.name)).toEqual(['B', 'A'])
  })

  it('rejects duplicate names for the same token', () => {
    createCustomCatalog(db, 1, 'Picks', 'movie', NOW)

    expect(() => createCustomCatalog(db, 1, 'Picks', 'series', NOW)).toThrow()
  })

  it('adds and removes items with increasing positions and cascades on delete', () => {    const catalog = createCustomCatalog(db, 1, 'Picks', 'movie', NOW)

    addCatalogItem(db, catalog.id, 'tt1', NOW)
    addCatalogItem(db, catalog.id, 'tt2', NOW)
    addCatalogItem(db, catalog.id, 'tt1', NOW)

    expect(listCatalogItems(db, catalog.id).map((item) => ({ id: item.metaId, pos: item.position })))
      .toEqual([{ id: 'tt1', pos: 0 }, { id: 'tt2', pos: 1 }])
    expect(listCustomCatalogs(db, 1)[0]?.itemCount).toBe(2)

    expect(removeCatalogItem(db, catalog.id, 'tt1')).toBe(true)
    expect(listCatalogItems(db, catalog.id).map((item) => item.metaId)).toEqual(['tt2'])

    deleteCustomCatalog(db, 1, catalog.id)
    expect(listCatalogItems(db, catalog.id)).toEqual([])
  })
})
