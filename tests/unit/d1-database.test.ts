import { afterEach, describe, expect, it } from 'bun:test'
import {
  addCatalogItem,
  createCustomCatalog,
  deleteCustomCatalogStatements,
  listCatalogItems,
  listCustomCatalogs,
  reorderCatalogs,
} from '../../src/db/catalogs'
import { createD1Database, type D1DatabaseLike } from '../../src/db/d1'
import { getMetaMark } from '../../src/db/library'
import { MIGRATIONS } from '../../src/db/migrations'
import { migrate } from '../../src/db/migrate'
import { getProgress } from '../../src/db/progress'
import { createSimulatedD1 } from '../helpers/d1'
import { createTestContext } from '../helpers/context'

describe('Cloudflare D1 database adapter', () => {
  const cleanups: Array<() => void> = []

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup()
  })

  function open(): D1DatabaseLike {
    const sim = createSimulatedD1()
    cleanups.push(() => sim.close())
    return sim
  }

  it('maps rows and write metadata through the D1 binding API', async () => {
    const db = createD1Database(open())
    await db.exec('CREATE TABLE demo (id INTEGER PRIMARY KEY, name TEXT)')

    expect(await db.query("INSERT INTO demo (name) VALUES (@name)").run({ '@name': 'Alpha' })).toEqual({
      changes: 1,
      lastInsertRowid: 1,
    })
    expect(await db.query("INSERT INTO demo (name) VALUES (:name)").run({ ':name': 'Beta' })).toEqual({
      changes: 1,
      lastInsertRowid: 2,
    })
    expect((await db.query('INSERT INTO demo (name) VALUES ($name)').run({ name: 'Gamma' })).lastInsertRowid).toBe(3)

    expect(await db.query('SELECT id, name FROM demo WHERE id = ?').get(1)).toEqual({ id: 1, name: 'Alpha' })
    expect(await db.query('SELECT id, name FROM demo ORDER BY id').all()).toEqual([
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Beta' },
      { id: 3, name: 'Gamma' },
    ])
    expect(await db.query('SELECT id, name FROM demo WHERE id = ?').get(99)).toBeUndefined()
    expect((await db.run('UPDATE demo SET name = ? WHERE id = ?', 'Alpha 2', 1)).changes).toBe(1)

    // Named parameter tokens inside literals and comments stay untouched.
    expect(await db.query(
      "SELECT '@literal' AS kept, name FROM demo WHERE name = @name -- @comment",
    ).get({ '@name': 'Beta' })).toEqual({ kept: '@literal', name: 'Beta' })

    await expect(db.query('SELECT @missing AS value').get({})).rejects.toThrow('Missing named parameter @missing')
  })

  it('applies every migration without PRAGMA user_version and is idempotent', async () => {
    const db = createD1Database(open())
    await migrate(db)
    await migrate(db)

    expect(await db.query('SELECT MAX(version) AS version FROM schema_migrations').get()).toEqual({
      version: MIGRATIONS.at(-1)!.version,
    })
    const tables = (await db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all())
      .map((row) => (row as { name: string }).name)
    expect(tables).toEqual(expect.arrayContaining([
      'tokens', 'items', 'progress', 'library_items', 'meta_marks', 'events', 'trakt_account',
      'app_settings', 'watchlist_items', 'series_follows', 'dismissed_continue',
      'custom_catalogs', 'custom_catalog_items',
    ]))
    const columns = await db.query('PRAGMA table_info(items)').all() as Array<{ name: string }>
    expect(columns.some((column) => column.name === 'tmdb_checked_at')).toBe(true)
  })

  it('commits batch statements atomically and has no interactive transactions', async () => {
    const db = createD1Database(open())
    await migrate(db)

    await expect(db.batch([
      { sql: 'INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)', params: ['dup', '2026-01-01'] },
      { sql: 'INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)', params: ['dup', '2026-01-01'] },
    ])).rejects.toThrow()
    expect(await db.query('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 0 })

    await expect(db.transaction(async () => 1)).rejects.toThrow(/interactive transactions/)
    await expect(db.exec('BEGIN')).rejects.toThrow(/transaction control/)
  })

  it('records add-on player events using batches on D1', async () => {
    const db = createD1Database(open())
    const ctx = await createTestContext({ db })
    cleanups.push(() => { void ctx.db.close() })
    const { token, tokenId } = await ctx.newToken()

    const result = await ctx.addon.get(
      'player', 'movie', 'tt1',
      { action: 'stop', currentTime: '3300000', duration: '6000000' },
      { token },
    )

    expect(result).toEqual({ success: true })
    expect(await getProgress(ctx.db, tokenId, 'tt1')).toMatchObject({
      state: 'in_progress',
      positionMs: 3_300_000,
      durationMs: 6_000_000,
    })
    expect(await ctx.db.query('SELECT token_id, resource, action, meta_id FROM events').get()).toEqual({
      token_id: tokenId,
      resource: 'player',
      action: 'stop',
      meta_id: 'tt1',
    })
  })

  it('records library events for episodes and whole-series marks on D1', async () => {
    const db = createD1Database(open())
    const ctx = await createTestContext({ db })
    cleanups.push(() => { void ctx.db.close() })
    const { token, tokenId } = await ctx.newToken()

    expect(await ctx.addon.get(
      'library', 'series', 'tt2',
      { action: 'watched', videoId: 'tt2:1:1,tt2:1:2' },
      { token },
    )).toEqual({ success: true })
    expect(await ctx.db.query(
      'SELECT video_id, state FROM progress WHERE meta_id = ? ORDER BY video_id',
    ).all('tt2')).toEqual([
      { video_id: 'tt2:1:1', state: 'watched' },
      { video_id: 'tt2:1:2', state: 'watched' },
    ])

    expect(await ctx.addon.get(
      'library', 'series', 'tt3',
      { action: 'watched' },
      { token },
    )).toEqual({ success: true })
    expect(await getMetaMark(ctx.db, tokenId, 'tt3')).toBe('watched')
  })

  it('reorders and deletes catalogs through D1 batches', async () => {
    const db = createD1Database(open())
    await migrate(db)
    const now = '2026-12-01T00:00:00.000Z'
    const first = await createCustomCatalog(db, 1, 'First', 'movie', now)
    const second = await createCustomCatalog(db, 1, 'Second', 'movie', now)
    await addCatalogItem(db, first.id, 'tt1', now)

    expect(await reorderCatalogs(db, 1, [second.id, first.id])).toBe(true)
    expect((await listCustomCatalogs(db, 1)).map((catalog) => catalog.name)).toEqual(['Second', 'First'])

    await db.batch(deleteCustomCatalogStatements(1, first.id))
    expect(await listCatalogItems(db, first.id)).toEqual([])
    expect((await listCustomCatalogs(db, 1)).map((catalog) => catalog.name)).toEqual(['Second'])
  })
})
