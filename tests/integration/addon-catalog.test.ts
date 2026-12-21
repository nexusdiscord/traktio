import { afterEach, describe, expect, it, vi } from 'bun:test'
import { manifest } from '../../src/addon/manifest'
import { upsertProgress } from '../../src/db/progress'
import { addToWatchlist } from '../../src/db/watchlist'
import { upsertItem } from '../../src/db/items'
import { addCatalogItem, createCustomCatalog } from '../../src/db/catalogs'
import type { Deps } from '../../src/deps'
import type { CachedMeta } from '../../src/metadata/types'
import { createTestContext } from '../helpers/context'

const cached: CachedMeta = {
  metaId: 'tt1',
  type: 'movie',
  name: 'Example Movie',
  poster: 'https://img/poster.jpg',
  background: null,
  releaseInfo: '2020',
  videos: null,
  fetchedAt: '2026-11-19T09:00:00.000Z',
}

describe('Traktio catalog handler', () => {
  let cleanup: (() => void) | undefined

  afterEach(() => cleanup?.())

  it('mengembalikan item Lanjut Tonton milik token', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    upsertItem(ctx.db, cached)
    upsertProgress(ctx.db, {
      tokenId,
      videoId: 'tt1',
      metaId: 'tt1',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 1_200_000,
      durationMs: 6_000_000,
      state: 'in_progress',
      updatedAt: '2026-11-19T09:30:00.000Z',
    })

    const res = await ctx.addon.get('catalog', 'movie', 'traktio-continue-movie', {}, { token })

    expect(res).toEqual({
      metas: [{
        id: 'tt1',
        type: 'movie',
        name: 'Example Movie',
        poster: 'https://img/poster.jpg',
        releaseInfo: '2020',
      }],
    })
  })

  it('mengembalikan array kosong untuk token tidak valid', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()

    const res = await ctx.addon.get(
      'catalog', 'movie', 'traktio-continue-movie', {}, { token: 'palsu' },
    )

    expect(res).toEqual({ metas: [] })
  })

  it('mengembalikan array kosong tanpa config', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()

    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-continue-movie', {}, undefined,
    )).toEqual({ metas: [] })
  })

  it('memakai id sebagai judul saat metadata tidak ada', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    upsertProgress(ctx.db, {
      tokenId,
      videoId: 'local:movie-1',
      metaId: 'local:movie-1',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 1_200_000,
      durationMs: 6_000_000,
      state: 'in_progress',
      updatedAt: '2026-11-19T09:30:00.000Z',
    })

    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-continue-movie', {}, { token },
    )).toEqual({
      metas: [{ id: 'local:movie-1', type: 'movie', name: 'local:movie-1' }],
    })
  })

  it('tidak mengambil metadata non-imdb lewat jaringan', async () => {
    const ensure = vi.fn(async () => null)
    const metadata: Deps['metadata'] = {
      ensure,
      getCached: () => null,
    }
    const ctx = await createTestContext({ metadata })
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    upsertProgress(ctx.db, {
      tokenId,
      videoId: 'kitsu:4646',
      metaId: 'kitsu:4646',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 1_200_000,
      durationMs: 6_000_000,
      state: 'in_progress',
      updatedAt: '2026-11-19T09:30:00.000Z',
    })

    await ctx.addon.get('catalog', 'movie', 'traktio-continue-movie', {}, { token })

    expect(ensure).not.toHaveBeenCalled()
  })

  it('menambahkan label episode untuk serial tanpa meminta metadata jaringan', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    upsertProgress(ctx.db, {
      tokenId,
      videoId: 'tt2:3:4',
      metaId: 'tt2',
      type: 'series',
      season: 3,
      episode: 4,
      episodeTitle: 'The Episode',
      positionMs: 1_200_000,
      durationMs: 6_000_000,
      state: 'in_progress',
      updatedAt: '2026-11-19T09:30:00.000Z',
    })

    expect(await ctx.addon.get(
      'catalog', 'series', 'traktio-continue-series', {}, { token },
    )).toEqual({
      metas: [{ id: 'tt2', type: 'series', name: 'tt2', description: 'S3E4' }],
    })
  })

  it('mendaftarkan katalog Watchlist film dan serial di manifest', () => {
    expect(manifest.catalogs).toEqual(expect.arrayContaining([
      { type: 'movie', id: 'traktio-watchlist-movie', name: 'Watchlist' },
      { type: 'series', id: 'traktio-watchlist-series', name: 'Watchlist' },
    ]))
  })

  it('mengembalikan item watchlist film sesuai urutan dan cache metadata', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    upsertItem(ctx.db, cached)
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:00:00.000Z')
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt-unknown', '2026-11-19T09:30:00.000Z')
    addToWatchlist(ctx.db, tokenId, 'series', 'tt-series', '2026-11-19T09:45:00.000Z')

    const res = await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, { token },
    )

    expect(res).toEqual({
      metas: [
        { id: 'tt-unknown', type: 'movie', name: 'tt-unknown' },
        {
          id: 'tt1',
          type: 'movie',
          name: 'Example Movie',
          poster: 'https://img/poster.jpg',
          releaseInfo: '2020',
        },
      ],
    })
  })

  it('mengembalikan watchlist serial dan mengisolasi token', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const first = ctx.newToken()
    const second = ctx.newToken()
    addToWatchlist(ctx.db, first.tokenId, 'series', 'tt-first', '2026-11-19T09:00:00.000Z')
    addToWatchlist(ctx.db, second.tokenId, 'series', 'tt-second', '2026-11-19T09:30:00.000Z')

    expect(await ctx.addon.get(
      'catalog', 'series', 'traktio-watchlist-series', {}, { token: first.token },
    )).toEqual({
      metas: [{ id: 'tt-first', type: 'series', name: 'tt-first' }],
    })
  })

  it('mengembalikan array kosong untuk token atau katalog Watchlist tidak valid', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:00:00.000Z')

    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, { token: 'palsu' },
    )).toEqual({ metas: [] })
    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, undefined,
    )).toEqual({ metas: [] })
    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-unknown', {}, { token },
    )).toEqual({ metas: [] })
  })

  it('menghilangkan judul watchlist yang sudah ditonton dari katalog', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt-watched', '2026-11-19T09:00:00.000Z')
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt-keep', '2026-11-19T09:30:00.000Z')
    upsertProgress(ctx.db, {
      tokenId,
      videoId: 'tt-watched',
      metaId: 'tt-watched',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 6_000_000,
      durationMs: 6_000_000,
      state: 'watched',
      updatedAt: '2026-11-19T10:00:00.000Z',
    })

    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, { token },
    )).toEqual({
      metas: [{ id: 'tt-keep', type: 'movie', name: 'tt-keep' }],
    })
  })

  it('tidak membiarkan 50 serial terbaru menyingkirkan film dari katalog film', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    for (let i = 0; i < 50; i++) {
      upsertProgress(ctx.db, {
        tokenId,
        videoId: `tt-series-${i}:1:1`,
        metaId: `tt-series-${i}`,
        type: 'series',
        season: 1,
        episode: 1,
        episodeTitle: null,
        positionMs: 1_200_000,
        durationMs: 6_000_000,
        state: 'in_progress',
        updatedAt: new Date(Date.parse('2026-11-19T10:00:00.000Z') + i * 1000).toISOString(),
      })
    }
    upsertProgress(ctx.db, {
      tokenId,
      videoId: 'tt-movie',
      metaId: 'tt-movie',
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 1_200_000,
      durationMs: 6_000_000,
      state: 'in_progress',
      updatedAt: '2026-11-19T09:00:00.000Z',
    })

    const result = await ctx.addon.get(
      'catalog', 'movie', 'traktio-continue-movie', {}, { token },
    ) as { metas: Array<{ id: string }> }

    expect(result.metas.map((item) => item.id)).toEqual(['tt-movie'])
  })
})

