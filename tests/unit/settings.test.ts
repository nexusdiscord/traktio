import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import {
  getEffectiveMdblistApiKey,
  getEffectiveTmdbApiKey,
  getMdblistKeyStatus,
  getStoredMdblistApiKey,
  getStoredTmdbApiKey,
  getTmdbKeyStatus,
  isTraktAutoSyncEnabled,
  removeStoredMdblistApiKey,
  removeStoredTmdbApiKey,
  saveMdblistApiKey,
  saveTmdbApiKey,
  setTraktAutoSyncEnabled,
  getWatchlistPosition,
  setWatchlistPosition,
  isWatchlistEnabled,
  setWatchlistEnabled,
} from '../../src/db/settings'

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => db.close())

describe('TMDB API key settings', () => {
  it('is unconfigured without a stored or environment key', async () => {
    expect(await getStoredTmdbApiKey(db)).toBeNull()
    expect(await getEffectiveTmdbApiKey(db)).toBeNull()
    expect(await getTmdbKeyStatus(db)).toEqual({ configured: false, source: null })
  })

  it('uses the trimmed environment key as a fallback', async () => {
    expect(await getEffectiveTmdbApiKey(db, '  env-key  ')).toBe('env-key')
    expect(await getTmdbKeyStatus(db, ' env-key ')).toEqual({ configured: true, source: 'environment' })
  })

  it('prefers the stored key over the environment key and trims it', async () => {
    await saveTmdbApiKey(db, '  stored-key  ', '2026-12-17T00:00:00.000Z')

    expect(await getStoredTmdbApiKey(db)).toBe('stored-key')
    expect(await getEffectiveTmdbApiKey(db, 'env-key')).toBe('stored-key')
    expect(await getTmdbKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'settings' })
  })

  it('falls back to the environment key after removing the stored key', async () => {
    await saveTmdbApiKey(db, 'stored-key', '2026-12-17T00:00:00.000Z')
    await removeStoredTmdbApiKey(db)

    expect(await getStoredTmdbApiKey(db)).toBeNull()
    expect(await getTmdbKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'environment' })
    expect(await getTmdbKeyStatus(db)).toEqual({ configured: false, source: null })
  })
})

describe('MDBList API key settings', () => {
  it('is unconfigured without a stored or environment key', async () => {
    expect(await getStoredMdblistApiKey(db)).toBeNull()
    expect(await getEffectiveMdblistApiKey(db)).toBeNull()
    expect(await getMdblistKeyStatus(db)).toEqual({ configured: false, source: null })
  })

  it('uses the trimmed environment key as a fallback', async () => {
    expect(await getEffectiveMdblistApiKey(db, '  env-key  ')).toBe('env-key')
    expect(await getMdblistKeyStatus(db, ' env-key ')).toEqual({ configured: true, source: 'environment' })
  })

  it('prefers the stored key over the environment key and trims it', async () => {
    await saveMdblistApiKey(db, '  stored-key  ', '2026-12-17T00:00:00.000Z')

    expect(await getStoredMdblistApiKey(db)).toBe('stored-key')
    expect(await getEffectiveMdblistApiKey(db, 'env-key')).toBe('stored-key')
    expect(await getMdblistKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'settings' })
  })

  it('falls back to the environment key after removing the stored key', async () => {
    await saveMdblistApiKey(db, 'stored-key', '2026-12-17T00:00:00.000Z')
    await removeStoredMdblistApiKey(db)

    expect(await getStoredMdblistApiKey(db)).toBeNull()
    expect(await getMdblistKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'environment' })
    expect(await getMdblistKeyStatus(db)).toEqual({ configured: false, source: null })
  })
})

describe('Watchlist visibility setting', () => {
  it('defaults to enabled without an app settings row', async () => {
    expect(await isWatchlistEnabled(db)).toBe(true)
  })

  it('persists disabling while preserving stored keys and position', async () => {
    await saveTmdbApiKey(db, 'tmdb-key', '2026-12-17T00:00:00.000Z')
    await setWatchlistPosition(db, 3, '2026-12-17T00:00:00.000Z')

    await setWatchlistEnabled(db, false, '2026-12-21T00:00:00.000Z')
    expect(await isWatchlistEnabled(db)).toBe(false)
    expect(await getStoredTmdbApiKey(db)).toBe('tmdb-key')
    expect(await getWatchlistPosition(db)).toBe(3)

    await setWatchlistEnabled(db, true, '2026-12-21T01:00:00.000Z')
    expect(await isWatchlistEnabled(db)).toBe(true)
  })
})

describe('Trakt auto sync setting', () => {
  it('defaults to enabled without an app settings row', async () => {
    expect(await isTraktAutoSyncEnabled(db)).toBe(true)
  })

  it('persists disabling and enabling while preserving stored keys', async () => {
    await saveTmdbApiKey(db, 'tmdb-key', '2026-12-17T00:00:00.000Z')
    await saveMdblistApiKey(db, 'mdblist-key', '2026-12-17T00:00:00.000Z')

    await setTraktAutoSyncEnabled(db, false, '2026-12-19T00:00:00.000Z')
    expect(await isTraktAutoSyncEnabled(db)).toBe(false)
    expect(await getStoredTmdbApiKey(db)).toBe('tmdb-key')
    expect(await getStoredMdblistApiKey(db)).toBe('mdblist-key')

    await setTraktAutoSyncEnabled(db, true, '2026-12-19T01:00:00.000Z')
    expect(await isTraktAutoSyncEnabled(db)).toBe(true)
    expect(await getStoredTmdbApiKey(db)).toBe('tmdb-key')
    expect(await getStoredMdblistApiKey(db)).toBe('mdblist-key')
  })

  it('creates the settings row when toggled before any key is saved', async () => {
    await setTraktAutoSyncEnabled(db, false, '2026-12-19T00:00:00.000Z')

    expect(await isTraktAutoSyncEnabled(db)).toBe(false)
    expect(await db.query('SELECT tmdb_api_key, mdblist_api_key, updated_at FROM app_settings').get()).toEqual({
      tmdb_api_key: null,
      mdblist_api_key: null,
      updated_at: '2026-12-19T00:00:00.000Z',
    })
  })
})
