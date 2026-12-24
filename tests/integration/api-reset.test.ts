import request from '../helpers/http'
import { afterEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import type { Database } from '../../src/db/database'
import { saveTraktAccount } from '../../src/db/trakt'
import { saveTmdbApiKey } from '../../src/db/settings'
import { createToken } from '../../src/db/tokens'
import { generateToken, hashToken } from '../../src/domain/token'
import { TraktSyncService } from '../../src/trakt/sync'
import type { TraktApiClient } from '../../src/trakt/types'
import { createTestContext } from '../helpers/context'

const phrase = 'RESET ALL DATA'
const timestamp = '2026-12-24T00:00:00.000Z'

function tokenFromInstallUrl(installUrl: string): string {
  const encodedConfig = new URL(installUrl).pathname.split('/')[1]
  return JSON.parse(decodeURIComponent(encodedConfig)).token
}

function mockTraktClient(overrides: Partial<TraktApiClient> = {}): TraktApiClient {
  return {
    authorizeUrl: () => 'https://auth.trakt.tv/oauth/authorize',
    exchangeCode: async () => ({ access_token: 'access', refresh_token: 'refresh', expires_in: 604800, created_at: 1 }),
    refreshToken: async () => ({ access_token: 'access', refresh_token: 'refresh', expires_in: 604800, created_at: 1 }),
    revokeToken: async () => undefined,
    getUsername: async () => 'viewer',
    getHistory: async () => ({ movies: [], episodes: [] }),
    getPlayback: async () => ({ movies: [], episodes: [] }),
    ...overrides,
  }
}

async function countRows(db: Database, table: string): Promise<number> {
  const row = await db.query<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`).get()
  return row?.count ?? 0
}

describe('Settings reset all data API', () => {
  let closeDb: (() => void) | undefined
  afterEach(async () => closeDb?.())

  async function setup(publicDashboard = false) {
    const ctx = await createTestContext()
    ctx.deps.config.publicDashboard = publicDashboard
    closeDb = () => ctx.db.close()
    const app = createApp(ctx.deps)
    return { ...ctx, app, agent: request.agent(app) }
  }

  async function unlock(agent: ReturnType<typeof request.agent>) {
    const res = await agent.post('/api/session/unlock').send({ password: 'test-password' })
    expect(res.status).toBe(200)
  }

  it('requires owner access on private dashboards', async () => {
    const { app } = await setup(false)
    const res = await request(app).post('/api/settings/reset').send({ confirmation: phrase })
    expect(res.status).toBe(403)
  })

  it('requires owner access on public dashboards', async () => {
    const { app, db } = await setup(true)
    const res = await request(app).post('/api/settings/reset').send({ confirmation: phrase })
    expect(res.status).toBe(403)
    expect(await countRows(db, 'app_settings')).toBe(0)
  })

  it('rejects near-miss phrases and keeps data untouched', async () => {
    const { agent, db } = await setup()
    await unlock(agent)
    await saveTmdbApiKey(db, 'stored-key', timestamp)

    for (const body of [
      { confirmation: '' },
      { confirmation: 'reset all data' },
      { confirmation: 'RESET ALL DATA ' },
      { confirmation: 'RESET' },
      { confirmation: phrase, extra: true },
      {},
    ]) {
      const res = await agent.post('/api/settings/reset').send(body)
      expect(res.status).toBe(400)
    }

    expect(await db.query("SELECT tmdb_api_key FROM app_settings WHERE singleton_id = 1").get()).toEqual({
      tmdb_api_key: 'stored-key',
    })
  })

  it('wipes data, invalidates old tokens, issues a fresh link, and keeps environment keys', async () => {
    const { agent, db, deps } = await setup()
    deps.config.tmdbApiKey = 'SMOKE-ENV-KEY'
    await unlock(agent)
    await saveTmdbApiKey(db, 'stored-key', timestamp)
    const oldToken = generateToken()
    await createToken(db, hashToken(oldToken), timestamp, null, oldToken)
    await saveTraktAccount(db, {
      username: 'viewer',
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: '2027-01-01T00:00:00.000Z',
    })
    await db.query("INSERT INTO items (meta_id, type, name, fetched_at) VALUES ('tt1', 'movie', 'Film', ?)").run(timestamp)
    await db.query("INSERT INTO progress (token_id, video_id, meta_id, type, state, updated_at) VALUES (1, 'tt1', 'tt1', 'movie', 'watched', ?)").run(timestamp)
    await db.query("INSERT INTO custom_catalogs (id, token_id, name, type, created_at, updated_at) VALUES (1, 1, 'Favorites', 'movie', ?, ?)").run(timestamp, timestamp)

    const res = await agent.post('/api/settings/reset').send({ confirmation: phrase })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reset: true })
    expect(await countRows(db, 'tokens')).toBe(0)
    expect(await countRows(db, 'items')).toBe(0)
    expect(await countRows(db, 'progress')).toBe(0)
    expect(await countRows(db, 'custom_catalogs')).toBe(0)
    expect(await countRows(db, 'trakt_account')).toBe(0)
    expect(await countRows(db, 'schema_migrations')).toBeGreaterThan(0)
    expect((await agent.get('/api/session')).body.addonConfigured).toBe(false)
    expect((await agent.get('/api/settings/tmdb')).body).toEqual({ configured: true, source: 'environment' })

    const install = await agent.get('/api/install')
    expect(install.status).toBe(200)
    expect(tokenFromInstallUrl(install.body.installUrl)).not.toBe(oldToken)
    expect((await agent.get('/api/session')).body.addonConfigured).toBe(true)
  })

  it('revokes the Trakt token and still resets when revocation fails', async () => {
    const calls: string[] = []
    const { agent, db, deps } = await setup()
    deps.traktClient = mockTraktClient({
      revokeToken: async (token) => { calls.push(`revoke:${token}`) },
    })
    await unlock(agent)
    await saveTraktAccount(db, {
      username: 'viewer',
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: '2027-01-01T00:00:00.000Z',
    })

    expect((await agent.post('/api/settings/reset').send({ confirmation: phrase })).status).toBe(200)
    expect(calls).toEqual(['revoke:access'])
    expect(await countRows(db, 'trakt_account')).toBe(0)

    await saveTraktAccount(db, {
      username: 'viewer',
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: '2027-01-01T00:00:00.000Z',
    })
    deps.traktClient = mockTraktClient({
      revokeToken: async () => { throw new Error('offline') },
    })
    expect((await agent.post('/api/settings/reset').send({ confirmation: phrase })).status).toBe(200)
    expect(await countRows(db, 'trakt_account')).toBe(0)
  })

  it('cancels an in-flight Trakt sync so it cannot restore data after reset', async () => {
    const { agent, db, deps } = await setup()
    await unlock(agent)
    let releaseHistory!: () => void
    const historyGate = new Promise<void>((resolve) => { releaseHistory = resolve })
    let historyStarted!: () => void
    const started = new Promise<void>((resolve) => { historyStarted = resolve })
    const client = mockTraktClient({
      getHistory: async () => {
        historyStarted()
        await historyGate
        return {
          movies: [{
            movie: { title: 'Film', ids: { imdb: 'tt1234567' } },
            watched_at: '2026-11-18T00:00:00.000Z',
          }],
          episodes: [],
        }
      },
    })
    deps.traktClient = client
    deps.traktSync = new TraktSyncService({ db, client, clock: deps.clock, logger: deps.logger })
    await saveTraktAccount(db, {
      username: 'viewer',
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: '2027-01-01T00:00:00.000Z',
    })

    const syncing = deps.traktSync.syncNow()
    await started
    const reset = await agent.post('/api/settings/reset').send({ confirmation: phrase })
    releaseHistory()
    const counts = await syncing

    expect(reset.status).toBe(200)
    expect(counts).toEqual({ imported: 0, updated: 0, unchanged: 0, skipped: 0 })
    expect(await countRows(db, 'progress')).toBe(0)
    expect(await countRows(db, 'items')).toBe(0)
  })
})
