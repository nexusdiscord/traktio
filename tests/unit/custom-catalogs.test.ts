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
    const created = createCustomCatalog(db, 1, 'Sci-Fi', NOW)
    createCustomCatalog(db, 2, 'Other', NOW)

    expect(created).toMatchObject({ tokenId: 1, name: 'Sci-Fi', itemCount: 0 })
    expect(listCustomCatalogs(db, 1).map((catalog) => catalog.name)).toEqual(['Sci-Fi'])

    expect(renameCustomCatalog(db, 1, created.id, 'Sci-Fi Picks', NOW)).toBe(true)
    expect(getCustomCatalog(db, created.id)?.name).toBe('Sci-Fi Picks')

    expect(deleteCustomCatalog(db, 2, created.id)).toBe(false)
    expect(deleteCustomCatalog(db, 1, created.id)).toBe(true)
    expect(getCustomCatalog(db, created.id)).toBeNull()
  })

  it('keeps enabled state and manual order', () => {
    const a = createCustomCatalog(db, 1, 'A', NOW)
    const b = createCustomCatalog(db, 1, 'B', NOW)

    expect(listCustomCatalogs(db, 1).map((catalog) => catalog.name)).toEqual(['A', 'B'])
    expect(setCatalogEnabled(db, 1, a.id, false, NOW)).toBe(true)
    expect(listCustomCatalogs(db, 1)[0]?.enabled).toBe(false)

    reorderCatalogs(db, 1, [b.id, a.id])

    expect(listCustomCatalogs(db, 1).map((catalog) => catalog.name)).toEqual(['B', 'A'])
  })

  it('rejects duplicate names for the same token', () => {
    createCustomCatalog(db, 1, 'Picks', NOW)

    expect(() => createCustomCatalog(db, 1, 'Picks', NOW)).toThrow()
  })

  it('adds and removes items with increasing positions and cascades on delete', () => {
    const catalog = createCustomCatalog(db, 1, 'Picks', NOW)

    addCatalogItem(db, catalog.id, 'tt1', 'movie', NOW)
    addCatalogItem(db, catalog.id, 'tt2', 'series', NOW)
    addCatalogItem(db, catalog.id, 'tt1', 'movie', NOW)

    expect(listCatalogItems(db, catalog.id).map((item) => ({ id: item.metaId, pos: item.position })))
      .toEqual([{ id: 'tt1', pos: 0 }, { id: 'tt2', pos: 1 }])
    expect(listCustomCatalogs(db, 1)[0]?.itemCount).toBe(2)

    expect(removeCatalogItem(db, catalog.id, 'tt1')).toBe(true)
    expect(listCatalogItems(db, catalog.id).map((item) => item.metaId)).toEqual(['tt2'])

    deleteCustomCatalog(db, 1, catalog.id)
    expect(listCatalogItems(db, catalog.id)).toEqual([])
  })

  it('keeps movie and series items in one mixed catalog', () => {
    const catalog = createCustomCatalog(db, 1, 'Mixed', NOW)
    addCatalogItem(db, catalog.id, 'tt1', 'movie', NOW)
    addCatalogItem(db, catalog.id, 'tt2', 'series', NOW)

    expect(listCatalogItems(db, catalog.id).map((item) => ({ id: item.metaId, type: item.type })))
      .toEqual([{ id: 'tt1', type: 'movie' }, { id: 'tt2', type: 'series' }])
    expect(listCatalogItems(db, catalog.id, 'movie').map((item) => item.metaId)).toEqual(['tt1'])
    expect(listCatalogItems(db, catalog.id, 'series').map((item) => item.metaId)).toEqual(['tt2'])
  })
})
