import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import { getProgress, upsertProgress } from '../../src/db/progress'
import { expandMetaMarks, getMetaMark } from '../../src/db/library'
import { applyLibraryEvent } from '../../src/domain/library'
import { createMetadataService } from '../../src/metadata/service'
import type { Deps } from '../../src/deps'
import type { ProgressRow } from '../../src/domain/progress'
import type { MetaInfo } from '../../src/metadata/types'
import { loadConfig, type AppConfig } from '../../src/config'

let db: Database
let config: AppConfig
const now = '2026-11-19T10:00:00.000Z'
const videos = [
  { id: 'tt1:1:1', title: 'Pilot', season: 1, episode: 1 },
  { id: 'tt1:1:2', title: 'Second Episode', season: 1, episode: 2 },
]
const meta: MetaInfo = {
  metaId: 'tt1',
  type: 'series',
  name: 'Series',
  poster: null,
  background: null,
  releaseInfo: null,
  videos,
  fetchedAt: now,
}

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
  config = await loadConfig({ BASE_URL: 'http://localhost:7000', APP_PASSWORD: 'test-password' })
})

afterEach(async () => db.close())

function makeDeps(fetcher: (type: 'movie' | 'series', id: string, signal: AbortSignal) => Promise<MetaInfo | null>): Deps {
  const metadata = createMetadataService(db, fetcher, {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  })
  return {
    db,
    config,
    metadata,
    clock: () => new Date(now),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  }
}

function progressRow(overrides: Partial<ProgressRow> = {}): ProgressRow {
  return {
    tokenId: 1,
    videoId: 'tt1:1:1',
    metaId: 'tt1',
    type: 'series',
    season: 1,
    episode: 1,
    episodeTitle: 'Pilot',
    positionMs: 1_000_000,
    durationMs: 6_000_000,
    state: 'in_progress',
    updatedAt: '2026-11-19T09:00:00.000Z',
    ...overrides,
  }
}

