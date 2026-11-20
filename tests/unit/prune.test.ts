import type Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/db'
import { recordEvent, pruneEvents } from '../../src/db/events'
import { migrate } from '../../src/db/migrate'
import { upsertProgress } from '../../src/db/progress'

let db: Database.Database

beforeEach(() => {
  db = openDatabase(':memory:')
  migrate(db)
})

afterEach(() => db.close())

describe('event retention', () => {
  it('menghapus event lama dan mempertahankan progres', () => {
    recordEvent(db, {
      tokenId: 1,
      resource: 'player',
      action: 'stop',
      type: 'movie',
      metaId: 'tt-old',
      videoId: 'tt-old',
      positionMs: 1,
      durationMs: 2,
      createdAt: '2026-05-13T00:00:00.000Z',
    })
    recordEvent(db, {
      tokenId: 1,
      resource: 'player',
      action: 'stop',
      type: 'movie',
      metaId: 'tt-new',
      videoId: 'tt-new',
      positionMs: 1,
      durationMs: 2,
      createdAt: '2026-11-19T00:00:00.000Z',
    })
    upsertProgress(db, {
      tokenId: 1,
      videoId: 'tt-old',
      metaId: 'tt-old',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 1,
      durationMs: 2,
      state: 'in_progress',
      updatedAt: '2026-05-13T00:00:00.000Z',
    })

    const removed = pruneEvents(db, '2026-08-21T00:00:00.000Z')

    expect(removed).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 1 })
    expect(db.prepare('SELECT COUNT(*) AS count FROM progress').get()).toEqual({ count: 1 })
  })
})
