import type { Database } from 'bun:sqlite'
import type { AppConfig } from './config'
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
  traktClient?: TraktApiClient
  traktSync?: TraktSyncService
}
