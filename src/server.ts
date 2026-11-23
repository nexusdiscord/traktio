import fs from 'node:fs'
import path from 'node:path'
import { createApp } from './app'
import { loadConfig } from './config'
import { openDatabase } from './db'
import { migrate } from './db/migrate'
import { createMonotonicClock } from './domain/clock'
import { createLogger } from './logger'
import { createMetadataService } from './metadata/service'
import { startEventRetention } from './retention'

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
  clock: createMonotonicClock(),
  logger,
})

const server = app.listen(config.port, () => {
  logger.info('traktio listening', { port: config.port, baseUrl: config.baseUrl })
})

const retention = startEventRetention(db, logger)

function shutdown(): void {
  retention.stop()
  server.close(() => {
    db.close()
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
