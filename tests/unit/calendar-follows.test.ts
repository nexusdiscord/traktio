import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getSeriesFollow, listFollowedSeries, setSeriesFollow } from '../../src/db/calendar'
import { upsertProgress } from '../../src/db/progress'

const NOW = '2026-12-01T00:00:00.000Z'

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(() => db?.close())

function watched(metaId: string, season: number, episode: number, updatedAt: string) {
  upsertProgress(db, {
    tokenId: 1,
    videoId: `${metaId}:${season}:${episode}`,
    metaId,
    type: 'series',
    season,
    episode,
    episodeTitle: null,
    positionMs: 0,
    durationMs: 0,
    state: 'watched',
    updatedAt,
  })
}

describe('series follows', () => {
  it('lists watched series by default', () => {
    watched('tt1', 1, 1, NOW)

    expect(listFollowedSeries(db, 1).map((series) => series.metaId)).toEqual(['tt1'])
  })

  it('adds a followed series without progress and can unfollow it', () => {
    setSeriesFollow(db, 1, 'tt2', true, NOW)

    expect(getSeriesFollow(db, 1, 'tt2')).toBe(true)
    expect(listFollowedSeries(db, 1).map((series) => series.metaId)).toEqual(['tt2'])

    setSeriesFollow(db, 1, 'tt2', false, NOW)

    expect(getSeriesFollow(db, 1, 'tt2')).toBe(false)
    expect(listFollowedSeries(db, 1)).toEqual([])
  })

  it('hides a watched series that was unfollowed', () => {
    watched('tt1', 1, 1, NOW)
    setSeriesFollow(db, 1, 'tt1', false, '2026-12-02T00:00:00.000Z')

    expect(listFollowedSeries(db, 1)).toEqual([])
  })
})
