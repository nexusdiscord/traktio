import { afterEach, describe, expect, it, vi } from 'bun:test'
import { setTraktAutoSyncEnabled } from '../../src/db/settings'
import type { Deps } from '../../src/deps'
import { buildConfigSegment } from '../../src/domain/install'
import type { TraktSyncService } from '../../src/trakt/sync'
import { createWorker, isWorkerPath, runScheduledTasks, type WorkerEnv } from '../../src/worker'
import { createTestContext } from '../helpers/context'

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
      TURSO_DATABASE_URL: 'libsql://example.turso.io',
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
      TURSO_DATABASE_URL: 'libsql://example.turso.io',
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
      TURSO_DATABASE_URL: 'libsql://example.turso.io',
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
        TURSO_DATABASE_URL: 'libsql://example.turso.io',
      }, { waitUntil })
      expect(waitUntil).toHaveBeenCalledTimes(1)
      await waitUntil.mock.calls[0]?.[0]
    } finally {
      console.error = originalError
    }
    expect(logged).toHaveLength(1)
  })
})