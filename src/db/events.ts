import type { BatchStatement, Database } from './database'
import type { MediaType } from '../domain/progress'

export interface EventRecord {
  tokenId: number
  resource: 'player' | 'library'
  action: string
  type: MediaType
  metaId: string
  videoId: string | null
  positionMs: number | null
  durationMs: number | null
  createdAt: string
}

export function eventStatement(event: EventRecord): BatchStatement {
  return {
    sql: `
    INSERT INTO events (
      token_id, resource, action, type, meta_id, video_id, position_ms, duration_ms, created_at
    ) VALUES (
      @tokenId, @resource, @action, @type, @metaId, @videoId, @positionMs, @durationMs, @createdAt
    )
  `,
    params: {
      '@tokenId': event.tokenId,
      '@resource': event.resource,
      '@action': event.action,
      '@type': event.type,
      '@metaId': event.metaId,
      '@videoId': event.videoId,
      '@positionMs': event.positionMs,
      '@durationMs': event.durationMs,
      '@createdAt': event.createdAt,
    },
  }
}

export async function recordEvent(db: Database, event: EventRecord): Promise<void> {
  const statement = eventStatement(event)
  await db.query(statement.sql).run(statement.params)
}

export async function pruneEvents(db: Database, cutoffIso: string): Promise<number> {
  const result = await db.query('DELETE FROM events WHERE created_at < @cutoff').run({ '@cutoff': cutoffIso })
  return result.changes
}
