import { afterEach, describe, expect, it, vi } from 'bun:test'
import { createApp } from '../../src/app'
import { upsertItem } from '../../src/db/items'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

const originalFetch = globalThis.fetch
const stubGlobal = (name: string, value: unknown) => {
  ;(globalThis as unknown as Record<string, unknown>)[name] = value
}

describe('custom catalogs API', () => {
  let closeDb: (() => void) | undefined

  afterEach(() => {
    closeDb?.()
    closeDb = undefined
    globalThis.fetch = originalFetch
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

    const created = await agent.post('/api/catalogs').send({ name: 'Sci-Fi' })

    expect(created.status).toBe(201)
    expect(created.body.catalog).toMatchObject({ name: 'Sci-Fi', itemCount: 0 })
    expect((await agent.get('/api/catalogs')).body.catalogs.map((catalog: { name: string }) => catalog.name))
      .toEqual(['Sci-Fi'])

    const renamed = await agent.patch(`/api/catalogs/${created.body.catalog.id}`).send({ name: 'Favorites' })
    expect(renamed.body.catalog.name).toBe('Favorites')

    const deleted = await agent.delete(`/api/catalogs/${created.body.catalog.id}`)
    expect(deleted.status).toBe(200)
    expect((await agent.get('/api/catalogs')).body.catalogs).toEqual([])
  })

  it('adds cached titles by IMDb id and removes them', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt1', 'movie', 'Cached Movie')
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Picks' })).body.catalog

    const added = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt1', type: 'movie' })

    expect(added.status).toBe(200)
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items).toEqual([
      { metaId: 'tt1', name: 'Cached Movie', poster: 'https://image/tt1.jpg', releaseInfo: '2020', type: 'movie' },
    ])

    const removed = await agent.delete(`/api/catalogs/${catalog.id}/items/tt1`)
    expect(removed.status).toBe(200)
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items).toEqual([])
  })

  it('accepts a series title in the same catalog as a movie', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt1', 'movie', 'Cached Movie')
    cacheTitle(db, 'tt2', 'series', 'Cached Series')
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Picks' })).body.catalog

    const movieAdded = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt1', type: 'movie' })
    const seriesAdded = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt2', type: 'series' })
    const wrongType = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt2', type: 'movie' })

    expect(movieAdded.status).toBe(200)
    expect(seriesAdded.status).toBe(200)
    expect(wrongType.status).toBe(400)
    expect(wrongType.body).toEqual({ error: 'title not found' })

    const items = (await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items
    expect(items.map((item: { metaId: string }) => item.metaId).sort()).toEqual(['tt1', 'tt2'])
    expect(items.map((item: { type: string }) => item.type).sort()).toEqual(['movie', 'series'])
  })

  it('rejects titles that do not match the requested type', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt2', 'series', 'Cached Series')
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Movies' })).body.catalog

    const res = await agent.post(`/api/catalogs/${catalog.id}/items`).send({ metaId: 'tt2', type: 'movie' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'title not found' })
  })

  it('validates names and duplicate names', async () => {
    const { agent } = await setup()

    expect((await agent.post('/api/catalogs').send({ name: '  ' })).status).toBe(400)
    expect((await agent.post('/api/catalogs').send({ name: 'X', type: 'book' })).status).toBe(400)
    await agent.post('/api/catalogs').send({ name: 'Picks' })
    expect((await agent.post('/api/catalogs').send({ name: 'picks' })).status).toBe(409)
  })

  it('returns 404 for catalogs of another token', async () => {
    const { agent, db } = await setup()
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Mine' })).body.catalog
    db.query('UPDATE custom_catalogs SET token_id = 99 WHERE id = ?').run(catalog.id)

    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).status).toBe(404)
    expect((await agent.delete(`/api/catalogs/${catalog.id}`)).status).toBe(404)
  })

  it('updates enabled state and reorders catalogs', async () => {
    const { agent } = await setup()
    const a = (await agent.post('/api/catalogs').send({ name: 'A' })).body.catalog
    const b = (await agent.post('/api/catalogs').send({ name: 'B' })).body.catalog

    const disabled = await agent.patch(`/api/catalogs/${a.id}`).send({ enabled: false })

    expect(disabled.body.catalog.enabled).toBe(false)

    const reordered = await agent.post('/api/catalogs/reorder').send({ ids: [b.id, a.id] })

    expect(reordered.status).toBe(200)
    expect((await agent.get('/api/catalogs')).body.catalogs.map((catalog: { name: string }) => catalog.name))
      .toEqual(['B', 'A'])
  })

  it('applies bulk actions', async () => {
    const { agent } = await setup()
    const a = (await agent.post('/api/catalogs').send({ name: 'A' })).body.catalog
    const b = (await agent.post('/api/catalogs').send({ name: 'B' })).body.catalog

    const disabled = await agent.post('/api/catalogs/bulk').send({ ids: [a.id, b.id], action: 'disable' })
    expect(disabled.status).toBe(200)
    expect(disabled.body.catalogs.every((catalog: { enabled: boolean }) => !catalog.enabled)).toBe(true)

    const enabled = await agent.post('/api/catalogs/bulk').send({ ids: [a.id], action: 'enable' })
    expect(enabled.body.catalogs.find((catalog: { id: number }) => catalog.id === a.id).enabled).toBe(true)

    const deleted = await agent.post('/api/catalogs/bulk').send({ ids: [b.id], action: 'delete' })
    expect(deleted.body.catalogs.map((catalog: { name: string }) => catalog.name)).toEqual(['A'])
  })

  it('imports an MDBList playlist by URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [
        { imdb_id: 'tt1', mediatype: 'movie' },
        { imdb_id: 'tt2', mediatype: 'show' },
        { imdb_id: 'tt3', mediatype: 'movie' },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    stubGlobal('fetch', fetchMock)
    const { agent, deps } = await setup()
    deps.config.mdblistApiKey = 'MDB-KEY'
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Imported' })).body.catalog

    const res = await agent.post(`/api/catalogs/${catalog.id}/import`)
      .send({ url: 'https://mdblist.com/lists/someone/best-of' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ imported: 3, skipped: 0 })
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/lists/someone/best-of/items')
    expect(url.searchParams.get('unified')).toBe('true')
    expect(url.searchParams.get('apikey')).toBe('MDB-KEY')
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items.map((item: { metaId: string }) => item.metaId).sort())
      .toEqual(['tt1', 'tt2', 'tt3'])
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items.map((item: { type: string }) => item.type).sort())
      .toEqual(['movie', 'movie', 'series'])
  })

  it('skips playlist entries without a known media type', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [
        { imdb_id: 'tt1', mediatype: 'movie' },
        { imdb_id: 'tt2' },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    stubGlobal('fetch', fetchMock)
    const { agent, deps } = await setup()
    deps.config.mdblistApiKey = 'MDB-KEY'
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Imported' })).body.catalog

    const res = await agent.post(`/api/catalogs/${catalog.id}/import`)
      .send({ url: 'https://mdblist.com/lists/someone/best-of' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ imported: 1, skipped: 1 })
  })

  it('validates import URLs and requires an MDBList key', async () => {
    const { agent, deps } = await setup()
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Imported' })).body.catalog

    expect((await agent.post(`/api/catalogs/${catalog.id}/import`).send({ url: 'not-a-url' })).status).toBe(400)

    deps.config.mdblistApiKey = 'MDB-KEY'
    const failing = vi.fn().mockResolvedValue(new Response('nope', { status: 500 }))
    stubGlobal('fetch', failing)
    const res = await agent.post(`/api/catalogs/${catalog.id}/import`)
      .send({ url: 'https://mdblist.com/lists/someone/best-of' })
    expect(res.status).toBe(502)
  })

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false)

    const res = await request(app).get('/api/catalogs')

    expect(res.status).toBe(403)
  })
})
