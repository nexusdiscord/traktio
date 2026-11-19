import type Database from 'better-sqlite3'
import type { AppConfig } from './config'
import type { Logger } from './logger'
import type { MetadataService } from './metadata/types'

export interface Deps {
  db: Database.Database
  config: AppConfig
  metadata: MetadataService
  clock: () => Date
  logger: Logger
}
