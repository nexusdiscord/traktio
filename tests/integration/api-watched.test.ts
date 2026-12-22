import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { getMetaMark } from '../../src/db/library'
import { upsertItem } from '../../src/db/items'
import { getProgress } from '../../src/db/progress'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

describe('watched API', () => {
  let closeDb: (() => void) | undefined

  afterEach(async () => {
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

  it('marks a movie watched and unwatched', async () => {
    const { agent, db } = await setup()

    const mark = await agent.put('/api/items/movie/tt1/watched').send({ watched: true })

    expect(mark.status).toBe(200)
    expect(mark.body).toEqual({ watched: true })
    expect((await getProgress(db, 1, 'tt1'))?.state).toBe('watched')
    expect((await agent.get('/api/items/movie/tt1')).body.item.completed).toBe(true)

    const unmark = await agent.put('/api/items/movie/tt1/watched').send({ watched: false })

    expect(unmark.status).toBe(200)
    expect((await getProgress(db, 1, 'tt1'))?.state).toBe('in_progress')
  })

  it('marks individual episodes by video id', async () => {
    const { agent, db } = await setup()

    const res = await agent.put('/api/items/series/tt2/watched')
      .send({ watched: true, videoIds: ['tt2:1:1', 'tt2:1:2'] })

    expect(res.status).toBe(200)
    expect((await getProgress(db, 1, 'tt2:1:1'))?.state).toBe('watched')
    expect((await getProgress(db, 1, 'tt2:1:2'))?.state).toBe('watched')
    expect(await getProgress(db, 1, 'tt2:1:3')).toBeNull()

    const unmark = await agent.put('/api/items/series/tt2/watched')
      .send({ watched: false, videoIds: ['tt2:1:1'] })

    expect(unmark.status).toBe(200)
    expect((await getProgress(db, 1, 'tt2:1:1'))?.state).toBe('in_progress')
  })

  it('fills the episode progress bar when an episode is marked watched', async () => {
    const { agent, db } = await setup()
    await upsertItem(db, {
      metaId: 'tt2',
      type: 'series',
      name: 'Show',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt2:1:1', title: 'First', season: 1, episode: 1, airDate: '2026-01-05' },
        { id: 'tt2:1:2', title: 'Second', season: 1, episode: 2, airDate: '2026-01-06' },
      ],
      fetchedAt: '2026-12-01T00:00:00.000Z',
    })

    await agent.put('/api/items/series/tt2/watched').send({ watched: true, videoIds: ['tt2:1:1'] })
    const item = await agent.get('/api/items/series/tt2')
    const first = item.body.episodes.find((entry: { videoId: string }) => entry.videoId === 'tt2:1:1')
    const second = item.body.episodes.find((entry: { videoId: string }) => entry.videoId === 'tt2:1:2')

    expect(first.state).toBe('watched')
    expect(first.progress).toBe(1)
    expect(first.airDate).toBe('2026-01-05')
    expect(second.state).toBe('in_progress')
    expect(second.progress).toBe(0)
    expect(item.body.item.completed).toBe(false)

    await agent.put('/api/items/series/tt2/watched').send({ watched: true, videoIds: ['tt2:1:2'] })
    const done = await agent.get('/api/items/series/tt2')

    expect(done.body.item.completed).toBe(true)
  })

  it('ignores episodes that have not aired yet for completion', async () => {
    const { agent, db } = await setup()
    await upsertItem(db, {
      metaId: 'tt4',
      type: 'series',
      name: 'Future',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt4:1:1', title: 'Aired', season: 1, episode: 1, airDate: '2026-01-01' },
        { id: 'tt4:2:1', title: 'Upcoming', season: 2, episode: 1, airDate: '2027-01-01' },
      ],
      fetchedAt: '2026-12-01T00:00:00.000Z',
    })

    await agent.put('/api/items/series/tt4/watched').send({ watched: true, videoIds: ['tt4:1:1'] })
    const item = await agent.get('/api/items/series/tt4')

    expect(item.body.item.completed).toBe(true)
  })

  it('marks a whole series with meta marks', async () => {
    const { agent, db } = await setup()

    const mark = await agent.put('/api/items/series/tt3/watched').send({ watched: true })

    expect(mark.status).toBe(200)
    expect(await getMetaMark(db, 1, 'tt3')).toBe('watched')

    const unmark = await agent.put('/api/items/series/tt3/watched').send({ watched: false })

    expect(unmark.status).toBe(200)
    expect(await getMetaMark(db, 1, 'tt3')).toBe('unwatched')
  })

  it('rejects video ids from another title', async () => {
    const { agent } = await setup()

    const res = await agent.put('/api/items/series/tt2/watched')
      .send({ watched: true, videoIds: ['tt9:1:1'] })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid video id' })
  })

  it('rejects invalid types and bodies', async () => {
    const { agent } = await setup()

    expect((await agent.put('/api/items/person/tt1/watched').send({ watched: true })).status).toBe(400)
    for (const body of [{}, { watched: 'yes' }, { watched: true, videoIds: 'tt1' }]) {
      const res = await agent.put('/api/items/movie/tt1/watched').send(body)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid request' })
    }
  })

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false)

    const res = await request(app).put('/api/items/movie/tt1/watched').send({ watched: true })

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'password required', gate: 'password' })
  })
})
