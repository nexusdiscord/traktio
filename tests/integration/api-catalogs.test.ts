import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

describe('custom catalogs API', () => {
  let closeDb: (() => void) | undefined

  afterEach(() => {
    closeDb?.()
    closeDb = undefined
  })

  async function setup(publicDashboard = true) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  function cacheTitle(db: Parameters<typeof upsertItem>[0], metaId: string, type: 'movie' | 'series', name: string) {
    upsertItem(db, {
      metaId,
      type,
      name,
      poster: `https://image/${metaId}.jpg`,
      background: null,
      releaseInfo: '2020',
      videos: null,
      fetchedAt: '2026-12-01T00:00:00.000Z',
    })
  }

  it('creates, lists, renames, and deletes catalogs', async () => {
    const { agent } = await setup()

    const created = await agent.post('/api/catalogs').send({ name: 'Sci-Fi', type: 'movie' })

    expect(created.status).toBe(201)
    expect(created.body.catalog).toMatchObject({ name: 'Sci-Fi', type: 'movie', itemCount: 0 })
    expect((await agent.get('/api/catalogs')).body.catalogs.map((catalog: { name: string }) => catalog.name))
      .toEqual(['Sci-Fi'])
    expect((await agent.get('/api/catalogs?type=series')).body.catalogs).toEqual([])

    const renamed = await agent.patch(`/api/catalogs/${created.body.catalog.id}`).send({ name: 'Favorites' })
    expect(renamed.body.catalog.name).toBe('Favorites')

    const deleted = await agent.delete(`/api/catalogs/${created.body.catalog.id}`)
    expect(deleted.status).toBe(200)
    expect((await agent.get('/api/catalogs')).body.catalogs).toEqual([])
  })

  it('adds cached titles by IMDb id and removes them', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt1', 'movie', 'Cached Movie')
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Picks', type: 'movie' })).body.catalog

    const added = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt1' })

    expect(added.status).toBe(200)
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items).toEqual([
      { metaId: 'tt1', name: 'Cached Movie', poster: 'https://image/tt1.jpg', releaseInfo: '2020', type: 'movie' },
    ])

    const removed = await agent.delete(`/api/catalogs/${catalog.id}/items/tt1`)
    expect(removed.status).toBe(200)
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items).toEqual([])
  })

  it('rejects titles that do not match the catalog type', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt2', 'series', 'Cached Series')
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Movies', type: 'movie' })).body.catalog

    const res = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt2' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'title not found' })
  })

  it('validates names and types and duplicate names', async () => {
    const { agent } = await setup()

    expect((await agent.post('/api/catalogs').send({ name: '  ', type: 'movie' })).status).toBe(400)
    expect((await agent.post('/api/catalogs').send({ name: 'X', type: 'book' })).status).toBe(400)
    await agent.post('/api/catalogs').send({ name: 'Picks', type: 'movie' })
    expect((await agent.post('/api/catalogs').send({ name: 'picks', type: 'series' })).status).toBe(409)
  })

  it('returns 404 for catalogs of another token', async () => {
    const { agent, db } = await setup()
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Mine', type: 'movie' })).body.catalog
    db.query('UPDATE custom_catalogs SET token_id = 99 WHERE id = ?').run(catalog.id)

    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).status).toBe(404)
    expect((await agent.delete(`/api/catalogs/${catalog.id}`)).status).toBe(404)
  })

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false)

    const res = await request(app).get('/api/catalogs')

    expect(res.status).toBe(403)
  })
})
