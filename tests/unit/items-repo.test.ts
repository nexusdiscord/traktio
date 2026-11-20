import type Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getItem, upsertItem } from '../../src/db/items'
import type { CachedMeta } from '../../src/metadata/types'

let db: Database.Database

const item: CachedMeta = {
  metaId: 'tt0898266',
  type: 'series',
  name: 'The Big Bang Theory',
  poster: 'https://img/p.jpg',
  background: null,
  releaseInfo: '2007-2019',
  videos: [{ id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1 }],
  fetchedAt: '2026-11-19T10:00:00.000Z',
}

beforeEach(() => {
  db = openDatabase(':memory:')
  migrate(db)
})

afterEach(() => db.close())

describe('items repository', () => {
  it('menyimpan dan mengambil cache metadata termasuk daftar video', () => {
    upsertItem(db, item)

    expect(getItem(db, item.metaId)).toEqual(item)
  })

  it('mengganti cache metadata untuk id yang sama', () => {
    upsertItem(db, item)
    const updated = { ...item, name: 'Nama baru', videos: null, fetchedAt: '2026-11-20T10:00:00.000Z' }

    upsertItem(db, updated)

    expect(getItem(db, item.metaId)).toEqual(updated)
  })

  it('mengembalikan null jika cache tidak ada', () => {
    expect(getItem(db, 'tt-missing')).toBeNull()
  })
})
