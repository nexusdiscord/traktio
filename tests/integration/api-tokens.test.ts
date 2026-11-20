import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'
import { loadConfig } from '../../src/config'
import { buildConfigSegment } from '../../src/domain/install'
import { createTestContext } from '../helpers/context'

describe('token API', () => {
  let closeDb: (() => void) | undefined

  afterEach(() => closeDb?.())

  function setup(baseUrl = 'http://localhost:7000') {
    const ctx = createTestContext({ config: loadConfig({ BASE_URL: baseUrl }) })
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ctx, app, agent: request.agent(app) }
  }

  it('membuat token, mengeset cookie, dan mengembalikan install url', async () => {
    const { app } = setup()

    const res = await request(app).post('/api/tokens')

    expect(res.status).toBe(200)
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(res.body.installUrl).toBe(
      `http://localhost:7000/${buildConfigSegment(res.body.token)}/manifest.json`,
    )
    expect(res.headers['set-cookie'][0]).toContain('traktio_token=')
    expect(res.headers['set-cookie'][0]).toContain('HttpOnly')
    expect(res.headers['set-cookie'][0]).toContain('SameSite=Lax')
  })

  it('tidak membuat token baru bila cookie valid', async () => {
    const { ctx, agent } = setup()

    const first = await agent.post('/api/tokens')
    const second = await agent.post('/api/tokens')

    expect(second.body.token).toBe(first.body.token)
    expect(ctx.db.prepare('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 1 })
  })

  it('membuat token baru dengan ?new=1', async () => {
    const { ctx, agent } = setup()

    const first = await agent.post('/api/tokens')
    const second = await agent.post('/api/tokens?new=1')

    expect(second.status).toBe(200)
    expect(second.body.token).not.toBe(first.body.token)
    expect(ctx.db.prepare('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 2 })
  })

  it('login dengan token yang sudah ada lewat body', async () => {
    const { app, ctx } = setup()
    const token = ctx.newToken().token

    const res = await request(app).post('/api/tokens').send({ token })

    expect(res.status).toBe(200)
    expect(res.body.token).toBe(token)
    expect(res.headers['set-cookie'][0]).toContain('traktio_token=')
  })

  it('menolak token yang tidak dikenal pada body', async () => {
    const { app } = setup()

    expect((await request(app).post('/api/tokens').send({ token: 'palsu' })).status).toBe(401)
  })

  it('GET /api/me mengembalikan install url dan preview token', async () => {
    const { agent } = setup()
    const created = await agent.post('/api/tokens')

    const me = await agent.get('/api/me')

    expect(me.status).toBe(200)
    expect(me.headers['cache-control']).toContain('no-store')
    expect(me.body.installUrl).toContain('/manifest.json')
    expect(me.body.tokenPreview).toBe(`${created.body.token.slice(0, 6)}…`)
    expect(me.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('menolak cookie palsu dengan 401', async () => {
    const { app } = setup()

    const res = await request(app).get('/api/me').set('Cookie', 'traktio_token=palsu')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'unauthorized' })
  })

  it('rate limit lima pembuatan token per jam per IP', async () => {
    const { app } = setup()

    for (let i = 0; i < 5; i++) {
      expect((await request(app).post('/api/tokens?new=1')).status).toBe(200)
    }
    expect((await request(app).post('/api/tokens?new=1')).status).toBe(429)
  })

  it('reveal mengembalikan token sesi hanya setelah login', async () => {
    const { app, agent } = setup()
    const created = await agent.post('/api/tokens')

    expect(await agent.post('/api/token/reveal').then((res) => res.body))
      .toEqual({ token: created.body.token })
    expect((await request(app).post('/api/token/reveal')).status).toBe(401)
  })

  it('logout menghapus cookie', async () => {
    const { agent } = setup()
    await agent.post('/api/tokens')

    const logout = await agent.post('/api/logout')

    expect(logout.status).toBe(200)
    expect(logout.headers['set-cookie'][0]).toContain('Expires=Thu, 01 Jan 1970')
    expect((await agent.get('/api/me')).status).toBe(401)
  })

  it('menandai cookie Secure hanya untuk BASE_URL https', async () => {
    const { app } = setup('https://traktio.example')

    const res = await request(app).post('/api/tokens')

    expect(res.headers['set-cookie'][0]).toContain('Secure')
  })
})
