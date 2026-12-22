import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { loadConfig } from '../../src/config'
import { hashToken } from '../../src/domain/token'
import { createTestContext } from '../helpers/context'

describe('add-on installation API', () => {
  let closeDb: (() => void) | undefined
  afterEach(async () => closeDb?.())

  async function setup(baseUrl = 'http://localhost:7000') {
    const config = await loadConfig({ BASE_URL: baseUrl, APP_PASSWORD: 'test-password' })
    const ctx = await createTestContext({ config })
    closeDb = () => ctx.db.close()
    return { ...ctx, app: createApp(ctx.deps) }
  }

  function tokenFromInstallUrl(installUrl: string): string {
    const encodedConfig = new URL(installUrl).pathname.split('/')[1]
    return JSON.parse(decodeURIComponent(encodedConfig)).token
  }

  it('generates a private install URL for an owner session', async () => {
    const { app, db } = await setup()
    const agent = request.agent(app)
    await agent.post('/api/session/unlock').send({ password: 'test-password' })

    const res = await agent.post('/api/install')

    expect(res.status).toBe(200)
    expect(res.body.installUrl).toMatch(/^http:\/\/localhost:7000\/.+\/manifest\.json$/)
    expect(Object.keys(res.body)).toEqual(['installUrl'])

    const token = tokenFromInstallUrl(res.body.installUrl)
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(await db.query('SELECT token_hash FROM tokens').get()).toEqual({ token_hash: hashToken(token) })
  })

  it('rejects install URL generation without an owner session', async () => {
    const { app, db } = await setup()

    const res = await request(app).post('/api/install')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
    expect(await db.query('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 0 })
  })

  it('regenerates the primary token while keeping a single tracking account', async () => {
    const { app, db } = await setup()
    const agent = request.agent(app)
    await agent.post('/api/session/unlock').send({ password: 'test-password' })
    const first = await agent.post('/api/install')
    const firstToken = tokenFromInstallUrl(first.body.installUrl)

    const second = await agent.post('/api/install')
    const secondToken = tokenFromInstallUrl(second.body.installUrl)

    expect(secondToken).not.toBe(firstToken)
    expect(await db.query('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 1 })
    expect(await db.query('SELECT token_hash FROM tokens').get()).toEqual({ token_hash: hashToken(secondToken) })
  })

  it('does not ask for the password again once the owner session is unlocked', async () => {
    const { app } = await setup()
    const agent = request.agent(app)
    await agent.post('/api/session/unlock').send({ password: 'test-password' })

    const res = await agent.post('/api/install')

    expect(res.status).toBe(200)
    expect(res.body.installUrl).toContain('/manifest.json')
  })

  it('keeps the same install URL until it is regenerated', async () => {
    const { app } = await setup()
    const agent = request.agent(app)
    await agent.post('/api/session/unlock').send({ password: 'test-password' })

    const first = await agent.get('/api/install')
    const second = await agent.get('/api/install')

    expect(first.status).toBe(200)
    expect(first.body.installUrl).toContain('/manifest.json')
    expect(second.body.installUrl).toBe(first.body.installUrl)

    const regenerated = await agent.post('/api/install')

    expect(regenerated.body.installUrl).not.toBe(first.body.installUrl)
  })

  it('requires an owner session to read the install URL', async () => {
    const { app } = await setup()

    const res = await request(app).get('/api/install')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('returns a null install URL for a legacy token without a stored value', async () => {
    const { app, db } = await setup()
    await db.query("INSERT INTO tokens (token_hash, created_at) VALUES ('legacy-hash', '2026-01-01')").run()
    const agent = request.agent(app)
    await agent.post('/api/session/unlock').send({ password: 'test-password' })

    const res = await agent.get('/api/install')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ installUrl: null })
  })

  it('logs out by clearing the dashboard cookie', async () => {
    const { app } = await setup()
    const agent = request.agent(app)
    await agent.post('/api/session/unlock').send({ password: 'test-password' })
    expect((await agent.get('/api/session')).body.ownerUnlocked).toBe(true)

    const res = await agent.post('/api/session/logout')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ unlocked: false })
    expect(res.headers['set-cookie'][0]).toContain('traktio_gate=')
    expect((await agent.get('/api/session')).body.ownerUnlocked).toBe(false)
  })

  it('sets Secure on the dashboard cookie for HTTPS deployments', async () => {
    const { app } = await setup('https://traktio.example')

    const res = await request(app).post('/api/session/unlock').send({ password: 'test-password' })

    expect(res.status).toBe(200)
    expect(res.headers['set-cookie'][0]).toContain('Secure')
  })
})
