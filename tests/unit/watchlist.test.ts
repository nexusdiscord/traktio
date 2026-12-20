import type { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { setMetaMark } from '../../src/db/library'
import { upsertItem } from '../../src/db/items'
import { upsertProgress } from '../../src/db/progress'
import {
  addToWatchlist,
  isInWatchlist,
  isItemWatched,
  listWatchlistItems,
  removeFromWatchlist,
  removeWatchedFromWatchlist,
} from '../../src/db/watchlist'
import type { MediaType, ProgressRow, ProgressState } from '../../src/domain/progress'

let db: Database

function progress(
  metaId: string,
  values: Partial<ProgressRow> & { state: ProgressState } = { state: 'watched' },
): ProgressRow {
  const type = (values.type ?? 'movie') as MediaType
  const videoId = values.videoId ?? (type === 'movie' ? metaId : `${metaId}:1:1`)
  return {
    tokenId: values.tokenId ?? 1,
    videoId,
    metaId,
    type,
    season: values.season ?? (type === 'series' ? 1 : null),
    episode: values.episode ?? (type === 'series' ? 1 : null),
    episodeTitle: null,
    positionMs: values.positionMs ?? 6_000_000,
    durationMs: values.durationMs ?? 6_000_000,
    state: values.state,
    updatedAt: values.updatedAt ?? '2026-12-19T10:00:00.000Z',
  }
}

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(() => {
  db.close()
})

describe('watchlist storage', () => {
  it('starts empty and adds items newest first', () => {
    expect(listWatchlistItems(db, 1)).toEqual([])
    expect(isInWatchlist(db, 1, 'tt-movie')).toBe(false)

    addToWatchlist(db, 1, 'movie', 'tt-movie', '2026-12-19T09:00:00.000Z')
    addToWatchlist(db, 1, 'series', 'tt-series', '2026-12-19T10:00:00.000Z')

    expect(listWatchlistItems(db, 1)).toEqual([
      { metaId: 'tt-series', type: 'series', addedAt: '2026-12-19T10:00:00.000Z' },
      { metaId: 'tt-movie', type: 'movie', addedAt: '2026-12-19T09:00:00.000Z' },
    ])
    expect(isInWatchlist(db, 1, 'tt-movie')).toBe(true)
  })

  it('is idempotent on add and scoped per token', () => {
    addToWatchlist(db, 1, 'movie', 'tt-movie', '2026-12-19T09:00:00.000Z')
    addToWatchlist(db, 1, 'movie', 'tt-movie', '2026-12-20T09:00:00.000Z')
    addToWatchlist(db, 2, 'movie', 'tt-other', '2026-12-20T09:00:00.000Z')

    expect(listWatchlistItems(db, 1)).toEqual([
      { metaId: 'tt-movie', type: 'movie', addedAt: '2026-12-19T09:00:00.000Z' },
    ])
    expect(listWatchlistItems(db, 2)).toEqual([
      { metaId: 'tt-other', type: 'movie', addedAt: '2026-12-20T09:00:00.000Z' },
    ])
  })

  it('removes entries idempotently', () => {
    addToWatchlist(db, 1, 'movie', 'tt-movie', '2026-12-19T09:00:00.000Z')

    removeFromWatchlist(db, 1, 'tt-movie')
    removeFromWatchlist(db, 1, 'tt-movie')

    expect(listWatchlistItems(db, 1)).toEqual([])
    expect(isInWatchlist(db, 1, 'tt-movie')).toBe(false)
  })
})

describe('watched detection', () => {
  it('detects watched movies only when progress is watched', () => {
    upsertProgress(db, progress('tt-movie', {
      state: 'in_progress',
      positionMs: 1_000_000,
    }))
    expect(isItemWatched(db, 1, 'movie', 'tt-movie')).toBe(false)

    upsertProgress(db, progress('tt-movie'))
    expect(isItemWatched(db, 1, 'movie', 'tt-movie')).toBe(true)
  })

  it('treats a series with any watched episode as watched', () => {
    upsertProgress(db, progress('tt-series', {
      type: 'series',
      state: 'in_progress',
      positionMs: 1_000_000,
    }))
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(false)

    upsertProgress(db, progress('tt-series', {
      type: 'series',
      videoId: 'tt-series:1:2',
      episode: 2,
      state: 'watched',
    }))
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(true)
  })

  it('respects pending series marks and newer progress timestamps', () => {
    setMetaMark(db, 1, 'tt-series', 'watched', '2026-12-19T10:00:00.000Z')
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(true)

    setMetaMark(db, 1, 'tt-series', 'unwatched', '2026-12-19T11:00:00.000Z')
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(false)

    upsertProgress(db, progress('tt-series', {
      type: 'series',
      state: 'watched',
      updatedAt: '2026-12-19T12:00:00.000Z',
    }))
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(true)

    setMetaMark(db, 1, 'tt-series', 'watched', '2026-12-19T13:00:00.000Z')
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(true)

    upsertProgress(db, progress('tt-series', {
      type: 'series',
      state: 'in_progress',
      positionMs: 1_000_000,
      updatedAt: '2026-12-19T14:00:00.000Z',
    }))
    expect(isItemWatched(db, 1, 'series', 'tt-series')).toBe(false)
  })
})

describe('automatic watchlist removal', () => {
  it('removes an entry when watched progress is written', () => {
    addToWatchlist(db, 1, 'movie', 'tt-movie', '2026-12-19T09:00:00.000Z')
    addToWatchlist(db, 1, 'series', 'tt-series', '2026-12-19T09:00:00.000Z')

    upsertProgress(db, progress('tt-movie'))
    expect(listWatchlistItems(db, 1).map((item) => item.metaId)).toEqual(['tt-series'])

    upsertProgress(db, progress('tt-series', { type: 'series', state: 'watched' }))
    expect(listWatchlistItems(db, 1).map((item) => item.metaId)).toEqual(['tt-series'])

    setMetaMark(db, 1, 'tt-series', 'watched', '2026-12-19T10:00:00.000Z')
    expect(listWatchlistItems(db, 1)).toEqual([])
  })

  it('does not remove an entry for in-progress playback', () => {
    addToWatchlist(db, 1, 'movie', 'tt-movie', '2026-12-19T09:00:00.000Z')

    upsertProgress(db, progress('tt-movie', { state: 'in_progress', positionMs: 1_000_000 }))

    expect(listWatchlistItems(db, 1).map((item) => item.metaId)).toEqual(['tt-movie'])
  })

  it('removes an entry when a series is marked watched', () => {
    addToWatchlist(db, 1, 'series', 'tt-series', '2026-12-19T09:00:00.000Z')

    setMetaMark(db, 1, 'tt-series', 'watched', '2026-12-19T10:00:00.000Z')

    expect(listWatchlistItems(db, 1)).toEqual([])
  })

  it('prunes stale watched entries while keeping active ones', () => {
    addToWatchlist(db, 1, 'movie', 'tt-watched-movie', '2026-12-19T09:00:00.000Z')
    addToWatchlist(db, 1, 'series', 'tt-watched-series', '2026-12-19T09:00:00.000Z')
    addToWatchlist(db, 1, 'series', 'tt-in-progress', '2026-12-19T09:00:00.000Z')
    db.query(`INSERT INTO progress (token_id, video_id, meta_id, type, state, updated_at)
      VALUES (1, 'tt-watched-movie', 'tt-watched-movie', 'movie', 'watched', '2026-12-19T09:00:00.000Z')`).run()
    db.query(`INSERT INTO progress (token_id, video_id, meta_id, type, season, episode, state, updated_at)
      VALUES (1, 'tt-watched-series:1:1', 'tt-watched-series', 'series', 1, 1, 'watched', '2026-12-19T09:00:00.000Z')`).run()
    db.query(`INSERT INTO progress (token_id, video_id, meta_id, type, season, episode, state, updated_at)
      VALUES (1, 'tt-in-progress:1:1', 'tt-in-progress', 'series', 1, 1, 'in_progress', '2026-12-19T09:00:00.000Z')`).run()

    expect(removeWatchedFromWatchlist(db, 1)).toBe(1)
    expect(listWatchlistItems(db, 1).map((item) => item.metaId).sort())
      .toEqual(['tt-in-progress', 'tt-watched-series'])
  })

  it('removes a series only after every episode is watched', () => {
    addToWatchlist(db, 1, 'series', 'tt-full', '2026-12-19T09:00:00.000Z')
    upsertItem(db, {
      metaId: 'tt-full',
      type: 'series',
      name: 'Full',
      poster: null,
      background: null,
      releaseInfo: null,
      videos: [
        { id: 'tt-full:1:1', title: 'One', season: 1, episode: 1, airDate: '2026-01-01' },
        { id: 'tt-full:1:2', title: 'Two', season: 1, episode: 2, airDate: '2026-01-02' },
      ],
      fetchedAt: '2026-12-01T00:00:00.000Z',
    })

    upsertProgress(db, progress('tt-full', { type: 'series', state: 'watched', videoId: 'tt-full:1:1', season: 1, episode: 1 }))
    expect(listWatchlistItems(db, 1).map((item) => item.metaId)).toEqual(['tt-full'])

    upsertProgress(db, progress('tt-full', { type: 'series', state: 'watched', videoId: 'tt-full:1:2', season: 1, episode: 2 }))
    expect(listWatchlistItems(db, 1)).toEqual([])
  })
})
