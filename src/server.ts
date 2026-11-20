import fs from 'node:fs'
import path from 'node:path'
import { createApp } from './app'
import { loadConfig } from './config'
import { openDatabase } from './db'
import { migrate } from './db/migrate'
import { createLogger } from './logger'
import { createMetadataService } from './metadata/service'
import { pruneEvents } from './db/events'

const config = loadConfig(process.env)
const logger = createLogger()
if (config.databasePath !== ':memory:') {
  fs.mkdirSync(path.dirname(path.resolve(config.databasePath)), { recursive: true })
}
const db = openDatabase(config.databasePath)
migrate(db)
const metadata = createMetadataService(db, undefined, logger)
const app = createApp({
  db,
  config,
  metadata,
  clock: () => new Date(),
  logger,
})

const server = app.listen(config.port, () => {
  logger.info('traktio listening', { port: config.port, baseUrl: config.baseUrl })
})

const retentionInterval = setInterval(() => {
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString()
  try {
    pruneEvents(db, cutoff)
  } catch (error) {
    logger.error('event retention failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}, 24 * 60 * 60 * 1000)
retentionInterval.unref()

function shutdown(): void {
  clearInterval(retentionInterval)
  server.close(() => {
    db.close()
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
