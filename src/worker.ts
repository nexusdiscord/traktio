import { createCoreApp } from './coreApp'
import { loadConfig } from './config'
import type { Database } from './db/database'
import { createD1Database, type D1DatabaseLike } from './db/d1'
import { createTursoDatabase } from './db/turso'
import { createMonotonicClock } from './domain/clock'
import { migrate } from './db/migrate'
import { getEffectiveMdblistApiKey, getEffectiveTmdbApiKey, isTraktAutoSyncEnabled } from './db/settings'
import type { Deps } from './deps'
import { createLogger } from './logger'
import { createMetadataFetcher, createMetadataService } from './metadata/service'
import { runEventRetention } from './retention'
import { createTraktClient } from './trakt/client'
import { TraktSyncService } from './trakt/sync'
import { hashPassword } from './web/password'

export interface WorkerEnv {
  /** Optional: when omitted (or a localhost URL on a public host) the request origin is used. */
  BASE_URL?: string
  APP_PASSWORD?: string
  APP_PASSWORD_HASH?: string
  SESSION_SECRET?: string
  /** Cloudflare D1 binding configured in wrangler.toml. Takes precedence when present. */
  DB?: D1DatabaseLike
  /** Turso (libSQL) alternative used when the D1 binding `DB` is not configured. */
  TURSO_DATABASE_URL?: string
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
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]'])
// Workers Free allows 10 ms of CPU per invocation. Hash a plain APP_PASSWORD
// once per isolate with a lower iteration count so cold starts fit the budget;
// a precomputed APP_PASSWORD_HASH is used exactly as provided.
const WORKER_PASSWORD_ITERATIONS = 10_000

export function isWorkerPath(pathname: string): boolean {
  return pathname === '/healthz' ||
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.toLowerCase().endsWith('/manifest.json') ||
    WORKER_RESOURCE.test(pathname)
}

/**
 * Workers are reachable on several hostnames (workers.dev, a custom domain).
 * Derive the public base URL from the request unless a non-local BASE_URL is
 * configured, so one-click deployments work without knowing the URL upfront.
 * A localhost value (for example copied from .env.example by mistake) is
 * ignored for public requests.
 */
export function resolveWorkerBaseUrl(configured: string | undefined, requestUrl: URL): string {
  const raw = configured?.trim().replace(/\/+$/, '')
  if (raw) {
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const configuredIsLocal = LOCAL_HOSTNAMES.has(parsed.hostname)
        const requestIsLocal = LOCAL_HOSTNAMES.has(requestUrl.hostname)
        if (!(configuredIsLocal && !requestIsLocal)) return raw
      }
    } catch {
      // An invalid BASE_URL falls back to the request origin.
    }
  }
  return requestUrl.origin
}

let cachedDeps: { key: string; db: unknown; deps: Promise<Deps> } | undefined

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

export type TursoDatabaseFactory = (url: string, authToken?: string) => Database

export function createWorkerDatabase(
  env: Pick<WorkerEnv, 'DB' | 'TURSO_DATABASE_URL' | 'TURSO_AUTH_TOKEN'>,
  createTurso: TursoDatabaseFactory = createTursoDatabase,
): Database {
  if (env.DB) return createD1Database(env.DB)
  const url = env.TURSO_DATABASE_URL?.trim()
  if (url) return createTurso(url, env.TURSO_AUTH_TOKEN?.trim() || undefined)
  throw new Error('Configure either the Cloudflare D1 binding "DB" or TURSO_DATABASE_URL/TURSO_AUTH_TOKEN')
}

export async function createWorkerDeps(
  env: WorkerEnv,
  createTurso: TursoDatabaseFactory = createTursoDatabase,
): Promise<Deps> {
  const password = env.APP_PASSWORD?.trim()
  const configuredHash = env.APP_PASSWORD_HASH?.trim()
  const passwordHash = configuredHash || (password
    ? await hashPassword(password, WORKER_PASSWORD_ITERATIONS)
    : undefined)
  const config = await loadConfig({
    // The effective base URL is resolved per request; this placeholder merely
    // satisfies config parsing for the cached dependencies.
    BASE_URL: env.BASE_URL?.trim() || 'http://localhost',
    APP_PASSWORD: env.APP_PASSWORD,
    ...(passwordHash !== undefined ? { APP_PASSWORD_HASH: passwordHash } : {}),
    ...(env.SESSION_SECRET !== undefined ? { SESSION_SECRET: env.SESSION_SECRET } : {}),
    ...(env.TRAKTIO_PUBLIC !== undefined ? { TRAKTIO_PUBLIC: env.TRAKTIO_PUBLIC } : {}),
    ...(env.TZ !== undefined ? { TZ: env.TZ } : {}),
    ...(env.TMDB_API_KEY !== undefined ? { TMDB_API_KEY: env.TMDB_API_KEY } : {}),
    ...(env.MDBLIST_API_KEY !== undefined ? { MDBLIST_API_KEY: env.MDBLIST_API_KEY } : {}),
    ...(env.TRAKT_CLIENT_ID !== undefined ? { TRAKT_CLIENT_ID: env.TRAKT_CLIENT_ID } : {}),
  })
  const logger = createLogger()
  const db = createWorkerDatabase(env, createTurso)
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
  if (!cachedDeps || cachedDeps.key !== key || cachedDeps.db !== env.DB) {
    cachedDeps = { key, db: env.DB, deps: createWorkerDeps(env) }
  }
  try {
    return await cachedDeps.deps
  } catch (error) {
    if (cachedDeps?.key === key && cachedDeps.db === env.DB) cachedDeps = undefined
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
        const baseUrl = resolveWorkerBaseUrl(env.BASE_URL, url)
        const config = {
          ...base.config,
          baseUrl,
          cookieSecure: baseUrl.startsWith('https://'),
        }
        const deps: Deps = {
          ...base,
          config,
          ...(base.traktClient && base.config.traktClientId
            ? {
                traktClient: createTraktClient({
                  clientId: base.config.traktClientId,
                  redirectUri: `${baseUrl}/api/trakt/callback`,
                }),
              }
            : {}),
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
