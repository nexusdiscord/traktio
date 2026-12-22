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

  it('updates enabled state and reorders catalogs', async () => {
    const { agent } = await setup()
    const a = (await agent.post('/api/catalogs').send({ name: 'A', type: 'movie' })).body.catalog
    const b = (await agent.post('/api/catalogs').send({ name: 'B', type: 'movie' })).body.catalog

    const disabled = await agent.patch(`/api/catalogs/${a.id}`).send({ enabled: false })

    expect(disabled.body.catalog.enabled).toBe(false)

    const reordered = await agent.post('/api/catalogs/reorder').send({ ids: [b.id, a.id] })

    expect(reordered.status).toBe(200)
    expect((await agent.get('/api/catalogs')).body.catalogs.map((catalog: { name: string }) => catalog.name))
      .toEqual(['B', 'A'])
  })

  it('applies bulk actions', async () => {
    const { agent } = await setup()
    const a = (await agent.post('/api/catalogs').send({ name: 'A', type: 'movie' })).body.catalog
    const b = (await agent.post('/api/catalogs').send({ name: 'B', type: 'series' })).body.catalog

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
    const { agent, db, deps } = await setup()
    deps.config.mdblistApiKey = 'MDB-KEY'
    cacheTitle(db, 'tt1', 'movie', 'One')
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Imported', type: 'movie' })).body.catalog

    const res = await agent.post(`/api/catalogs/${catalog.id}/import`)
      .send({ url: 'https://mdblist.com/lists/someone/best-of' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ imported: 2, skipped: 1 })
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/lists/someone/best-of/items')
    expect(url.searchParams.get('unified')).toBe('true')
    expect(url.searchParams.get('apikey')).toBe('MDB-KEY')
    expect((await agent.get(`/api/catalogs/${catalog.id}/items`)).body.items.map((item: { metaId: string }) => item.metaId).sort())
      .toEqual(['tt1', 'tt3'])
  })

  it('validates import URLs and requires an MDBList key', async () => {
    const { agent, deps } = await setup()
    const catalog = (await agent.post('/api/catalogs').send({ name: 'Imported', type: 'movie' })).body.catalog

    expect((await agent.post(`/api/catalogs/${catalog.id}/import`).send({ url: 'not-a-url' })).status).toBe(400)

    deps.config.mdblistApiKey = 'MDB-KEY'
    const failing = vi.fn().mockResolvedValue(new Response('nope', { status: 500 }))
    stubGlobal('fetch', failing)
    const res = await agent.post(`/api/catalogs/${catalog.id}/import`)
      .send({ url: 'https://mdblist.com/lists/someone/best-of' })
    expect(res.status).toBe(502)
  })

  it('reports watchlist and catalog membership for a title when metaId is provided', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt1', 'movie', 'Cached Movie')
    const included = (await agent.post('/api/catalogs').send({ name: 'Included', type: 'movie' })).body.catalog
    const excluded = (await agent.post('/api/catalogs').send({ name: 'Excluded', type: 'movie' })).body.catalog
    await agent.post(`/api/catalogs/${included.id}/items`).send({ metaId: 'tt1' })
    await agent.put('/api/watchlist/movie/tt1')

    const res = await agent.get('/api/catalogs?type=movie&metaId=tt1')

    expect(res.status).toBe(200)
    expect(res.body.watchlisted).toBe(true)
    expect(res.body.catalogs.map((catalog: { name: string; contains: boolean }) => ({
      name: catalog.name,
      contains: catalog.contains,
    }))).toEqual([
      { name: 'Included', contains: true },
      { name: 'Excluded', contains: false },
    ])

    const withoutMeta = await agent.get('/api/catalogs?type=movie')
    expect(withoutMeta.body.catalogs[0].contains).toBeUndefined()
    expect(withoutMeta.body.watchlisted).toBeUndefined()
  })

  it('reports the watchlist as enabled by default', async () => {
    const { agent } = await setup()

    expect((await agent.get('/api/catalogs')).body.watchlistEnabled).toBe(true)
  })

  it('hides and restores the watchlist without touching its items', async () => {
    const { agent, db } = await setup()
    cacheTitle(db, 'tt1', 'movie', 'Kept Movie')
    db.query(`INSERT INTO watchlist_items (token_id, meta_id, type, added_at) VALUES (1, 'tt1', 'movie', '2026-12-01T00:00:00.000Z')`).run()

    const hidden = await agent.patch('/api/watchlist').send({ enabled: false })

    expect(hidden.status).toBe(200)
    expect(hidden.body).toEqual({ enabled: false })
    expect((await agent.get('/api/catalogs')).body.watchlistEnabled).toBe(false)
    expect((await agent.get('/api/watchlist')).body.items.map((item: { metaId: string }) => item.metaId)).toEqual(['tt1'])

    const restored = await agent.patch('/api/watchlist').send({ enabled: true })
    expect(restored.body).toEqual({ enabled: true })
    expect((await agent.get('/api/catalogs')).body.watchlistEnabled).toBe(true)
  })

  it('rejects an invalid watchlist visibility payload', async () => {
    const { agent } = await setup()

    expect((await agent.patch('/api/watchlist').send({ enabled: 'nope' })).status).toBe(400)
  })

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false)

    const res = await request(app).get('/api/catalogs')

    expect(res.status).toBe(403)
  })
})