describe('library events', () => {
  it('menandai video tertentu watched', async () => {
    const deps = makeDeps(async () => null)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: ['tt1:1:1'], now,
    })

    expect((await getProgress(db, 1, 'tt1:1:1'))?.state).toBe('watched')
  })

  it('menandai semua episode saat metadata tersedia', async () => {
    const deps = makeDeps(async () => meta)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: [], now,
    })

    expect((await getProgress(db, 1, 'tt1:1:1'))?.state).toBe('watched')
    expect((await getProgress(db, 1, 'tt1:1:2'))?.state).toBe('watched')
  })

  it('menyimpan lalu mengekspansi meta mark saat metadata belum tersedia', async () => {
    const deps = makeDeps(async () => null)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: [], now,
    })
    expect(await getMetaMark(db, 1, 'tt1')).toBe('watched')

    await expandMetaMarks(db, 'tt1', videos, now)

    expect(await getProgress(db, 1, 'tt1:1:1')).toMatchObject({ state: 'watched', episodeTitle: 'Pilot' })
    expect((await getProgress(db, 1, 'tt1:1:2'))?.state).toBe('watched')
    expect(await getMetaMark(db, 1, 'tt1')).toBeNull()
  })

  it('mengekspansi penanda otomatis saat metadata service berhasil mengambil data', async () => {
    const deps = makeDeps(async () => null)
    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: [], now,
    })
    const service = createMetadataService(db, async () => meta, deps.logger)

    await service.ensure('series', 'tt1')

    // Task 7 wires expansion into MetadataService; assert progress rather than the item cache.
    expect((await getProgress(db, 1, 'tt1:1:1'))?.state).toBe('watched')
  })

  it('mempertahankan perubahan episode yang lebih baru dari mark series tertunda', async () => {
    let resolveMetadata!: (value: MetaInfo | null) => void
    const pending = new Promise<MetaInfo | null>((resolve) => { resolveMetadata = resolve })
    const base = makeDeps(async () => null)
    const deps: Deps = {
      ...base,
      metadata: { ensure: () => pending, getCached: async () => null },
    }
    const wholeSeries = applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: [], now: '2026-11-19T09:00:00.000Z',
    })

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'unwatched',
      videoIds: ['tt1:1:2'], now: '2026-11-19T10:00:00.000Z',
    })
    resolveMetadata(meta)
    await wholeSeries

    expect((await getProgress(db, 1, 'tt1:1:1'))?.state).toBe('watched')
    expect(await getProgress(db, 1, 'tt1:1:2')).toMatchObject({
      state: 'in_progress',
      positionMs: 0,
      updatedAt: '2026-11-19T10:00:00.000Z',
    })
    expect(await getMetaMark(db, 1, 'tt1')).toBeNull()
  })

  it('menggunakan mark series terbaru saat metadata request selesai terbalik', async () => {
    const resolvers: Array<(value: MetaInfo | null) => void> = []
    const base = makeDeps(async () => null)
    const deps: Deps = {
      ...base,
      metadata: {
        ensure: () => new Promise((resolve) => resolvers.push(resolve)),
        getCached: async () => null,
      },
    }
    const watched = applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: [], now: '2026-11-19T09:00:00.000Z',
    })
    const unwatched = applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'unwatched', videoIds: [], now: '2026-11-19T10:00:00.000Z',
    })

    resolvers[1](meta)
    await unwatched
    resolvers[0](meta)
    await watched

    expect((await getProgress(db, 1, 'tt1:1:1'))?.state).toBe('in_progress')
    expect((await getProgress(db, 1, 'tt1:1:2'))?.state).toBe('in_progress')
  })

  it('unwatched mengembalikan progres video ke awal', async () => {
    await upsertProgress(db, progressRow())
    const deps = makeDeps(async () => null)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'unwatched', videoIds: ['tt1:1:1'], now,
    })

    expect(await getProgress(db, 1, 'tt1:1:1')).toMatchObject({
      state: 'in_progress',
      positionMs: 0,
      durationMs: 6_000_000,
      episodeTitle: 'Pilot',
      updatedAt: now,
    })
  })

  it('libraryAdd hanya mengubah status library', async () => {
    const deps = makeDeps(async () => null)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'movie', metaId: 'tt2', action: 'libraryAdd', videoIds: [], now,
    })

    expect(await db.query('SELECT in_library FROM library_items WHERE token_id = 1 AND meta_id = ?').get('tt2'))
      .toEqual({ in_library: 1 })
    expect(await getProgress(db, 1, 'tt2')).toBeNull()
  })

  it('mark series menang saat timestamp episode dan mark sama persis', async () => {
    await upsertProgress(db, progressRow({
      videoId: 'tt1:1:1',
      updatedAt: now,
      positionMs: 60_000,
      state: 'in_progress',
    }))
    const deps = makeDeps(async () => null)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'unwatched', videoIds: [], now,
    })
    await expandMetaMarks(db, 'tt1', videos, now)

    // Episode activity is only as old as the mark, so the newer-or-equal mark wins.
    expect(await getProgress(db, 1, 'tt1:1:1')).toMatchObject({
      state: 'in_progress',
      positionMs: 0,
      updatedAt: now,
    })
    expect(await getProgress(db, 1, 'tt1:1:2')).toMatchObject({ state: 'in_progress', positionMs: 0 })
  })

  it('aktivitas episode yang lebih baru tetap menang atas mark pada timestamp berbeda', async () => {
    await upsertProgress(db, progressRow({
      videoId: 'tt1:1:1',
      updatedAt: '2026-11-19T10:00:00.001Z',
      positionMs: 2_000_000,
      state: 'in_progress',
    }))
    const deps = makeDeps(async () => null)

    await applyLibraryEvent(deps, {
      tokenId: 1, type: 'series', metaId: 'tt1', action: 'watched', videoIds: [], now,
    })
    await expandMetaMarks(db, 'tt1', videos, now)

    expect(await getProgress(db, 1, 'tt1:1:1')).toMatchObject({
      state: 'in_progress',
      positionMs: 2_000_000,
      updatedAt: '2026-11-19T10:00:00.001Z',
    })
    expect((await getProgress(db, 1, 'tt1:1:2'))?.state).toBe('watched')
  })
})
