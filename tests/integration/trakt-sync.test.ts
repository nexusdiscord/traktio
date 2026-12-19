import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { saveTraktAccount } from '../../src/db/trakt'
import { setTraktAutoSyncEnabled } from '../../src/db/settings'
import type { TraktApiClient } from '../../src/trakt/types'
import { createTestContext } from '../helpers/context'

describe('Trakt OAuth and sync routes', () => {
  let close: (() => void) | undefined
  afterEach(() => close?.())

  async function setup(overrides: Partial<TraktApiClient> = {}) {
    const ctx = await createTestContext()
    close = () => ctx.db.close()
    ctx.deps.config.publicDashboard = true
    const calls: string[] = []
    const client: TraktApiClient = {
      authorizeUrl: (state, challenge) => `https://auth.trakt.tv/oauth/authorize?state=${state}&code_challenge=${challenge}`,
      exchangeCode: async (code, verifier) => {
        calls.push(`exchange:${code}:${verifier}`)
        return { access_token: 'access', refresh_token: 'refresh', expires_in: 604800, created_at: 1_795_000_000 }
      },
      refreshToken: async () => ({ access_token: 'access', refresh_token: 'refresh', expires_in: 604800, created_at: 1_795_000_000 }),
      revokeToken: async (token) => { calls.push(`revoke:${token}`) },
      getUsername: async () => 'viewer',
      getHistory: async () => ({ movies: [], episodes: [] }),
      getPlayback: async () => ({ movies: [], episodes: [] }),
      ...overrides,
    }
    ctx.deps.traktClient = client
    ctx.deps.traktSync = { syncNow: async () => {
      calls.push('sync')
      return { imported: 1, updated: 2, unchanged: 3, skipped: 4 }
    } } as any
    const app = createApp(ctx.deps)
    return { ...ctx, agent: request.agent(app), calls }
  }

  it('validates OAuth state, exchanges the code and exposes safe connection status', async () => {
    const { agent, calls } = await setup()
    const start = await agent.get('/api/trakt/connect')
    const authorizeUrl = new URL(start.headers.location)
    const state = authorizeUrl.searchParams.get('state')!

    expect(start.status).toBe(302)
    expect(start.headers['set-cookie'][0]).toContain('HttpOnly')
    const callback = await agent.get(`/api/trakt/callback?state=${state}&code=approved`)
    expect(callback.status).toBe(302)
    expect(callback.headers.location).toBe('/configure?trakt=connected')
    expect(calls.some((call) => /^exchange:approved:[A-Za-z0-9_-]{43}$/.test(call))).toBe(true)
    expect(calls).toContain('sync')

    const status = await agent.get('/api/trakt/status')
    expect(status.body).toMatchObject({ connected: true, username: 'viewer', available: true })
    expect(JSON.stringify(status.body)).not.toContain('access')
  })

  it('rejects callbacks without the matching state cookie', async () => {
    let exchanged = false
    const { agent } = await setup({ exchangeCode: async () => {
      exchanged = true
      return { access_token: 'access', refresh_token: 'refresh', expires_in: 10, created_at: 1 }
    } })

    const callback = await agent.get('/api/trakt/callback?state=bad&code=approved')

    expect(callback.headers.location).toBe('/configure?trakt=state-error')
    expect(exchanged).toBe(false)
  })

  it('runs a manual sync and revokes then clears the local connection', async () => {
    const { db, agent, calls } = await setup()
    saveTraktAccount(db, {
      username: 'viewer', accessToken: 'access', refreshToken: 'refresh', expiresAt: '2027-01-01T00:00:00.000Z',
    })

    const synced = await agent.post('/api/trakt/sync')
    expect(synced.body.result).toEqual({ imported: 1, updated: 2, unchanged: 3, skipped: 4 })

    const disconnected = await agent.post('/api/trakt/disconnect')
    expect(disconnected.body).toEqual({ connected: false })
    expect(calls).toContain('revoke:access')
    expect((await agent.get('/api/trakt/status')).body.connected).toBe(false)
  })

  it('exposes and updates the auto sync setting behind the gate', async () => {
    const { agent, deps } = await setup()

    expect((await agent.get('/api/trakt/status')).body.autoSyncEnabled).toBe(true)

    const disabled = await agent.put('/api/trakt/auto-sync').send({ enabled: false })
    expect(disabled.status).toBe(200)
    expect(disabled.body).toEqual({ autoSyncEnabled: false })
    expect((await agent.get('/api/trakt/status')).body.autoSyncEnabled).toBe(false)

    expect((await agent.put('/api/trakt/auto-sync').send({})).status).toBe(400)
    expect((await agent.put('/api/trakt/auto-sync').send({ enabled: 'no' })).status).toBe(400)
    expect((await agent.put('/api/trakt/auto-sync').send({ enabled: true, extra: 1 })).status).toBe(400)
    expect((await agent.get('/api/trakt/status')).body.autoSyncEnabled).toBe(false)

    deps.config.publicDashboard = false
    const privateApp = createApp(deps)
    const privateAgent = request.agent(privateApp)
    expect((await privateAgent.put('/api/trakt/auto-sync').send({ enabled: true })).status).toBe(403)
  })

  it('skips the callback background sync when auto sync is disabled but still syncs manually', async () => {
    const { db, agent, calls } = await setup()
    setTraktAutoSyncEnabled(db, false)

    const start = await agent.get('/api/trakt/connect')
    const state = new URL(start.headers.location).searchParams.get('state')!
    const callback = await agent.get(`/api/trakt/callback?state=${state}&code=approved`)
    expect(callback.status).toBe(302)
    expect(calls).not.toContain('sync')

    const synced = await agent.post('/api/trakt/sync')
    expect(synced.status).toBe(200)
    expect(synced.body.result).toEqual({ imported: 1, updated: 2, unchanged: 3, skipped: 4 })
    expect(calls).toContain('sync')
  })
})
