import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { loadConfig } from '../../src/config'
import { hashPassword } from '../../src/web/password'
import { createTestContext } from '../helpers/context'

const timestamp = '2026-12-17T00:00:00.000Z'

describe('TMDB settings API', () => {
  let closeDb: (() => void) | undefined
  afterEach(async () => closeDb?.())

  async function setup(publicDashboard = false) {
    const config = await loadConfig({
      BASE_URL: 'http://localhost:7000',
      APP_PASSWORD: 'test-password',
    })
    const ctx = await createTestContext({
      config: {
        ...config,
        publicDashboard,
        appPasswordHash: await hashPassword('rahasia'),
      },
    })
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  it('requires owner access on private dashboards', async () => {
    const { agent } = await setup()

    expect((await agent.get('/api/settings/tmdb')).status).toBe(403)
    expect((await agent.put('/api/settings/tmdb').send({ apiKey: 'key' })).status).toBe(403)
    expect((await agent.delete('/api/settings/tmdb')).status).toBe(403)
  })

  it('requires owner access on public dashboards', async () => {
    const { agent } = await setup(true)

    expect((await agent.get('/api/settings/tmdb')).status).toBe(403)
    expect((await agent.put('/api/settings/tmdb').send({ apiKey: 'key' })).status).toBe(403)
    expect((await agent.delete('/api/settings/tmdb')).status).toBe(403)

    const login = await agent.post('/api/session/unlock').send({ password: 'rahasia' })
    expect(login.status).toBe(200)
    expect((await agent.get('/api/settings/tmdb')).status).toBe(200)
  })

  it('saves, reports, and removes a stored TMDB key without echoing it', async () => {
    const { agent, db } = await setup()
    const login = await agent.post('/api/session/unlock').send({ password: 'rahasia' })
    expect(login.status).toBe(200)
    await upsertItem(db, {
      metaId: 'tt1234567',
      type: 'series',
      name: 'Cached Series',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: null,
      tmdbCheckedAt: timestamp,
      fetchedAt: timestamp,
    })

    expect((await agent.get('/api/settings/tmdb')).body).toEqual({ configured: false, source: null })

    const saved = await agent.put('/api/settings/tmdb').send({ apiKey: '  TMDB-KEY-SENTINEL  ' })
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual({ configured: true, source: 'settings' })
    expect(saved.text).not.toContain('TMDB-KEY-SENTINEL')
    expect(await db.query('SELECT tmdb_checked_at FROM items WHERE meta_id = ?').get('tt1234567')).toEqual({
      tmdb_checked_at: null,
    })

    const status = await agent.get('/api/settings/tmdb')
    expect(status.status).toBe(200)
    expect(status.body).toEqual({ configured: true, source: 'settings' })
    expect(status.text).not.toContain('TMDB-KEY-SENTINEL')

    const removed = await agent.delete('/api/settings/tmdb')
    expect(removed.status).toBe(200)
    expect(removed.body).toEqual({ configured: false, source: null })
  })

  it('rejects invalid payloads without overwriting a stored key', async () => {
    const { agent } = await setup()
    await agent.post('/api/session/unlock').send({ password: 'rahasia' })
    await agent.put('/api/settings/tmdb').send({ apiKey: 'stored-key' })

    expect((await agent.put('/api/settings/tmdb').send({ apiKey: '   ' })).status).toBe(400)
    expect((await agent.put('/api/settings/tmdb').send({ apiKey: 'x', extra: true })).status).toBe(400)
    expect((await agent.put('/api/settings/tmdb').send({})).status).toBe(400)
    expect((await agent.get('/api/settings/tmdb')).body).toEqual({ configured: true, source: 'settings' })
  })

  it('reports an environment key as configured without exposing it', async () => {
    const { agent, deps } = await setup()
    deps.config.tmdbApiKey = 'ENV-KEY-SENTINEL'
    await agent.post('/api/session/unlock').send({ password: 'rahasia' })

    const res = await agent.get('/api/settings/tmdb')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ configured: true, source: 'environment' })
    expect(res.text).not.toContain('ENV-KEY-SENTINEL')
  })

  it('requires owner access for MDBList settings', async () => {
    const { agent } = await setup()

    expect((await agent.get('/api/settings/mdblist')).status).toBe(403)
    expect((await agent.put('/api/settings/mdblist').send({ apiKey: 'key' })).status).toBe(403)
    expect((await agent.delete('/api/settings/mdblist')).status).toBe(403)
  })

  it('saves, reports, and removes a stored MDBList key without echoing it', async () => {
    const { agent, db } = await setup()
    const login = await agent.post('/api/session/unlock').send({ password: 'rahasia' })
    expect(login.status).toBe(200)
    await upsertItem(db, {
      metaId: 'tt1234567',
      type: 'series',
      name: 'Cached Series',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: null,
      mdblistCheckedAt: timestamp,
      fetchedAt: timestamp,
    })

    expect((await agent.get('/api/settings/mdblist')).body).toEqual({ configured: false, source: null })

    const saved = await agent.put('/api/settings/mdblist').send({ apiKey: '  MDBLIST-KEY-SENTINEL  ' })
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual({ configured: true, source: 'settings' })
    expect(saved.text).not.toContain('MDBLIST-KEY-SENTINEL')
    expect(await db.query('SELECT mdblist_checked_at FROM items WHERE meta_id = ?').get('tt1234567')).toEqual({
      mdblist_checked_at: null,
    })

    const status = await agent.get('/api/settings/mdblist')
    expect(status.status).toBe(200)
    expect(status.body).toEqual({ configured: true, source: 'settings' })
    expect(status.text).not.toContain('MDBLIST-KEY-SENTINEL')

    const removed = await agent.delete('/api/settings/mdblist')
    expect(removed.status).toBe(200)
    expect(removed.body).toEqual({ configured: false, source: null })
  })

  it('rejects invalid MDBList payloads without overwriting a stored key', async () => {
    const { agent } = await setup()
    await agent.post('/api/session/unlock').send({ password: 'rahasia' })
    await agent.put('/api/settings/mdblist').send({ apiKey: 'stored-key' })

    expect((await agent.put('/api/settings/mdblist').send({ apiKey: '   ' })).status).toBe(400)
    expect((await agent.put('/api/settings/mdblist').send({ apiKey: 'x', extra: true })).status).toBe(400)
    expect((await agent.put('/api/settings/mdblist').send({})).status).toBe(400)
    expect((await agent.get('/api/settings/mdblist')).body).toEqual({ configured: true, source: 'settings' })
  })

  it('reports an environment MDBList key as configured without exposing it', async () => {
    const { agent, deps } = await setup()
    deps.config.mdblistApiKey = 'ENV-MDBLIST-SENTINEL'
    await agent.post('/api/session/unlock').send({ password: 'rahasia' })

    const res = await agent.get('/api/settings/mdblist')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ configured: true, source: 'environment' })
    expect(res.text).not.toContain('ENV-MDBLIST-SENTINEL')
  })
})
