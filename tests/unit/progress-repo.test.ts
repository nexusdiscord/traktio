import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import {
  dismissContinueItem,
  getProgress,
  listContinueWatching,
  listRecent,
  upsertProgress,
} from '../../src/db/progress'
import type { ProgressRow } from '../../src/domain/progress'

let db: Database

const progress = (values: Partial<ProgressRow> & Pick<ProgressRow, 'videoId' | 'metaId'>): ProgressRow => ({
  tokenId: 1,
  type: 'series',
  season: null,
  episode: null,
  episodeTitle: null,
  positionMs: 1_200_000,
  durationMs: 6_000_000,
  state: 'in_progress',
  updatedAt: '2026-11-19T10:00:00.000Z',
  ...values,
})

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => db.close())

describe('progress repository', () => {
  it('menyimpan dan mengambil progres per video', async () => {
    const row = progress({
      videoId: 'tt1:1:2',
      metaId: 'tt1',
      season: 1,
      episode: 2,
      episodeTitle: 'Episode 2',
    })

    await upsertProgress(db, row)

    expect(await getProgress(db, 1, 'tt1:1:2')).toEqual(row)
  })

  it('mengambil episode terbaru per serial', async () => {
    await upsertProgress(db, progress({
      videoId: 'tt1:1:1',
      metaId: 'tt1',
      season: 1,
      episode: 1,
      updatedAt: '2026-11-19T09:50:00.000Z',
    }))
    await upsertProgress(db, progress({
      videoId: 'tt1:1:2',
      metaId: 'tt1',
      season: 1,
      episode: 2,
      positionMs: 1_200_000,
      updatedAt: '2026-11-19T09:59:00.000Z',
    }))

    const items = await listContinueWatching(db, 1)

    expect(items.filter((item) => item.metaId === 'tt1')).toHaveLength(1)
    expect(items.find((item) => item.metaId === 'tt1')?.episode).toBe(2)
  })

  it('menyembunyikan item yang baru dibuka', async () => {
    await upsertProgress(db, progress({
      videoId: 'tt9',
      metaId: 'tt9',
      type: 'movie',
      positionMs: 30_000,
    }))

    expect((await listContinueWatching(db, 1)).some((item) => item.metaId === 'tt9')).toBe(false)
  })

  it('menyembunyikan item yang di-dismiss sampai ada progress baru', async () => {
    const row = (updatedAt: string) => progress({
      videoId: 'tt3:1:1',
      metaId: 'tt3',
      season: 1,
      episode: 1,
      updatedAt,
    })
    await upsertProgress(db, row('2026-11-19T10:00:00.000Z'))
    expect((await listContinueWatching(db, 1)).some((item) => item.metaId === 'tt3')).toBe(true)

    await dismissContinueItem(db, 1, 'tt3', '2026-11-19T11:00:00.000Z')
    expect((await listContinueWatching(db, 1)).some((item) => item.metaId === 'tt3')).toBe(false)

    await upsertProgress(db, row('2026-11-19T12:00:00.000Z'))
    expect((await listContinueWatching(db, 1)).some((item) => item.metaId === 'tt3')).toBe(true)
  })

  it('mengeluarkan item watched dari Lanjut Tonton', async () => {
    await upsertProgress(db, progress({
      videoId: 'tt2',
      metaId: 'tt2',
      type: 'movie',
      positionMs: 5_700_000,
      state: 'watched',
    }))

    expect((await listContinueWatching(db, 1)).some((item) => item.metaId === 'tt2')).toBe(false)
  })

  it('tidak mencampur data token lain', async () => {
    await upsertProgress(db, progress({
      tokenId: 1,
      videoId: 'tt1',
      metaId: 'tt1',
      type: 'movie',
    }))

    expect(await listContinueWatching(db, 2)).toHaveLength(0)
  })

  it('mengembalikan satu baris per item di recent, urut terbaru', async () => {
    await upsertProgress(db, progress({
      videoId: 'tt1:1:1',
      metaId: 'tt1',
      season: 1,
      episode: 1,
      updatedAt: '2026-11-19T09:50:00.000Z',
    }))
    await upsertProgress(db, progress({
      videoId: 'tt1:1:2',
      metaId: 'tt1',
      season: 1,
      episode: 2,
      state: 'watched',
      updatedAt: '2026-11-19T09:59:00.000Z',
    }))
    await upsertProgress(db, progress({
      videoId: 'tt2',
      metaId: 'tt2',
      type: 'movie',
      updatedAt: '2026-11-19T09:55:00.000Z',
    }))

    const items = await listRecent(db, 1)

    expect(new Set(items.map((item) => item.metaId)).size).toBe(items.length)
    expect(items.map((item) => item.metaId)).toEqual(['tt1', 'tt2'])
    expect(items[0].updatedAt >= items[1].updatedAt).toBe(true)
  })

  it('menghormati limit', async () => {
    await upsertProgress(db, progress({ videoId: 'tt1', metaId: 'tt1', type: 'movie' }))
    await upsertProgress(db, progress({
      videoId: 'tt2',
      metaId: 'tt2',
      type: 'movie',
      updatedAt: '2026-11-19T10:01:00.000Z',
    }))

    expect(await listContinueWatching(db, 1, 1)).toHaveLength(1)
  })

  it('menyembunyikan progres lama saat mark series tertunda berstatus unwatched', async () => {
    await upsertProgress(db, progress({
      videoId: 'tt1:1:1',
      metaId: 'tt1',
      season: 1,
      episode: 1,
      positionMs: 3_000_000,
      updatedAt: '2026-11-19T09:00:00.000Z',
    }))
    await db.query(`
      INSERT INTO meta_marks (token_id, meta_id, state, updated_at)
      VALUES (1, 'tt1', 'unwatched', '2026-11-19T10:00:00.000Z')
    `).run()

    expect(await listContinueWatching(db, 1)).toHaveLength(0)
  })

  it('menampilkan lagi progres episode yang lebih baru dari mark unwatched', async () => {
    await upsertProgress(db, progress({
      videoId: 'tt1:1:1',
      metaId: 'tt1',
      season: 1,
      episode: 1,
      positionMs: 3_000_000,
      updatedAt: '2026-11-19T11:00:00.000Z',
    }))
    await db.query(`
      INSERT INTO meta_marks (token_id, meta_id, state, updated_at)
      VALUES (1, 'tt1', 'unwatched', '2026-11-19T10:00:00.000Z')
    `).run()

    const items = await listContinueWatching(db, 1)

    expect(items).toHaveLength(1)
    expect(items[0].metaId).toBe('tt1')
  })
})
