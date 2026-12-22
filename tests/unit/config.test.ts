import { describe, expect, it } from 'bun:test'
import { loadConfig as readConfig } from '../../src/config'
import { hashPassword } from '../../src/web/password'

const loadConfig = (env: Record<string, string | undefined>) =>
  readConfig({ APP_PASSWORD: 'test-password', ...env })

describe('loadConfig', () => {
  it('accepts a precomputed password hash for zero-cost Workers startup', async () => {
    const hash = await hashPassword('rahasia')
    const configured = await readConfig({
      BASE_URL: 'https://traktio.example.workers.dev',
      APP_PASSWORD_HASH: hash,
      SESSION_SECRET: 'session-secret',
    })

    expect(configured.appPasswordHash).toBe(hash)
    expect(configured.sessionSecret).toBe('session-secret')
  })
  it('reads an optional trimmed TMDB API key', async () => {
    const base = { BASE_URL: 'http://localhost:7000' }
    const configured = await loadConfig({ ...base, TMDB_API_KEY: '  key-123  ' })
    const omitted = await loadConfig({ ...base, TMDB_API_KEY: '   ' })

    expect(configured.tmdbApiKey).toBe('key-123')
    expect(omitted.tmdbApiKey).toBeUndefined()
  })

  it('reads an optional trimmed MDBList API key', async () => {
    const base = { BASE_URL: 'http://localhost:7000' }
    const configured = await loadConfig({ ...base, MDBLIST_API_KEY: '  mdl-123  ' })
    const omitted = await loadConfig({ ...base, MDBLIST_API_KEY: '   ' })

    expect(configured.mdblistApiKey).toBe('mdl-123')
    expect(omitted.mdblistApiKey).toBeUndefined()
  })

  it('reads the optional trimmed Trakt OAuth Client ID', async () => {
    const configured = await loadConfig({
      BASE_URL: 'http://localhost:7000',
      TRAKT_CLIENT_ID: ' client-id ',
    })
    const omitted = await loadConfig({ BASE_URL: 'http://localhost:7000' })

    expect(configured.traktClientId).toBe('client-id')
    expect(omitted.traktClientId).toBeUndefined()
  })

  it('memakai default lokal dan membuang trailing slash', async () => {
    const cfg = await loadConfig({ BASE_URL: 'http://localhost:7000/' })
    expect(cfg.baseUrl).toBe('http://localhost:7000')
    expect(cfg.port).toBe(7000)
    expect(cfg.databasePath).toBe('./data/traktio.db')
    expect(cfg.tz).toBe('Asia/Jakarta')
    expect(cfg.isProduction).toBe(false)
  })

  it('menandai https sebagai secure', async () => {
    expect((await loadConfig({ BASE_URL: 'https://traktio.example' })).cookieSecure).toBe(true)
    expect((await loadConfig({ BASE_URL: 'http://localhost:7000' })).cookieSecure).toBe(false)
  })

  it('melempar bila BASE_URL tidak ada', async () => {
    await expect(loadConfig({})).rejects.toThrow(/BASE_URL/)
  })

  it('hanya menerima BASE_URL dengan skema HTTP atau HTTPS', async () => {
    for (const BASE_URL of ['ftp://example.com', 'traktio.example', 'http://', '://example.com']) {
      await expect(loadConfig({ BASE_URL })).rejects.toThrow(/BASE_URL/)
    }
  })

  it('menolak BASE_URL yang memuat whitespace atau query', async () => {
    for (const BASE_URL of ['http://exa mple.com', 'http://example.com/?a=1', 'http://example.com/#x']) {
      await expect(loadConfig({ BASE_URL })).rejects.toThrow(/BASE_URL/)
    }
  })

  it('menolak BASE_URL yang memuat kredensial', async () => {
    for (const BASE_URL of ['http://user:pass@example.com', 'https://token@example.com']) {
      await expect(loadConfig({ BASE_URL })).rejects.toThrow(/BASE_URL/)
    }
  })

  it('menerima PORT numerik penuh dalam rentang 0-65535', async () => {
    for (const [PORT, expected] of [['0', 0], ['7001', 7001], ['65535', 65535]] as const) {
      expect((await loadConfig({ BASE_URL: 'http://localhost', PORT })).port).toBe(expected)
    }
  })

  it('menolak PORT yang tidak numerik penuh atau di luar rentang', async () => {
    for (const PORT of ['abc', '70.5', '7000abc', '-1', '+7000', '65536', '99999', '0x1f', '7 000']) {
      await expect(loadConfig({ BASE_URL: 'http://localhost', PORT })).rejects.toThrow(/PORT/)
    }
  })

  it('memakai port default bila PORT kosong', async () => {
    expect((await loadConfig({ BASE_URL: 'http://localhost', PORT: '' })).port).toBe(7000)
    expect((await loadConfig({ BASE_URL: 'http://localhost', PORT: '   ' })).port).toBe(7000)
  })

  it('menerima zona waktu IANA yang valid', async () => {
    expect((await loadConfig({ BASE_URL: 'http://localhost', TZ: 'UTC' })).tz).toBe('UTC')
    expect((await loadConfig({ BASE_URL: 'http://localhost', TZ: 'Europe/Amsterdam' })).tz).toBe('Europe/Amsterdam')
  })

  it('menolak zona waktu yang tidak dikenal', async () => {
    await expect(loadConfig({ BASE_URL: 'http://localhost', TZ: 'Asia/Jakartaa' })).rejects.toThrow(/TZ/)
    await expect(loadConfig({ BASE_URL: 'http://localhost', TZ: 'Nusantara/Utara' })).rejects.toThrow(/TZ/)
  })

  it('memakai zona waktu default bila TZ kosong', async () => {
    expect((await loadConfig({ BASE_URL: 'http://localhost', TZ: '' })).tz).toBe('Asia/Jakarta')
  })
})
