import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { recordEvent, pruneEvents } from '../../src/db/events'
import { migrate } from '../../src/db/migrate'
import { upsertProgress } from '../../src/db/progress'

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => db.close())

describe('event retention', () => {
  it('menghapus event lama dan mempertahankan progres', async () => {
    await recordEvent(db, {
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
    await recordEvent(db, {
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
    await upsertProgress(db, {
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

    const removed = await pruneEvents(db, '2026-08-21T00:00:00.000Z')

    expect(removed).toBe(1)
    expect(await db.query('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 1 })
    expect(await db.query('SELECT COUNT(*) AS count FROM progress').get()).toEqual({ count: 1 })
  })
})