describe('Traktio custom catalog handler', () => {
  let cleanup: (() => void) | undefined

  afterEach(() => cleanup?.())

  it('mengembalikan item catalog buatan user per tipe', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    upsertItem(ctx.db, cached)
    const catalog = createCustomCatalog(ctx.db, tokenId, 'My Picks', '2026-12-01T00:00:00.000Z')
    addCatalogItem(ctx.db, catalog.id, 'tt1', 'movie', '2026-12-01T00:00:00.000Z')

    const movieRes = await ctx.addon.get('catalog', 'movie', `traktio-custom-${catalog.id}-movie`, {}, { token })
    const seriesRes = await ctx.addon.get('catalog', 'series', `traktio-custom-${catalog.id}-series`, {}, { token })

    expect(movieRes).toEqual({
      metas: [{
        id: 'tt1',
        type: 'movie',
        name: 'Example Movie',
        poster: 'https://img/poster.jpg',
        releaseInfo: '2020',
      }],
    })
    expect(seriesRes).toEqual({ metas: [] })
  })

  it('tidak membocorkan catalog milik token lain atau tipe yang salah', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token } = ctx.newToken()
    const other = ctx.newToken()
    const catalog = createCustomCatalog(ctx.db, other.tokenId, 'Theirs', '2026-12-01T00:00:00.000Z')

    expect(await ctx.addon.get('catalog', 'movie', `traktio-custom-${catalog.id}-movie`, {}, { token }))
      .toEqual({ metas: [] })
    expect(await ctx.addon.get('catalog', 'movie', `traktio-custom-${catalog.id}-series`, {}, { token }))
      .toEqual({ metas: [] })
    expect(await ctx.addon.get('catalog', 'series', `traktio-custom-${catalog.id}-series`, {}, { token: other.token }))
      .toEqual({ metas: [] })
  })
})
