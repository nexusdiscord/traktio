import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'bun:test'
import { openDatabase, type Database } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { MIGRATIONS, type Migration } from '../../src/db/migrations'
import { collectMigrations } from '../../scripts/generate-migrations'

let db: Database | undefined
const temporaryDirs: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'traktio-migrate-'))
  temporaryDirs.push(dir)
  return dir
}

function migrationsUpTo(version: number): Migration[] {
  return MIGRATIONS.filter((migration) => migration.version <= version)
}

function migrationSql(version: number): string {
  const migration = MIGRATIONS.find((entry) => entry.version === version)
  if (!migration) throw new Error(`Missing migration ${version}`)
  return migration.sql
}

afterEach(async () => {
  await db?.close()
  db = undefined
  for (const dir of temporaryDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('migrate', () => {
  it('membuat semua tabel dan idempoten', async () => {
    db = openDatabase(':memory:')
    await migrate(db)
    await migrate(db)
    const tables = (await db.query("SELECT name FROM sqlite_master WHERE type='table'").all())
      .map((row) => (row as { name: string }).name)
    expect(tables).toEqual(expect.arrayContaining(['tokens', 'items', 'progress', 'library_items', 'meta_marks', 'events', 'trakt_account', 'app_settings', 'watchlist_items', 'series_follows', 'dismissed_continue', 'custom_catalogs', 'custom_catalog_items']))
    const itemColumns = await db.query('PRAGMA table_info(items)').all() as Array<{ name: string; notnull: number }>
    expect(itemColumns.find((column) => column.name === 'rating')).toMatchObject({ notnull: 0 })
    expect(itemColumns.find((column) => column.name === 'details_json')).toMatchObject({ notnull: 0 })
    expect(itemColumns.find((column) => column.name === 'scores_json')).toMatchObject({ notnull: 0 })
    expect(itemColumns.find((column) => column.name === 'mdblist_checked_at')).toMatchObject({ notnull: 0 })
    const watchlistColumns = await db.query('PRAGMA table_info(watchlist_items)').all() as Array<{
      name: string; notnull: number; pk: number
    }>
    expect(watchlistColumns.map((column) => column.name).sort()).toEqual(['added_at', 'meta_id', 'token_id', 'type'])
    expect(watchlistColumns.filter((column) => column.pk > 0).map((column) => column.name).sort())
      .toEqual(['meta_id', 'token_id'])
    expect(watchlistColumns.filter((column) => column.notnull === 1).map((column) => column.name).sort())
      .toEqual(['added_at', 'meta_id', 'token_id', 'type'])
    expect((await db.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(27)
    expect((await db.query('SELECT MAX(version) AS version FROM schema_migrations').get() as { version: number }).version).toBe(27)
  })

  it('resets TMDB checks when adding rating storage to existing metadata', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(4))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-rated', 'series', 'Rated Series', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, rating, details_json, tmdb_checked_at FROM items').get()).toEqual({
      meta_id: 'tt-rated',
      rating: null,
      details_json: null,
      tmdb_checked_at: null,
    })
  })

  it('resets only series TMDB checks when adding series status storage', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(6))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-series', 'series', 'Series', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-movie', 'movie', 'Movie', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )

    await migrate(db, migrationsUpTo(7))

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-movie', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
      { meta_id: 'tt-series', tmdb_checked_at: null },
    ])
  })

  it('resets only series TMDB checks when adding episode overviews', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(8))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-series', 'series', 'Series', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-movie', 'movie', 'Movie', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-movie', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
      { meta_id: 'tt-series', tmdb_checked_at: null },
    ])
  })

  it('resets TMDB checks only for items with cached details when adding cast person ids', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(9))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'tt-details', 'series', 'With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'tt-plain', 'movie', 'Plain', '[]', '2026-12-01T00:00:00.000Z', null, '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-details', tmdb_checked_at: null },
      { meta_id: 'tt-plain', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
    ])
  })

  it('resets TMDB checks only for items with cached details when adding director profiles', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(10))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'tt-details', 'movie', 'With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'tt-plain', 'movie', 'Plain', '[]', '2026-12-01T00:00:00.000Z', null, '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-details', tmdb_checked_at: null },
      { meta_id: 'tt-plain', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
    ])
  })

  it('resets TMDB checks only for items with cached details when adding company ids', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(11))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'tt-details', 'movie', 'With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'tt-plain', 'movie', 'Plain', '[]', '2026-12-01T00:00:00.000Z', null, '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-details', tmdb_checked_at: null },
      { meta_id: 'tt-plain', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
    ])
  })

  it('resets TMDB checks only for movies with cached details when adding digital release dates', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(25))
    const insert = db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
    await insert.run('tt-movie-details', 'movie', 'Movie With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z')
    await insert.run('tt-movie-plain', 'movie', 'Movie Plain', '[]', '2026-12-01T00:00:00.000Z', null, '2026-12-01T00:00:00.000Z')
    await insert.run('tt-series-details', 'series', 'Series With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z')

    await migrate(db, migrationsUpTo(26))

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-movie-details', tmdb_checked_at: null },
      { meta_id: 'tt-movie-plain', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
      { meta_id: 'tt-series-details', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
    ])
  })

  it('resets TMDB checks only for items with cached details when adding title creators', async () => {
    db = openDatabase(':memory:')
    await migrate(db, MIGRATIONS.filter((migration) => migration.version < 27))
    const insert = db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, details_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
    await insert.run('tt-movie-details', 'movie', 'Movie With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z')
    await insert.run('tt-movie-plain', 'movie', 'Movie Plain', '[]', '2026-12-01T00:00:00.000Z', null, '2026-12-01T00:00:00.000Z')
    await insert.run('tt-series-details', 'series', 'Series With Details', '[]', '2026-12-01T00:00:00.000Z', '{"overview":"Cached."}', '2026-12-01T00:00:00.000Z')

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-movie-details', tmdb_checked_at: null },
      { meta_id: 'tt-movie-plain', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
      { meta_id: 'tt-series-details', tmdb_checked_at: null },
    ])
  })

  it('resets only series TMDB checks when adding episode air dates', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(12))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-series', 'series', 'Series', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-movie', 'movie', 'Movie', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-movie', tmdb_checked_at: '2026-12-01T00:00:00.000Z' },
      { meta_id: 'tt-series', tmdb_checked_at: null },
    ])
  })

  it('adds the Trakt auto sync column with default enabled while preserving settings', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(13))
    await db.query(`INSERT INTO app_settings (singleton_id, tmdb_api_key, mdblist_api_key, updated_at)
      VALUES (1, ?, ?, ?)`).run('stored-tmdb', 'stored-mdblist', '2026-12-17T00:00:00.000Z')

    await migrate(db)

    expect(await db.query('SELECT tmdb_api_key, mdblist_api_key, trakt_auto_sync FROM app_settings').get()).toEqual({
      tmdb_api_key: 'stored-tmdb',
      mdblist_api_key: 'stored-mdblist',
      trakt_auto_sync: 1,
    })
    const columns = await db.query('PRAGMA table_info(app_settings)').all() as Array<{
      name: string; notnull: number; dflt_value: string | null
    }>
    expect(columns.find((column) => column.name === 'trakt_auto_sync')).toMatchObject({
      notnull: 1,
      dflt_value: '1',
    })
  })

  it('adds score storage and resets metadata checks when adding MDBList ratings', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(7))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-series', 'series', 'Series', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-movie', 'movie', 'Movie', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-movie', tmdb_checked_at: null },
      { meta_id: 'tt-series', tmdb_checked_at: null },
    ])
    const settingsColumns = await db.query('PRAGMA table_info(app_settings)').all() as Array<{ name: string }>
    expect(settingsColumns.some((column) => column.name === 'mdblist_api_key')).toBe(true)
  })

  it('adds optional TMDB cache data without changing an existing metadata row', async () => {
    db = openDatabase(':memory:')
    await db.exec(migrationSql(1))
    await db.exec('PRAGMA user_version = 1')
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, fetched_at)
      VALUES (?, ?, ?, ?, ?)`).run('tt0898266', 'series', 'Series', '[]', '2026-11-30T00:00:00.000Z')

    await migrate(db)

    const columns = await db.query('PRAGMA table_info(items)').all() as Array<{ name: string; notnull: number }>
    expect(columns.find((column) => column.name === 'next_episode_json')).toMatchObject({ notnull: 0 })
    expect(columns.find((column) => column.name === 'tmdb_checked_at')).toMatchObject({ notnull: 0 })
    expect(await db.query('SELECT meta_id, name, next_episode_json FROM items').get()).toEqual({
      meta_id: 'tt0898266',
      name: 'Series',
      next_episode_json: null,
    })
  })

  it('rechecks old series metadata when no episode stills were cached', async () => {
    db = openDatabase(':memory:')
    await migrate(db, migrationsUpTo(3))
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-empty', 'series', 'No episode cache', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )
    await db.query(`INSERT INTO items (meta_id, type, name, videos_json, tmdb_checked_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt-stills', 'series', 'Has episode stills',
      '[{"id":"tt-stills:1:1","stillUrl":"https://image/tv.jpg"}]',
      '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
    )

    await migrate(db)

    expect(await db.query('SELECT meta_id, tmdb_checked_at FROM items ORDER BY meta_id').all()).toEqual([
      { meta_id: 'tt-empty', tmdb_checked_at: null },
      { meta_id: 'tt-stills', tmdb_checked_at: null },
    ])
  })

  it('repairs a missing optional TMDB column when the database already records migration 2', async () => {
    db = openDatabase(':memory:')
    await db.exec(migrationSql(1))
    await db.exec('ALTER TABLE items ADD COLUMN next_episode_json TEXT')
    await db.exec('PRAGMA user_version = 2')
    await db.query(`INSERT INTO items (meta_id, type, name, next_episode_json, videos_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      'tt0898266', 'series', 'Series', '{"season":2}', '[]', '2026-11-30T00:00:00.000Z',
    )

    await migrate(db)

    const columns = await db.query('PRAGMA table_info(items)').all() as Array<{ name: string; notnull: number }>
    expect(columns.find((column) => column.name === 'tmdb_checked_at')).toMatchObject({ notnull: 0 })
    expect(await db.query('SELECT meta_id, name, next_episode_json, tmdb_checked_at FROM items').get()).toEqual({
      meta_id: 'tt0898266',
      name: 'Series',
      next_episode_json: '{"season":2}',
      tmdb_checked_at: null,
    })
  })

  it('membuat kolom wajib dengan default yang benar', async () => {
    db = openDatabase(':memory:')
    await migrate(db)

    const columns = (table: string) =>
      db!.query(`PRAGMA table_info(${table})`).all() as Promise<Array<{
        name: string; notnull: number; dflt_value: string | null; pk: number
      }>>

    const progress = await columns('progress')
    expect(progress.find((column) => column.name === 'position_ms')).toMatchObject({ notnull: 1, dflt_value: '0' })
    expect(progress.find((column) => column.name === 'duration_ms')).toMatchObject({ notnull: 1, dflt_value: '0' })
    expect(progress.find((column) => column.name === 'progress_percent')).toMatchObject({ notnull: 0, dflt_value: null })
    expect(progress.filter((column) => column.pk > 0).map((column) => column.name).sort())
      .toEqual(['token_id', 'video_id'])

    expect((await columns('tokens')).find((column) => column.name === 'last_seen_at')).toMatchObject({ notnull: 0, dflt_value: null })
    expect((await columns('meta_marks')).filter((column) => column.pk > 0).map((column) => column.name).sort())
      .toEqual(['meta_id', 'token_id'])
  })

  it('membuat semua indeks yang dijanjikan skema', async () => {
    db = openDatabase(':memory:')
    await migrate(db)

    const indexes = (await db.query("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").all())
      .map((row) => (row as { name: string }).name)

    expect(indexes.sort()).toEqual([
      'idx_custom_catalog_items_catalog',
      'idx_events_token_created',
      'idx_items_tmdb_id',
      'idx_meta_marks_meta',
      'idx_progress_token_updated',
    ])
  })

  it('menegakkan unique pada token_hash', async () => {
    db = openDatabase(':memory:')
    await migrate(db)
    await db.query('INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)').run('h', '2026-11-19T00:00:00.000Z')

    await expect(
      db.query('INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)').run('h', '2026-11-19T00:00:00.000Z'),
    ).rejects.toThrow(/UNIQUE/)
  })

  it('me-rollback seluruh migrasi bila salah satu pernyataan gagal', async () => {
    const migrations: Migration[] = [
      { version: 1, name: '001_good.sql', sql: 'CREATE TABLE good (id INTEGER PRIMARY KEY);' },
      {
        version: 2,
        name: '002_broken.sql',
        sql: [
          'CREATE TABLE partly (id INTEGER PRIMARY KEY);',
          'CREATE TABLE definitely invalid syntax;',
        ].join('\n'),
      },
    ]
    db = openDatabase(':memory:')

    await expect(migrate(db, migrations)).rejects.toThrow()
    // A pending migration batch is atomic: nothing is applied and no version is recorded.
    expect((await db.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(0)
    const tables = (await db.query("SELECT name FROM sqlite_master WHERE type='table'").all())
      .map((row) => (row as { name: string }).name)
    expect(tables).not.toContain('good')
    expect(tables).not.toContain('partly')
  })

  it('mengabaikan file yang bukan pola migrasi dan menjalankan versi berurutan', async () => {
    const dir = tempDir()
    writeFileSync(path.join(dir, '001_a.sql'), 'CREATE TABLE a (id INTEGER PRIMARY KEY);')
    writeFileSync(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id INTEGER PRIMARY KEY);')
    writeFileSync(path.join(dir, 'notes.txt'), 'ignore me')
    writeFileSync(path.join(dir, '003_c.sql.bak'), 'CREATE TABLE c (id INTEGER PRIMARY KEY);')
    db = openDatabase(':memory:')

    const collected = collectMigrations(dir)
    expect(collected.map((migration) => migration.version)).toEqual([1, 2])
    await migrate(db, collected)

    const tables = (await db.query("SELECT name FROM sqlite_master WHERE type='table'").all())
      .map((row) => (row as { name: string }).name)
    expect(tables).toEqual(expect.arrayContaining(['a', 'b']))
    expect(tables).not.toContain('c')
    expect((await db.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(2)
  })

  it('mengembalikan katalog per tipe saat membatalkan katalog campuran', async () => {
    db = openDatabase(':memory:')
    await migrate(db, MIGRATIONS.filter((migration) => migration.version < 24))
    await db.query(`INSERT INTO tokens (token_hash, created_at) VALUES (?, ?)`).run('h', '2026-11-19T00:00:00.000Z')
    await db.query(`INSERT INTO custom_catalogs (token_id, name, created_at, updated_at, enabled, position)
      VALUES (1, 'Mixed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 1, 0)`).run()
    await db.query(`INSERT INTO custom_catalogs (token_id, name, created_at, updated_at, enabled, position)
      VALUES (1, 'Shows', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 1, 1)`).run()
    const mixedId = (await db.query("SELECT id FROM custom_catalogs WHERE name = 'Mixed'").get() as { id: number }).id
    const showsId = (await db.query("SELECT id FROM custom_catalogs WHERE name = 'Shows'").get() as { id: number }).id
    await db.query(`INSERT INTO custom_catalog_items (catalog_id, meta_id, type, position, added_at)
      VALUES (?, 'tt1', 'movie', 0, '2026-12-01T00:00:00.000Z'),
             (?, 'tt2', 'series', 1, '2026-12-01T00:00:00.000Z'),
             (?, 'tt3', 'series', 0, '2026-12-01T00:00:00.000Z')`).run(mixedId, mixedId, showsId)

    await migrate(db)

    expect((await db.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(27)
    const catalogs = await db.query('SELECT name, type FROM custom_catalogs ORDER BY id').all() as Array<{ name: string; type: string }>
    expect(catalogs).toEqual([
      { name: 'Mixed', type: 'movie' },
      { name: 'Shows', type: 'series' },
    ])
    const itemColumns = await db.query('PRAGMA table_info(custom_catalog_items)').all() as Array<{ name: string }>
    expect(itemColumns.some((column) => column.name === 'type')).toBe(false)
    const items = await db.query('SELECT catalog_id, meta_id FROM custom_catalog_items ORDER BY catalog_id, position')
      .all() as Array<{ catalog_id: number; meta_id: string }>
    expect(items.map((item) => item.meta_id)).toEqual(['tt1', 'tt3'])
  })

  it('keeps embedded migrations in sync with the SQL files', () => {
    const directory = path.join(import.meta.dir, '../../src/db/migrations')
    expect(collectMigrations(directory)).toEqual(MIGRATIONS)
    expect(readdirSync(directory).filter((name) => /^\d+_.*\.sql$/.test(name))).toHaveLength(MIGRATIONS.length)
  })

  it('mengaktifkan WAL untuk database berbasis file', async () => {
    const dir = tempDir()
    db = openDatabase(path.join(dir, 'wal.db'))
    await migrate(db)

    expect((await db.query('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode).toBe('wal')
    expect(readdirSync(dir).some((name) => name.endsWith('-wal'))).toBe(true)
  })

  it('mengaktifkan foreign keys', async () => {
    db = openDatabase(':memory:')
    expect((await db.query('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1)
  })
})
