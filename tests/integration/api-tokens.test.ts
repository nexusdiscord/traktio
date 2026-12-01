import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { loadConfig } from '../../src/config'
import { hashToken } from '../../src/domain/token'
import { createTestContext } from '../helpers/context'

describe('add-on installation API', () => {
  let closeDb: (() => void) | undefined
  afterEach(() => closeDb?.())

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

  it('generates a private install URL after owner password verification', async () => {
    const { app, db } = await setup()

    const res = await request(app).post('/api/install').send({ password: 'test-password' })

    expect(res.status).toBe(200)
    expect(res.body.installUrl).toMatch(/^http:\/\/localhost:7000\/.+\/manifest\.json$/)
    expect(Object.keys(res.body)).toEqual(['installUrl'])
    expect(res.headers['set-cookie'][0]).toContain('traktio_gate=')
    expect(res.headers['set-cookie'][0]).toContain('HttpOnly')
    expect(res.headers['set-cookie'][0]).toContain('SameSite=Lax')

    const token = tokenFromInstallUrl(res.body.installUrl)
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(db.query('SELECT token_hash FROM tokens').get()).toEqual({ token_hash: hashToken(token) })
  })

  it('rejects an incorrect password without creating a tracking token', async () => {
    const { app, db } = await setup()

    const res = await request(app).post('/api/install').send({ password: 'incorrect' })

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'invalid password' })
    expect(db.query('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 0 })
  })

  it('regenerates the primary token while keeping a single tracking account', async () => {
    const { app, db } = await setup()
    const first = await request(app).post('/api/install').send({ password: 'test-password' })
    const firstToken = tokenFromInstallUrl(first.body.installUrl)

    const second = await request(app).post('/api/install').send({ password: 'test-password' })
    const secondToken = tokenFromInstallUrl(second.body.installUrl)

    expect(secondToken).not.toBe(firstToken)
    expect(db.query('SELECT COUNT(*) AS count FROM tokens').get()).toEqual({ count: 1 })
    expect(db.query('SELECT token_hash FROM tokens').get()).toEqual({ token_hash: hashToken(secondToken) })
  })

  it('requires the owner password even when the dashboard gate is unlocked', async () => {
    const { app } = await setup()
    const unlocked = await request(app).post('/api/session/unlock').send({ password: 'test-password' })
    const gateCookie = unlocked.headers['set-cookie'][0].split(';')[0]

    const res = await request(app).post('/api/install').set('Cookie', gateCookie).send({})

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid request' })
  })

  it('sets Secure on the dashboard cookie for HTTPS deployments', async () => {
    const { app } = await setup('https://traktio.example')

    const res = await request(app).post('/api/install').send({ password: 'test-password' })

    expect(res.status).toBe(200)
    expect(res.headers['set-cookie'][0]).toContain('Secure')
  })
})
