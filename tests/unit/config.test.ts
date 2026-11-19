import { describe, expect, it } from 'vitest'
import { loadConfig } from '../../src/config'

describe('loadConfig', () => {
  it('memakai default lokal dan membuang trailing slash', () => {
    const cfg = loadConfig({ BASE_URL: 'http://localhost:7000/' })
    expect(cfg.baseUrl).toBe('http://localhost:7000')
    expect(cfg.port).toBe(7000)
    expect(cfg.databasePath).toBe('./data/traktio.db')
    expect(cfg.tz).toBe('Asia/Jakarta')
    expect(cfg.isProduction).toBe(false)
  })

  it('menandai https sebagai secure', () => {
    expect(loadConfig({ BASE_URL: 'https://traktio.example' }).cookieSecure).toBe(true)
    expect(loadConfig({ BASE_URL: 'http://localhost:7000' }).cookieSecure).toBe(false)
  })

  it('melempar bila BASE_URL tidak ada', () => {
    expect(() => loadConfig({})).toThrow(/BASE_URL/)
  })
})
