import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'
import { upsertProgress } from '../../src/db/progress'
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
    const ctx = createTestContext()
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
    const ctx = createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = ctx.newToken()
      const res = await request(app).get(`/${buildConfigSegment(token)}/manifest.json`)

      expect(res.status).toBe(200)
      expect(res.body.behaviorHints.configurationRequired).toBeUndefined()
      expect(res.body.behaviorHints.configurable).toBeUndefined()
    } finally {
      ctx.db.close()
    }
  })

  it('melayani katalog HTTP dengan config token', async () => {
    const ctx = createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token, tokenId } = ctx.newToken()
      upsertProgress(ctx.db, {
        tokenId,
        videoId: 'tt1',
        metaId: 'tt1',
        type: 'movie',
        season: null,
        episode: null,
        episodeTitle: null,
        positionMs: 1_200_000,
        durationMs: 6_000_000,
        state: 'in_progress',
        updatedAt: '2026-11-19T09:30:00.000Z',
      })
      const res = await request(app).get(
        `/${buildConfigSegment(token)}/catalog/movie/traktio-continue-movie.json`,
      )

      expect(res.status).toBe(200)
      expect(res.body.metas).toEqual([{ id: 'tt1', type: 'movie', name: 'tt1' }])
    } finally {
      ctx.db.close()
    }
  })

  it('memberi Cache-Control no-store pada event player', async () => {
    const ctx = createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = ctx.newToken()
      const path = `/${buildConfigSegment(token)}/player/movie/tt-cache/action=stop&currentTime=300000&duration=6000000.json`

      const res = await request(app).get(path)

      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toContain('no-store')
    } finally {
      ctx.db.close()
    }
  })

  it('memberi no-store pada path resource JSON walau bersufiks huruf besar', async () => {
    const ctx = createTestContext()
    try {
      const app = createApp(ctx.deps)
      const { token } = ctx.newToken()

      for (const suffix of ['.json', '.JSON', '.Json', '.jSoN']) {
        const res = await request(app)
          .get(`/${buildConfigSegment(token)}/catalog/movie/traktio-continue-movie${suffix}`)

        expect(res.headers['cache-control']).toContain('no-store')
      }

      const manifest = await request(app).get('/MANIFEST.JSON')
      expect(manifest.headers['cache-control']).toContain('no-store')
    } finally {
      ctx.db.close()
    }
  })

  it('tidak membajak route resource dengan SPA fallback', async () => {
    const ctx = createTestContext()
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
    const ctx = createTestContext()
    const webDistPath = mkdtempSync(path.join(tmpdir(), 'traktio-web-'))
    temporaryPaths.push(webDistPath)
    writeFileSync(path.join(webDistPath, 'index.html'), '<main>Traktio app</main>')
    try {
      const app = createApp({
        ...ctx.deps,
        config: { ...ctx.deps.config, webDistPath: path.relative(process.cwd(), webDistPath) },
      })

      const res = await request(app).get('/dashboard')

      expect(res.status).toBe(200)
      expect(res.text).toContain('<main>Traktio app</main>')
    } finally {
      ctx.db.close()
    }
  })

  it('mengembalikan 400 untuk JSON rusak tanpa mencatat token dari URL atau body', async () => {
    const sentinel = 'PRIVATE-TOKEN-SENTINEL'
    const logged: string[] = []
    const ctx = createTestContext({
      logger: {
        info: () => undefined,
        warn: () => undefined,
        error: (message, fields) => logged.push(JSON.stringify({ message, fields })),
      },
    })
    try {
      const app = createApp(ctx.deps)
      const res = await request(app)
        .post(`/api/tokens?token=${sentinel}`)
        .set('Content-Type', 'application/json')
        .send(`{"token":"${sentinel}",`)

      expect(res.status).toBe(400)
      expect(JSON.stringify(logged)).not.toContain(sentinel)
    } finally {
      ctx.db.close()
    }
  })

  it('mengembalikan 413 untuk body terlalu besar', async () => {
    const ctx = createTestContext()
    try {
      const app = createApp(ctx.deps)
      const body = JSON.stringify({ content: 'x'.repeat(40_000) })
      const res = await request(app)
        .post('/api/tokens')
        .set('Content-Type', 'application/json')
        .send(body)

      expect(res.status).toBe(413)
      expect(res.body).toEqual({ error: 'request too large' })
    } finally {
      ctx.db.close()
    }
  })

  it('mengembalikan 404 JSON untuk route web yang tidak dikenal', async () => {
    const ctx = createTestContext()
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
