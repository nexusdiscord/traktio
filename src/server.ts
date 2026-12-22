import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { createApp } from './app'
import { loadConfig, type AppConfig } from './config'
import { openDatabase } from './db'
import { migrate } from './db/migrate'
import { getEffectiveMdblistApiKey, getEffectiveTmdbApiKey, isTraktAutoSyncEnabled } from './db/settings'
import { createMonotonicClock } from './domain/clock'
import { createLogger } from './logger'
import { createMetadataFetcher, createMetadataService } from './metadata/service'
import { fetchTmdbIdByImdbId } from './metadata/tmdb'
import { backfillItemTmdbIds } from './domain/tmdbBackfill'
import { startEventRetention } from './retention'
import { createTraktClient } from './trakt/client'
import { TraktSyncService, startTraktSyncScheduler } from './trakt/sync'

export async function startServer() {
  const logger = createLogger()
  let config: AppConfig
  try {
    config = await loadConfig(Bun.env)
  } catch (error) {
    logger.error('configuration loading failed', {
      reason: error instanceof Error ? error.message : 'unknown configuration error',
    })
    throw error
  }
  if (config.databasePath !== ':memory:') {
    await mkdir(path.dirname(path.resolve(config.databasePath)), { recursive: true })
  }

  const db = openDatabase(config.databasePath)
  try {
    await migrate(db)
  } catch (error) {
    db.close()
    throw error
  }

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
  const traktClient = config.traktClientId
    ? createTraktClient({
        clientId: config.traktClientId,
        redirectUri: `${config.baseUrl}/api/trakt/callback`,
      })
    : undefined
  const clock = createMonotonicClock()
  const traktSync = traktClient
    ? new TraktSyncService({ db, client: traktClient, clock, logger })
    : undefined
  const app = createApp({
    db,
    config,
    metadata,
    clock,
    logger,
    ...(traktClient ? { traktClient } : {}),
    ...(traktSync ? { traktSync } : {}),
  })

  const server = Bun.serve({
    port: config.port,
    fetch(request, bunServer) {
      const address = bunServer.requestIP(request)?.address ?? null
      const forwarded = config.trustProxy
        ? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
        : undefined
      return app.fetch(request, { clientAddress: forwarded || address })
    },
  })

  const retention = startEventRetention(db, logger)
  const backfillAbort = new AbortController()
  const tmdbApiKey = await getEffectiveTmdbApiKey(db, config.tmdbApiKey)
  if (tmdbApiKey) {
    void backfillItemTmdbIds({
      db,
      logger,
      resolve: (type, metaId) =>
        fetchTmdbIdByImdbId(type, metaId, tmdbApiKey, backfillAbort.signal, logger),
    })
      .then((count) => {
        if (count > 0) logger.info('backfilled TMDB ids', { count })
      })
      .catch(() => undefined)
  }
  const traktScheduler = traktSync
    ? startTraktSyncScheduler(traktSync, logger, () => isTraktAutoSyncEnabled(db))
    : null
  let closed = false
  const shutdown = async () => {
    if (closed) return
    closed = true
    retention.stop()
    backfillAbort.abort()
    traktScheduler?.stop()
    try {
      await server.stop()
    } finally {
      await db.close()
    }
  }

  logger.info('traktio listening', { port: server.port, baseUrl: config.baseUrl })
  process.once('SIGINT', () => void shutdown())
  process.once('SIGTERM', () => void shutdown())

  return { server, db, shutdown }
}

if (import.meta.main) {
  void startServer().catch((error) => {
    createLogger().error('server startup failed', {
      errorType: error instanceof Error ? error.name : 'internal',
    })
    process.exitCode = 1
  })
}
