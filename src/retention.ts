import type Database from 'better-sqlite3'
import { pruneEvents } from './db/events'
import type { Logger } from './logger'

const DAY_MS = 24 * 60 * 60 * 1000
const RETENTION_MS = 90 * DAY_MS

export interface EventRetention {
  stop(): void
}

export function runEventRetention(db: Database.Database, logger: Logger, now = new Date()): void {
  const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString()
  try {
    pruneEvents(db, cutoff)
  } catch (error) {
    logger.error('event retention failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

export function startEventRetention(
  db: Database.Database,
  logger: Logger,
  intervalMs = DAY_MS,
): EventRetention {
  // Prune on startup so frequent restarts cannot delay raw-event cleanup indefinitely.
  runEventRetention(db, logger)

  const timer = setInterval(() => runEventRetention(db, logger), intervalMs)
  timer.unref()

  return {
    stop: () => clearInterval(timer),
  }
}
