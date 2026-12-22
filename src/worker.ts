import { createCoreApp } from './coreApp'
import { loadConfig } from './config'
import { createMonotonicClock } from './domain/clock'
import { migrate } from './db/migrate'
import { createTursoDatabase } from './db/turso'
import { getEffectiveMdblistApiKey, getEffectiveTmdbApiKey, isTraktAutoSyncEnabled } from './db/settings'
import type { Deps } from './deps'
import { createLogger } from './logger'
import { createMetadataFetcher, createMetadataService } from './metadata/service'
import { runEventRetention } from './retention'
import { createTraktClient } from './trakt/client'
import { TraktSyncService } from './trakt/sync'

export interface WorkerEnv {
  BASE_URL: string
  APP_PASSWORD?: string
  APP_PASSWORD_HASH?: string
  SESSION_SECRET?: string
  TURSO_DATABASE_URL: string
  TURSO_AUTH_TOKEN?: string
  TRAKTIO_PUBLIC?: string
  TZ?: string
  TMDB_API_KEY?: string
  MDBLIST_API_KEY?: string
  TRAKT_CLIENT_ID?: string
  ASSETS?: { fetch(request: Request): Promise<Response> }
}

interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void
}

const WORKER_RESOURCE = /^\/(?:[^/]+\/)?(catalog|player|library|meta|stream|subtitles)\//i

export function isWorkerPath(pathname: string): boolean {
  return pathname === '/healthz' ||
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.toLowerCase().endsWith('/manifest.json') ||
    WORKER_RESOURCE.test(pathname)
}

let cachedDeps: { key: string; deps: Promise<Deps> } | undefined

function envKey(env: WorkerEnv): string {
  return JSON.stringify([
    env.BASE_URL,
    env.APP_PASSWORD,
    env.APP_PASSWORD_HASH,
    env.SESSION_SECRET,
    env.TURSO_DATABASE_URL,
    env.TURSO_AUTH_TOKEN,
    env.TRAKTIO_PUBLIC,
    env.TZ,
    env.TMDB_API_KEY,
    env.MDBLIST_API_KEY,
    env.TRAKT_CLIENT_ID,
  ])
}

export async function createWorkerDeps(env: WorkerEnv): Promise<Deps> {
  const config = await loadConfig({
    BASE_URL: env.BASE_URL,
    APP_PASSWORD: env.APP_PASSWORD,
    ...(env.APP_PASSWORD_HASH !== undefined ? { APP_PASSWORD_HASH: env.APP_PASSWORD_HASH } : {}),
    ...(env.SESSION_SECRET !== undefined ? { SESSION_SECRET: env.SESSION_SECRET } : {}),
    ...(env.TRAKTIO_PUBLIC !== undefined ? { TRAKTIO_PUBLIC: env.TRAKTIO_PUBLIC } : {}),
    ...(env.TZ !== undefined ? { TZ: env.TZ } : {}),
    ...(env.TMDB_API_KEY !== undefined ? { TMDB_API_KEY: env.TMDB_API_KEY } : {}),
    ...(env.MDBLIST_API_KEY !== undefined ? { MDBLIST_API_KEY: env.MDBLIST_API_KEY } : {}),
    ...(env.TRAKT_CLIENT_ID !== undefined ? { TRAKT_CLIENT_ID: env.TRAKT_CLIENT_ID } : {}),
  })
  const logger = createLogger()
  const db = createTursoDatabase(env.TURSO_DATABASE_URL, env.TURSO_AUTH_TOKEN)
  await migrate(db)
  const metadata = createMetadataService(
    db,
    createMetadataFetcher(
      () => getEffectiveTmdbApiKey(db, config.tmdbApiKey),
      logger,
      { mdblistApiKey: () => getEffectiveMdblistApiKey(db, config.mdblistApiKey) },
    ),
    logger,
    {
      shouldRefreshCached: async (cached) => {
        if (!/^tt\d+$/.test(cached.metaId)) return false
        const tmdbConfigured = await getEffectiveTmdbApiKey(db, config.tmdbApiKey) !== null
        const mdblistConfigured = await getEffectiveMdblistApiKey(db, config.mdblistApiKey) !== null
        return (tmdbConfigured && !cached.tmdbCheckedAt) ||
          (mdblistConfigured && !cached.mdblistCheckedAt)
      },
    },
  )
  const clock = createMonotonicClock()
  const traktClient = config.traktClientId
    ? createTraktClient({
      clientId: config.traktClientId,
      redirectUri: `${config.baseUrl}/api/trakt/callback`,
    })
    : undefined
  const traktSync = traktClient
    ? new TraktSyncService({ db, client: traktClient, clock, logger })
    : undefined
  return {
    db,
    config,
    metadata,
    clock,
    logger,
    ...(traktClient ? { traktClient } : {}),
    ...(traktSync ? { traktSync } : {}),
  }
}

async function getBaseDeps(env: WorkerEnv): Promise<Deps> {
  const key = envKey(env)
  if (!cachedDeps || cachedDeps.key !== key) {
    cachedDeps = { key, deps: createWorkerDeps(env) }
  }
  try {
    return await cachedDeps.deps
  } catch (error) {
    if (cachedDeps?.key === key) cachedDeps = undefined
    throw error
  }
}

export async function runScheduledTasks(deps: Deps): Promise<void> {
  await runEventRetention(deps.db, deps.logger)
  if (!deps.traktSync) return
  try {
    if (await isTraktAutoSyncEnabled(deps.db)) {
      await deps.traktSync.syncNow()
    }
  } catch (error) {
    deps.logger.warn('Trakt sync failed', {
      errorType: error instanceof Error ? error.name : 'internal',
    })
  }
}

type DepsProvider = (env: WorkerEnv) => Promise<Deps>

export function createWorker(getDeps: DepsProvider = getBaseDeps) {
  return {
    async fetch(request: Request, env: WorkerEnv, ctx: WorkerContext): Promise<Response> {
      const url = new URL(request.url)
      if (!isWorkerPath(url.pathname) && env.ASSETS) {
        return env.ASSETS.fetch(request)
      }
      try {
        const base = await getDeps(env)
        const deps: Deps = {
          ...base,
          waitUntil: (promise) => ctx.waitUntil(promise),
        }
        const app = createCoreApp(deps)
        return await app.fetch(request, {
          clientAddress: request.headers.get('cf-connecting-ip'),
        })
      } catch (error) {
        console.error(JSON.stringify({
          level: 'error',
          message: 'worker request failed',
          error: error instanceof Error ? error.message : String(error),
        }))
        return new Response(JSON.stringify({ error: 'internal server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }
    },

    async scheduled(_event: unknown, env: WorkerEnv, ctx: WorkerContext): Promise<void> {
      ctx.waitUntil(
        getDeps(env)
          .then(runScheduledTasks)
          .catch((error) => {
            console.error(JSON.stringify({
              level: 'error',
              message: 'worker scheduled task failed',
              error: error instanceof Error ? error.message : String(error),
            }))
          }),
      )
    },
  }
}

export default createWorker()