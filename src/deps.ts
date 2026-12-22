import type { AppConfig } from './config'
import type { Database } from './db/database'
import type { Logger } from './logger'
import type { MetadataService } from './metadata/types'
import type { TraktApiClient } from './trakt/types'
import type { TraktSyncService } from './trakt/sync'

export type AppEnv = {
  Bindings: {
    clientAddress?: string | null
  }
  Variables: Record<string, never>
}

export interface Deps {
  db: Database
  config: AppConfig
  metadata: MetadataService
  clock: () => Date
  logger: Logger
  waitUntil?: (promise: Promise<unknown>) => void
  traktClient?: TraktApiClient
  traktSync?: TraktSyncService
}
