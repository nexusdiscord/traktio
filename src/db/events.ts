import type Database from 'better-sqlite3'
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

export function recordEvent(db: Database.Database, event: EventRecord): void {
  db.prepare(`
    INSERT INTO events (
      token_id, resource, action, type, meta_id, video_id, position_ms, duration_ms, created_at
    ) VALUES (
      @tokenId, @resource, @action, @type, @metaId, @videoId, @positionMs, @durationMs, @createdAt
    )
  `).run(event)
}

export function pruneEvents(db: Database.Database, cutoffIso: string): number {
  const result = db.prepare('DELETE FROM events WHERE created_at < @cutoff').run({ cutoff: cutoffIso })
  return result.changes
}
