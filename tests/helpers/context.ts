import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { createToken } from '../../src/db/tokens'
import { hashToken, generateToken } from '../../src/domain/token'
import { createLogger } from '../../src/logger'
import { loadConfig } from '../../src/config'
import { createMetadataService } from '../../src/metadata/service'
import type { Deps } from '../../src/deps'
import { createAddonInterface } from '../../src/addon/handlers'

export function createTestContext(overrides: Partial<Deps> = {}) {
  const db = openDatabase(':memory:')
  migrate(db)
  const config = loadConfig({ BASE_URL: 'http://localhost:7000' })
  const metadata = createMetadataService(db, async () => null, {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  })
  const deps: Deps = {
    db,
    config,
    metadata,
    clock: () => new Date('2026-11-19T10:00:00.000Z'),
    logger: createLogger(),
    ...overrides,
  }
  const newToken = (raw = generateToken()) => {
    const record = createToken(db, hashToken(raw), '2026-11-19T09:00:00.000Z')
    return { token: raw, tokenId: record.id }
  }
  return { db, deps, addon: createAddonInterface(deps), newToken }
}
