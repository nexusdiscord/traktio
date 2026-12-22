import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { createCustomCatalog, reorderCatalogs, setCatalogEnabled } from '../../src/db/catalogs'
import { setWatchlistEnabled, setWatchlistPosition } from '../../src/db/settings'
import { addToWatchlist } from '../../src/db/watchlist'
import { buildConfigSegment } from '../../src/domain/install'
import { createTestContext } from '../helpers/context'

describe('HTTP addon and web routes', () => {
  const temporaryPaths: string[] = []
  const cleanup = () => {
    for (const tempPath of temporaryPaths.splice(0)) {
      rmSync(tempPath, { recursive: true, force: true })
    }
  }

  afterEach(cleanup)

  it('melayani manifest di root dengan CORS', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const res = await request(app).get('/manifest.json')

      expect(res.status).toBe(200)
      expect(res.body.id).toBe('org.traktio')
      expect(res.headers['access-control-allow-origin']).toBe('*')
    } finally {
      ctx.db.close()
    }
  })

  it('melayani manifest pada URL config tanpa petunjuk konfigurasi', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = await ctx.newToken()
      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.status).toBe(200)
      expect(res.body.behaviorHints.configurationRequired).toBeUndefined()
      expect(res.body.behaviorHints.configurable).toBeUndefined()
    } finally {
      ctx.db.close()
    }
  })

  it('menambahkan catalog buatan user ke manifest config', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token, tokenId } = await ctx.newToken()
      await createCustomCatalog(ctx.db, tokenId, 'My Picks', 'movie', '2026-12-01T00:00:00.000Z')

      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.status).toBe(200)
      const catalog = res.body.catalogs.find((entry: { name: string }) => entry.name === 'My Picks')
      expect(catalog).toMatchObject({ type: 'movie' })
      expect(catalog.id).toMatch(/^traktio-custom-\d+$/)
    } finally {
      ctx.db.close()
    }
  })

  it('menampilkan hanya catalog aktif sesuai urutan halaman Catalogs', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token, tokenId } = await ctx.newToken()
      const first = await createCustomCatalog(ctx.db, tokenId, 'First', 'movie', '2026-12-01T00:00:00.000Z')
      const second = await createCustomCatalog(ctx.db, tokenId, 'Second', 'series', '2026-12-01T00:00:00.000Z')
      const hidden = await createCustomCatalog(ctx.db, tokenId, 'Hidden', 'movie', '2026-12-01T00:00:00.000Z')
      await setCatalogEnabled(ctx.db, tokenId, hidden.id, false, '2026-12-01T00:00:00.000Z')
      expect(await reorderCatalogs(ctx.db, tokenId, [second.id, 0, hidden.id, first.id])).toBe(true)
      await setWatchlistPosition(ctx.db, 1, '2026-12-01T00:00:00.000Z')

      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.body.catalogs.map((entry: { id: string }) => entry.id)).toEqual([
        `traktio-custom-${second.id}`,
        'traktio-watchlist-movie',
        'traktio-watchlist-series',
        `traktio-custom-${first.id}`,
      ])
    } finally {
      ctx.db.close()
    }
  })

  it('tidak menampilkan catalog disabled di manifest', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token, tokenId } = await ctx.newToken()
      const catalog = await createCustomCatalog(ctx.db, tokenId, 'Hidden Picks', 'movie', '2026-12-01T00:00:00.000Z')
      await setCatalogEnabled(ctx.db, tokenId, catalog.id, false, '2026-12-01T00:00:00.000Z')

      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.body.catalogs.map((entry: { name: string }) => entry.name)).not.toContain('Hidden Picks')
    } finally {
      ctx.db.close()
    }
  })

  it('menyembunyikan Watchlist dari manifest saat dinonaktifkan', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token, tokenId } = await ctx.newToken()
      await setWatchlistEnabled(ctx.db, false, '2026-12-21T00:00:00.000Z')
      await createCustomCatalog(ctx.db, tokenId, 'My Picks', 'movie', '2026-12-01T00:00:00.000Z')

      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.status).toBe(200)
      expect(res.body.catalogs.map((entry: { id: string }) => entry.id))
        .not.toContain('traktio-watchlist-movie')
      expect(res.body.catalogs.map((entry: { id: string }) => entry.id))
        .not.toContain('traktio-watchlist-series')
      expect(res.body.catalogs.map((entry: { id: string }) => entry.id))
        .not.toContain('traktio-continue-movie')
      expect(res.body.catalogs.map((entry: { id: string }) => entry.id))
        .not.toContain('traktio-continue-series')
      const customIds = res.body.catalogs
        .filter((entry: { id: string }) => entry.id.startsWith('traktio-custom-'))
        .map((entry: { id: string }) => entry.id)
      expect(customIds).toHaveLength(1)
      expect(customIds[0]).toMatch(/^traktio-custom-\d+$/)
    } finally {
      ctx.db.close()
    }
  })

  it('menampilkan kembali Watchlist di manifest saat diaktifkan', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = await ctx.newToken()
      await setWatchlistEnabled(ctx.db, true, '2026-12-21T00:00:00.000Z')

      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.body.catalogs.map((entry: { id: string }) => entry.id))
        .toEqual(expect.arrayContaining(['traktio-watchlist-movie', 'traktio-watchlist-series']))
    } finally {
      ctx.db.close()
    }
  })

  it('mempertahankan Watchlist di manifest dasar tanpa config', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)

      const res = await request(app).get('/manifest.json')

      expect(res.status).toBe(200)
      const ids = res.body.catalogs.map((entry: { id: string }) => entry.id)
      expect(ids).toEqual(expect.arrayContaining(['traktio-watchlist-movie', 'traktio-watchlist-series']))
      expect(ids).not.toContain('traktio-continue-movie')
      expect(ids).not.toContain('traktio-continue-series')
    } finally {
      ctx.db.close()
    }
  })

  it('melayani katalog HTTP dengan config token', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token, tokenId } = await ctx.newToken()
      await addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:30:00.000Z')
      const res = await request(app).get(
        `/${buildConfigSegment(token)}/catalog/movie/traktio-watchlist-movie.json`,
      )

      expect(res.status).toBe(200)
      expect(res.body.metas).toEqual([{ id: 'tt1', type: 'movie', name: 'tt1' }])
    } finally {
      ctx.db.close()
    }
  })

  it('memberi Cache-Control no-store pada event player', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = await ctx.newToken()
      const path = `/${buildConfigSegment(token)}/player/movie/tt-cache/action=stop&currentTime=300000&duration=6000000.json`

      const res = await request(app).get(path)

      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toContain('no-store')
    } finally {
      ctx.db.close()
    }
  })

  it('memberi no-store pada path resource JSON walau bersufiks huruf besar', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = await ctx.newToken()

      for (const suffix of ['.json', '.JSON', '.Json', '.jSoN']) {
        const res = await request(app)
          .get(`/${buildConfigSegment(token)}/catalog/movie/traktio-watchlist-movie${suffix}`)

        expect(res.headers['cache-control']).toContain('no-store')
      }

      const manifest = await request(app).get('/MANIFEST.JSON')
      expect(manifest.headers['cache-control']).toContain('no-store')
    } finally {
      ctx.db.close()
    }
  })

  it('tidak membajak route resource dengan SPA fallback', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const res = await request(app).get('/catalog/movie/tidak-ada.json')

      expect(res.headers['content-type']).toContain('application/json')
      expect(res.body).toEqual({ metas: [] })
    } finally {
      ctx.db.close()
    }
  })

  it('mengirim halaman SPA untuk route web yang dikenal', async () => {
    const ctx = await createTestContext()
    const webDistPath = mkdtempSync(path.join(tmpdir(), 'traktio-web-'))
    temporaryPaths.push(webDistPath)
    writeFileSync(path.join(webDistPath, 'index.html'), '<main>Traktio app</main>')
    try {
      const app = createApp({
        ...ctx.deps,
        config: { ...ctx.deps.config, webDistPath: path.relative(process.cwd(), webDistPath) },
      })

      for (const route of ['/', '/dashboard', '/configure', '/calendar', '/catalog', '/stats', '/search', '/title/movie/tt1234567', '/person/42', '/company/174']) {
        const res = await request(app).get(route)

        expect(res.status).toBe(200)
        expect(res.text).toContain('<main>Traktio app</main>')
      }
    } finally {
      ctx.db.close()
    }
  })

  it('mengembalikan 400 untuk JSON rusak tanpa mencatat token dari URL atau body', async () => {
    const sentinel = 'PRIVATE-TOKEN-SENTINEL'
    const logged: string[] = []
    const ctx = await createTestContext({
      logger: {
        info: () => undefined,
        warn: () => undefined,
        error: (message, fields) => logged.push(JSON.stringify({ message, fields })),
      },
    })
    try {
      const app = createApp(ctx.deps)
      const res = await request(app)
        .post(`/api/session/unlock?token=${sentinel}`)
        .set('Content-Type', 'application/json')
        .send(`{"password":"${sentinel}",`)

      expect(res.status).toBe(400)
      expect(JSON.stringify(logged)).not.toContain(sentinel)
    } finally {
      ctx.db.close()
    }
  })

  it('mengembalikan 413 untuk body terlalu besar', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const body = JSON.stringify({ content: 'x'.repeat(40_000) })
      const res = await request(app)
        .post('/api/session/unlock')
        .set('Content-Type', 'application/json')
        .send(body)

      expect(res.status).toBe(413)
      expect(res.body).toEqual({ error: 'request too large' })
    } finally {
      ctx.db.close()
    }
  })

  it('mencatat detail aman untuk error SQLite pada API dashboard', async () => {
    const logs: Array<{ message: string; fields?: Record<string, unknown> }> = []
    const ctx = await createTestContext({
      logger: {
        info: () => undefined,
        warn: () => undefined,
        error: (message, fields) => logs.push({ message, fields }),
      },
    })
    try {
      const app = createApp(ctx.deps)
      await ctx.db.query('DROP TABLE tokens').run()

      const res = await request(app).get('/api/session')

      expect(res.status).toBe(500)
      expect(logs[0]).toMatchObject({
        message: 'http request failed',
        fields: {
          route: '/api/session',
          errorType: 'SQLiteError',
          sqliteCode: 'SQLITE_ERROR',
          sqliteError: 'no such table: tokens',
        },
      })
    } finally {
      ctx.db.close()
    }
  })

  it('mencatat detail aman untuk error SQLite pada katalog add-on', async () => {
    const logs: Array<{ message: string; fields?: Record<string, unknown> }> = []
    const ctx = await createTestContext({
      logger: {
        info: () => undefined,
        warn: () => undefined,
        error: (message, fields) => logs.push({ message, fields }),
      },
    })
    try {
      const app = createApp(ctx.deps)
      const { token } = await ctx.newToken()
      await ctx.db.query('DROP TABLE watchlist_items').run()

      const res = await request(app).get(
        `/${buildConfigSegment(token)}/catalog/movie/traktio-watchlist-movie.json`,
      )

      expect(res.status).toBe(500)
      expect(logs[0]).toMatchObject({
        message: 'stremio request failed',
        fields: {
          route: '/addon/catalog',
          errorType: 'SQLiteError',
          sqliteCode: 'SQLITE_ERROR',
          sqliteError: 'no such table: watchlist_items',
        },
      })
    } finally {
      ctx.db.close()
    }
  })

  it('mengembalikan 404 JSON untuk route web yang tidak dikenal', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const res = await request(app).get('/not-a-page')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'not found' })
    } finally {
      ctx.db.close()
    }
  })
})
