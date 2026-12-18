import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { hashPassword } from '../../src/web/password'
import { loadConfig } from '../../src/config'
import { createTestContext } from '../helpers/context'

describe('optional dashboard password', () => {
  let closeDb: (() => void) | undefined
  afterEach(() => closeDb?.())

  async function setup(password?: string) {
    const config = await loadConfig({ BASE_URL: 'http://localhost:7000', APP_PASSWORD: 'test-password' })
    const ctx = await createTestContext({
      config: { ...config, appPasswordHash: password ? await hashPassword(password) : undefined },
    })
    closeDb = () => ctx.db.close()
    return { ...ctx, app: createApp(ctx.deps) }
  }

  it('tanpa APP_PASSWORD, history tidak meminta password', async () => {
    const { app, newToken } = await setup()
    const { token } = newToken()

    const res = await request(app).get('/api/history').set('Cookie', `traktio_token=${token}`)

    expect(res.status).toBe(200)
    expect(res.body.gate).toBeUndefined()
  })

  it('dengan APP_PASSWORD, session saja belum cukup', async () => {
    const { app, newToken } = await setup('rahasia')
    const { token } = newToken()

    const res = await request(app).get('/api/history').set('Cookie', `traktio_token=${token}`)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })

  it('password yang benar membuka akses dan mengeset cookie gate', async () => {
    const { app, newToken } = await setup('rahasia')
    const { token } = newToken()

    const login = await request(app).post('/api/session/unlock').send({ password: 'rahasia' })

    expect(login.status).toBe(200)
    expect(login.body).toEqual({ unlocked: true })
    const gateCookie = login.headers['set-cookie'][0].split(';')[0]

    const res = await request(app)
      .get('/api/history')
      .set('Cookie', `traktio_token=${token}; ${gateCookie}`)

    expect(res.status).toBe(200)
  })

  it('password yang salah ditolak tanpa membocorkan hash', async () => {
    const { app } = await setup('rahasia')

    const res = await request(app).post('/api/session/unlock').send({ password: 'salah' })

    expect(res.status).toBe(401)
    expect(JSON.stringify(res.body)).not.toMatch(/[0-9a-f]{64}/)
  })

  it('unlock dibatasi rate limit agar tidak bisa ditebak berulang', async () => {
    const { app } = await setup('rahasia')

    for (let i = 0; i < 5; i++) {
      expect((await request(app).post('/api/session/unlock').send({ password: 'salah' })).status).toBe(401)
    }

    expect((await request(app).post('/api/session/unlock').send({ password: 'rahasia' })).status).toBe(429)
  })

  it('status sesi melaporkan apakah password dibutuhkan dan sudah terbuka', async () => {
    const { app } = await setup('rahasia')

    const locked = await request(app).get('/api/session')
    expect(locked.body).toEqual({
      public: false,
      passwordRequired: true,
      unlocked: false,
      ownerUnlocked: false,
      addonConfigured: false,
    })

    const login = await request(app).post('/api/session/unlock').send({ password: 'rahasia' })
    const gateCookie = login.headers['set-cookie'][0].split(';')[0]
    const unlocked = await request(app).get('/api/session').set('Cookie', gateCookie)
    expect(unlocked.body).toEqual({
      public: false,
      passwordRequired: true,
      unlocked: true,
      ownerUnlocked: true,
      addonConfigured: false,
    })
  })

  it('tanpa APP_PASSWORD, status sesi melaporkan tidak perlu password', async () => {
    const { app } = await setup()

    expect((await request(app).get('/api/session')).body).toEqual({
      public: false,
      passwordRequired: false,
      unlocked: true,
      ownerUnlocked: true,
      addonConfigured: false,
    })
  })

  it('dashboard gate cookie does not bypass owner password for add-on link generation', async () => {
    const { app } = await setup('rahasia')
    const login = await request(app).post('/api/session/unlock').send({ password: 'rahasia' })
    const gateCookie = login.headers['set-cookie'][0].split(';')[0]

    const res = await request(app).post('/api/install').set('Cookie', gateCookie).send({ password: 'wrong' })

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'invalid password' })
  })
})
