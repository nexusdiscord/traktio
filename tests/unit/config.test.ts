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

  it('hanya menerima BASE_URL dengan skema HTTP atau HTTPS', () => {
    expect(() => loadConfig({ BASE_URL: 'ftp://example.com' })).toThrow(/BASE_URL/)
    expect(() => loadConfig({ BASE_URL: 'traktio.example' })).toThrow(/BASE_URL/)
    expect(() => loadConfig({ BASE_URL: 'http://' })).toThrow(/BASE_URL/)
    expect(() => loadConfig({ BASE_URL: '://example.com' })).toThrow(/BASE_URL/)
  })

  it('menolak BASE_URL yang memuat whitespace atau query', () => {
    expect(() => loadConfig({ BASE_URL: 'http://exa mple.com' })).toThrow(/BASE_URL/)
    expect(() => loadConfig({ BASE_URL: 'http://example.com/?a=1' })).toThrow(/BASE_URL/)
    expect(() => loadConfig({ BASE_URL: 'http://example.com/#x' })).toThrow(/BASE_URL/)
  })

  it('menolak BASE_URL yang memuat kredensial', () => {
    expect(() => loadConfig({ BASE_URL: 'http://user:pass@example.com' })).toThrow(/BASE_URL/)
    expect(() => loadConfig({ BASE_URL: 'https://token@example.com' })).toThrow(/BASE_URL/)
  })

  it('menerima PORT numerik penuh dalam rentang 0-65535', () => {
    expect(loadConfig({ BASE_URL: 'http://localhost', PORT: '0' }).port).toBe(0)
    expect(loadConfig({ BASE_URL: 'http://localhost', PORT: '7001' }).port).toBe(7001)
    expect(loadConfig({ BASE_URL: 'http://localhost', PORT: '65535' }).port).toBe(65535)
  })

  it('menolak PORT yang tidak numerik penuh atau di luar rentang', () => {
    for (const port of ['abc', '70.5', '7000abc', '-1', '+7000', '65536', '99999', '0x1f', '7 000']) {
      expect(() => loadConfig({ BASE_URL: 'http://localhost', PORT: port })).toThrow(/PORT/)
    }
  })

  it('memakai port default bila PORT kosong', () => {
    expect(loadConfig({ BASE_URL: 'http://localhost', PORT: '' }).port).toBe(7000)
    expect(loadConfig({ BASE_URL: 'http://localhost', PORT: '   ' }).port).toBe(7000)
  })

  it('menerima zona waktu IANA yang valid', () => {
    expect(loadConfig({ BASE_URL: 'http://localhost', TZ: 'UTC' }).tz).toBe('UTC')
    expect(loadConfig({ BASE_URL: 'http://localhost', TZ: 'Europe/Amsterdam' }).tz).toBe('Europe/Amsterdam')
  })

  it('menolak zona waktu yang tidak dikenal', () => {
    expect(() => loadConfig({ BASE_URL: 'http://localhost', TZ: 'Asia/Jakartaa' })).toThrow(/TZ/)
    expect(() => loadConfig({ BASE_URL: 'http://localhost', TZ: 'Nusantara/Utara' })).toThrow(/TZ/)
  })

  it('memakai zona waktu default bila TZ kosong', () => {
    expect(loadConfig({ BASE_URL: 'http://localhost', TZ: '' }).tz).toBe('Asia/Jakarta')
  })
})
