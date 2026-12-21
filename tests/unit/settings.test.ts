import type { Database } from 'bun:sqlite'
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

afterEach(() => db.close())

describe('TMDB API key settings', () => {
  it('is unconfigured without a stored or environment key', () => {
    expect(getStoredTmdbApiKey(db)).toBeNull()
    expect(getEffectiveTmdbApiKey(db)).toBeNull()
    expect(getTmdbKeyStatus(db)).toEqual({ configured: false, source: null })
  })

  it('uses the trimmed environment key as a fallback', () => {
    expect(getEffectiveTmdbApiKey(db, '  env-key  ')).toBe('env-key')
    expect(getTmdbKeyStatus(db, ' env-key ')).toEqual({ configured: true, source: 'environment' })
  })

  it('prefers the stored key over the environment key and trims it', () => {
    saveTmdbApiKey(db, '  stored-key  ', '2026-12-17T00:00:00.000Z')

    expect(getStoredTmdbApiKey(db)).toBe('stored-key')
    expect(getEffectiveTmdbApiKey(db, 'env-key')).toBe('stored-key')
    expect(getTmdbKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'settings' })
  })

  it('falls back to the environment key after removing the stored key', () => {
    saveTmdbApiKey(db, 'stored-key', '2026-12-17T00:00:00.000Z')
    removeStoredTmdbApiKey(db)

    expect(getStoredTmdbApiKey(db)).toBeNull()
    expect(getTmdbKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'environment' })
    expect(getTmdbKeyStatus(db)).toEqual({ configured: false, source: null })
  })
})

describe('MDBList API key settings', () => {
  it('is unconfigured without a stored or environment key', () => {
    expect(getStoredMdblistApiKey(db)).toBeNull()
    expect(getEffectiveMdblistApiKey(db)).toBeNull()
    expect(getMdblistKeyStatus(db)).toEqual({ configured: false, source: null })
  })

  it('uses the trimmed environment key as a fallback', () => {
    expect(getEffectiveMdblistApiKey(db, '  env-key  ')).toBe('env-key')
    expect(getMdblistKeyStatus(db, ' env-key ')).toEqual({ configured: true, source: 'environment' })
  })

  it('prefers the stored key over the environment key and trims it', () => {
    saveMdblistApiKey(db, '  stored-key  ', '2026-12-17T00:00:00.000Z')

    expect(getStoredMdblistApiKey(db)).toBe('stored-key')
    expect(getEffectiveMdblistApiKey(db, 'env-key')).toBe('stored-key')
    expect(getMdblistKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'settings' })
  })

  it('falls back to the environment key after removing the stored key', () => {
    saveMdblistApiKey(db, 'stored-key', '2026-12-17T00:00:00.000Z')
    removeStoredMdblistApiKey(db)

    expect(getStoredMdblistApiKey(db)).toBeNull()
    expect(getMdblistKeyStatus(db, 'env-key')).toEqual({ configured: true, source: 'environment' })
    expect(getMdblistKeyStatus(db)).toEqual({ configured: false, source: null })
  })
})

describe('Watchlist visibility setting', () => {
  it('defaults to enabled without an app settings row', () => {
    expect(isWatchlistEnabled(db)).toBe(true)
  })

  it('persists disabling while preserving stored keys and position', () => {
    saveTmdbApiKey(db, 'tmdb-key', '2026-12-17T00:00:00.000Z')
    setWatchlistPosition(db, 3, '2026-12-17T00:00:00.000Z')

    setWatchlistEnabled(db, false, '2026-12-21T00:00:00.000Z')
    expect(isWatchlistEnabled(db)).toBe(false)
    expect(getStoredTmdbApiKey(db)).toBe('tmdb-key')
    expect(getWatchlistPosition(db)).toBe(3)

    setWatchlistEnabled(db, true, '2026-12-21T01:00:00.000Z')
    expect(isWatchlistEnabled(db)).toBe(true)
  })
})

describe('Trakt auto sync setting', () => {
  it('defaults to enabled without an app settings row', () => {
    expect(isTraktAutoSyncEnabled(db)).toBe(true)
  })

  it('persists disabling and enabling while preserving stored keys', () => {
    saveTmdbApiKey(db, 'tmdb-key', '2026-12-17T00:00:00.000Z')
    saveMdblistApiKey(db, 'mdblist-key', '2026-12-17T00:00:00.000Z')

    setTraktAutoSyncEnabled(db, false, '2026-12-19T00:00:00.000Z')
    expect(isTraktAutoSyncEnabled(db)).toBe(false)
    expect(getStoredTmdbApiKey(db)).toBe('tmdb-key')
    expect(getStoredMdblistApiKey(db)).toBe('mdblist-key')

    setTraktAutoSyncEnabled(db, true, '2026-12-19T01:00:00.000Z')
    expect(isTraktAutoSyncEnabled(db)).toBe(true)
    expect(getStoredTmdbApiKey(db)).toBe('tmdb-key')
    expect(getStoredMdblistApiKey(db)).toBe('mdblist-key')
  })

  it('creates the settings row when toggled before any key is saved', () => {
    setTraktAutoSyncEnabled(db, false, '2026-12-19T00:00:00.000Z')

    expect(isTraktAutoSyncEnabled(db)).toBe(false)
    expect(db.query('SELECT tmdb_api_key, mdblist_api_key, updated_at FROM app_settings').get()).toEqual({
      tmdb_api_key: null,
      mdblist_api_key: null,
      updated_at: '2026-12-19T00:00:00.000Z',
    })
  })
})
