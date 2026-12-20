import type { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getItem, upsertItem } from '../../src/db/items'
import type { CachedMeta } from '../../src/metadata/types'

let db: Database

const item: CachedMeta = {
  metaId: 'tt0898266',
  type: 'series',
  name: 'The Big Bang Theory',
  poster: 'https://img/p.jpg',
  background: null,
  releaseInfo: '2007-2019',
  videos: [{ id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1, stillUrl: 'https://image.tmdb.org/t/p/w780/pilot.jpg' }],
  nextEpisode: {
    season: 2,
    episode: 6,
    title: 'The Return',
    airDate: '2026-12-08',
    stillUrl: 'https://image.tmdb.org/t/p/w780/next.jpg',
  },
  tmdbCheckedAt: '2026-12-01T00:00:00.000Z',
  fetchedAt: '2026-11-19T10:00:00.000Z',
}

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(() => db.close())

describe('items repository', () => {
  it('menyimpan tmdb id untuk pemetaan cover', () => {
    upsertItem(db, { ...item, tmdbId: 693134 })

    expect(getItem(db, item.metaId)?.tmdbId).toBe(693134)

    upsertItem(db, { ...item, tmdbId: null })

    expect(getItem(db, item.metaId)?.tmdbId).toBe(693134)
  })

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

  it('menyimpan dan mengambil detail judul', () => {
    const withDetails: CachedMeta = {
      ...item,
      details: {
        overview: 'A synopsis.',
        genres: ['Comedy'],
        runtime: 22,
        releaseDate: '2007-09-24',
        directors: [{ tmdbId: 1, name: 'Chuck Lorre', profileUrl: null }],
        cast: [{ tmdbId: 999, name: 'Jim Parsons', character: 'Sheldon Cooper', profileUrl: 'https://image.tmdb.org/t/p/w185/actor.jpg' }],
        productionCompanies: [{ tmdbId: 1001, name: 'Warner Bros. Television', logoUrl: null }],
        productionCountries: ['United States of America'],
      },
    }
    upsertItem(db, withDetails)

    expect(getItem(db, withDetails.metaId)).toEqual(withDetails)
  })

  it('menyimpan skor agregat dan status pengecekan MDBList', () => {
    const withScores: CachedMeta = {
      ...item,
      scores: { imdb: 8.1, tmdb: 8.3, rottenTomatoes: 92, metacritic: 83, trakt: 8.4, letterboxd: 4.1 },
      mdblistCheckedAt: '2026-12-17T00:00:00.000Z',
    }
    upsertItem(db, withScores)

    expect(getItem(db, withScores.metaId)).toEqual(withScores)
  })
})
