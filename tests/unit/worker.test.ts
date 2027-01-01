import { afterEach, describe, expect, it, vi } from 'bun:test'
import { createClient } from '@libsql/client'
import { createD1Database, type D1DatabaseLike } from '../../src/db/d1'
import { migrate } from '../../src/db/migrate'
import { MIGRATIONS } from '../../src/db/migrations'
import { setTraktAutoSyncEnabled } from '../../src/db/settings'
import { createTursoDatabase, type LibsqlClientLike } from '../../src/db/turso'
import type { Deps } from '../../src/deps'
import { buildConfigSegment } from '../../src/domain/install'
import type { TraktSyncService } from '../../src/trakt/sync'
import {
  createWorker,
  createWorkerDatabase,
  createWorkerDeps,
  isWorkerPath,
  resolveWorkerBaseUrl,
  runScheduledTasks,
  type WorkerEnv,
} from '../../src/worker'
import { createTestContext } from '../helpers/context'
import { createSimulatedD1 } from '../helpers/d1'

describe('Workers entrypoint', () => {
  let cleanup: (() => Promise<void>) | undefined

  afterEach(async () => {
    await cleanup?.()
    cleanup = undefined
  })

  it('routes API and add-on paths to Hono and pages to static assets', async () => {
    const ctx = await createTestContext()
    cleanup = async () => { await ctx.db.close() }
    const assetsFetch = vi.fn(async () => new Response('<main>asset</main>', {
      headers: { 'Content-Type': 'text/html' },
    }))
    const handler = createWorker(async () => ctx.deps)
    const env: WorkerEnv = {
      BASE_URL: 'https://traktio.example.workers.dev',
      APP_PASSWORD: 'test-password',
      DB: {} as D1DatabaseLike,
      ASSETS: { fetch: assetsFetch },
    }
    const ctxWorker = { waitUntil: vi.fn() }

    const session = await handler.fetch(new Request('https://traktio.example.workers.dev/api/session'), env, ctxWorker)
    expect(session.status).toBe(200)
    expect(await session.json()).toMatchObject({ passwordRequired: true })
    expect(assetsFetch).not.toHaveBeenCalled()

    const page = await handler.fetch(new Request('https://traktio.example.workers.dev/dashboard'), env, ctxWorker)
    expect(await page.text()).toBe('<main>asset</main>')
    expect(assetsFetch).toHaveBeenCalledTimes(1)

    const manifest = await handler.fetch(new Request('https://traktio.example.workers.dev/manifest.json'), env, ctxWorker)
    expect((await manifest.json()).id).toBe('org.traktio')
    expect(assetsFetch).toHaveBeenCalledTimes(1)

    expect(isWorkerPath('/api/session')).toBe(true)
    expect(isWorkerPath('/catalog/movie/tt1.json')).toBe(true)
    expect(isWorkerPath('/title/movie/tt1')).toBe(false)
  })

  it('runs retention and Trakt sync from the scheduled handler', async () => {
    const ctx = await createTestContext()
    cleanup = async () => { await ctx.db.close() }
    const syncNow = vi.fn(async () => ({ imported: 0, updated: 0, unchanged: 0, skipped: 0 }))
    const deps: Deps = {
      ...ctx.deps,
      traktSync: { syncNow } as unknown as TraktSyncService,
    }

    await runScheduledTasks(deps)
    expect(syncNow).toHaveBeenCalledTimes(1)

    await setTraktAutoSyncEnabled(ctx.db, false, '2026-12-22T00:00:00.000Z')
    syncNow.mockClear()
    await runScheduledTasks(deps)
    expect(syncNow).not.toHaveBeenCalled()

    const handler = createWorker(async () => deps)
    const waitUntil = vi.fn()
    await handler.scheduled({}, {
      BASE_URL: 'https://traktio.example.workers.dev',
      APP_PASSWORD: 'test-password',
      DB: {} as D1DatabaseLike,
    }, { waitUntil })
    expect(waitUntil).toHaveBeenCalledTimes(1)
  })

  it('passes request waitUntil into the app deps for background enrichment', async () => {
    const ctx = await createTestContext({
      metadata: {
        ensure: async () => null,
        getCached: async () => null,
      },
    })
    cleanup = async () => { await ctx.db.close() }
    const { token } = await ctx.newToken()
    const handler = createWorker(async () => ctx.deps)
    const waitUntil = vi.fn()

    const response = await handler.fetch(new Request(
      `https://traktio.example.workers.dev/${buildConfigSegment(token)}/player/movie/tt1/action=stop&currentTime=1000&duration=2000.json`,
    ), {
      BASE_URL: 'https://traktio.example.workers.dev',
      APP_PASSWORD: 'test-password',
      DB: {} as D1DatabaseLike,
    }, { waitUntil })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true })
    expect(waitUntil).toHaveBeenCalledTimes(1)
  })

  it('logs scheduled failures instead of rejecting waitUntil', async () => {
    const handler = createWorker(async () => {
      throw new Error('database unavailable')
    })
    const waitUntil = vi.fn()
    const logged: unknown[][] = []
    const originalError = console.error
    console.error = (...args: unknown[]) => { logged.push(args) }
    try {
      await handler.scheduled({}, {
        BASE_URL: 'https://traktio.example.workers.dev',
        APP_PASSWORD: 'test-password',
        DB: {} as D1DatabaseLike,
      }, { waitUntil })
      expect(waitUntil).toHaveBeenCalledTimes(1)
      await waitUntil.mock.calls[0]?.[0]
    } finally {
      console.error = originalError
    }
    expect(logged).toHaveLength(1)
  })

  it('derives the public base URL from the request unless a public BASE_URL is configured', () => {
    expect(resolveWorkerBaseUrl(undefined, new URL('https://traktio.example.workers.dev/api/session')))
      .toBe('https://traktio.example.workers.dev')
    expect(resolveWorkerBaseUrl('http://localhost:7000', new URL('https://traktio.example.workers.dev/api/session')))
      .toBe('https://traktio.example.workers.dev')
    expect(resolveWorkerBaseUrl('https://track.example.com/', new URL('https://traktio.example.workers.dev/api/session')))
      .toBe('https://track.example.com')
    expect(resolveWorkerBaseUrl(' ', new URL('http://localhost:8787/api/session')))
      .toBe('http://localhost:8787')
  })

  it('creates worker dependencies from the D1 binding and applies migrations on first use', async () => {
    const sim = createSimulatedD1()
    cleanup = async () => { sim.close() }
    const handler = createWorker()
    const env: WorkerEnv = {
      APP_PASSWORD: 'test-password',
      DB: sim,
      TRAKTIO_PUBLIC: 'true',
      TRAKT_CLIENT_ID: 'client-id',
    }
    const waitUntil = vi.fn()

    const session = await handler.fetch(
      new Request('https://traktio-d1.example.workers.dev/api/session'),
      env,
      { waitUntil },
    )
    expect(session.status).toBe(200)
    expect(await session.json()).toMatchObject({ public: true, passwordRequired: false })

    const status = await handler.fetch(
      new Request('https://traktio-d1.example.workers.dev/api/trakt/status'),
      env,
      { waitUntil },
    )
    expect(status.status).toBe(200)
    expect(await status.json()).toMatchObject({
      callbackUrl: 'https://traktio-d1.example.workers.dev/api/trakt/callback',
    })

    const db = createD1Database(sim)
    expect(await db.query('SELECT MAX(version) AS version FROM schema_migrations').get()).toEqual({
      version: MIGRATIONS.at(-1)!.version,
    })
  })

  it('hashes a plain APP_PASSWORD once with the Workers-friendly iteration count', async () => {
    const sim = createSimulatedD1()
    cleanup = async () => { sim.close() }

    const deps = await createWorkerDeps({ APP_PASSWORD: 'test-password', DB: sim })

    expect(deps.config.appPasswordHash?.startsWith('pbkdf2-sha256$10000$')).toBe(true)
  })

  it('uses D1 when the DB binding exists and falls back to Turso when it is absent', async () => {
    const sim = createSimulatedD1()
    const client = createClient({ url: 'file::memory:' })
    cleanup = async () => {
      client.close()
      sim.close()
    }
    const createTurso = () => createTursoDatabase(
      'libsql://example.turso.io',
      'token',
      client as unknown as LibsqlClientLike,
    )

    // The D1 binding wins even when Turso settings are also present.
    const d1 = createWorkerDatabase({
      DB: sim,
      TURSO_DATABASE_URL: 'libsql://example.turso.io',
      TURSO_AUTH_TOKEN: 'token',
    }, () => {
      throw new Error('Turso should not be created when the DB binding exists')
    })
    expect(d1.kind).toBe('d1')

    const deps = await createWorkerDeps({
      APP_PASSWORD: 'test-password',
      TURSO_DATABASE_URL: 'libsql://example.turso.io',
      TURSO_AUTH_TOKEN: 'token',
    }, createTurso)
    expect(deps.db.kind).toBe('libsql')
    await migrate(deps.db)
    expect(await deps.db.query('SELECT MAX(version) AS version FROM schema_migrations').get()).toEqual({
      version: MIGRATIONS.at(-1)!.version,
    })

    expect(() => createWorkerDatabase({})).toThrow(/TURSO_DATABASE_URL/)
  })
})
