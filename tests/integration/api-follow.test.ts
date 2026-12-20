import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { createTestContext } from '../helpers/context'
import request from '../helpers/http'

describe('series follow API', () => {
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

  it('follows a series into the calendar and unfollows it', async () => {
    const { agent } = await setup()

    const follow = await agent.put('/api/items/series/tt1/follow').send({ following: true })

    expect(follow.status).toBe(200)
    expect(follow.body).toEqual({ following: true })
    const calendar = await agent.get('/api/calendar')
    expect(calendar.body.series.map((series: { metaId: string }) => series.metaId)).toContain('tt1')

    const unfollow = await agent.put('/api/items/series/tt1/follow').send({ following: false })

    expect(unfollow.body).toEqual({ following: false })
    const after = await agent.get('/api/calendar')
    expect(after.body.series.map((series: { metaId: string }) => series.metaId)).not.toContain('tt1')
  })

  it('exposes the follow state on the item', async () => {
    const { agent } = await setup()

    expect((await agent.get('/api/items/series/tt1')).body.item.following).toBe(false)

    await agent.put('/api/items/series/tt1/follow').send({ following: true })

    expect((await agent.get('/api/items/series/tt1')).body.item.following).toBe(true)
  })

  it('rejects movies and invalid bodies', async () => {
    const { agent } = await setup()

    const movie = await agent.put('/api/items/movie/tt1/follow').send({ following: true })
    expect(movie.status).toBe(400)
    expect(movie.body).toEqual({ error: 'invalid media type' })

    for (const body of [{}, { following: 'yes' }]) {
      const res = await agent.put('/api/items/series/tt1/follow').send(body)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'invalid request' })
    }
  })

  it('requires the dashboard password when the dashboard is private', async () => {
    const { app } = await setup(false)

    const res = await request(app).put('/api/items/series/tt1/follow').send({ following: true })

    expect(res.status).toBe(403)
  })
})
