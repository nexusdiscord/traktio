import { afterEach, describe, expect, it, vi } from 'bun:test'
import { manifest } from '../../src/addon/manifest'
import { upsertProgress } from '../../src/db/progress'
import { addToWatchlist } from '../../src/db/watchlist'
import { upsertItem } from '../../src/db/items'
import { addCatalogItem, createCustomCatalog, setCatalogEnabled } from '../../src/db/catalogs'
import { setWatchlistEnabled } from '../../src/db/settings'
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

  afterEach(async () => cleanup?.())

  it('tidak lagi menyediakan katalog Continue watching', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    await upsertProgress(ctx.db, {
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

    expect(await ctx.addon.get('catalog', 'movie', 'traktio-continue-movie', {}, { token }))
      .toEqual({ metas: [] })
    expect(await ctx.addon.get('catalog', 'series', 'traktio-continue-series', {}, { token }))
      .toEqual({ metas: [] })
  })

  it('mengembalikan array kosong untuk token tidak valid', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()

    const res = await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, { token: 'palsu' },
    )

    expect(res).toEqual({ metas: [] })
  })

  it('mengembalikan array kosong tanpa config', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()

    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, undefined,
    )).toEqual({ metas: [] })
  })

  it('tidak mendaftarkan katalog Continue watching di manifest', async () => {
    expect(manifest.catalogs.map((entry) => entry.id)).not.toContain('traktio-continue-movie')
    expect(manifest.catalogs.map((entry) => entry.id)).not.toContain('traktio-continue-series')
    expect(manifest.catalogs).toEqual(expect.arrayContaining([
      { type: 'movie', id: 'traktio-watchlist-movie', name: 'Watchlist' },
      { type: 'series', id: 'traktio-watchlist-series', name: 'Watchlist' },
    ]))
  })

  it('membuat preview watchlist tanpa lookup metadata per item', async () => {
    const getCached = vi.fn(async () => null)
    const ctx = await createTestContext({
      metadata: { ensure: async () => null, getCached },
    })
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    upsertItem(ctx.db, cached)
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:00:00.000Z')
    addToWatchlist(ctx.db, tokenId, 'movie', 'tt2', '2026-11-19T09:30:00.000Z')

    const res = await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, { token },
    )

    expect(res).toEqual({
      metas: [
        { id: 'tt2', type: 'movie', name: 'tt2' },
        {
          id: 'tt1',
          type: 'movie',
          name: 'Example Movie',
          poster: 'https://img/poster.jpg',
          releaseInfo: '2020',
        },
      ],
    })
    expect(getCached).not.toHaveBeenCalled()
  })

  it('mengembalikan item watchlist film sesuai urutan dan cache metadata', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    await upsertItem(ctx.db, cached)
    await addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:00:00.000Z')
    await addToWatchlist(ctx.db, tokenId, 'movie', 'tt-unknown', '2026-11-19T09:30:00.000Z')
    await addToWatchlist(ctx.db, tokenId, 'series', 'tt-series', '2026-11-19T09:45:00.000Z')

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
    const first = await ctx.newToken()
    const second = await ctx.newToken()
    await addToWatchlist(ctx.db, first.tokenId, 'series', 'tt-first', '2026-11-19T09:00:00.000Z')
    await addToWatchlist(ctx.db, second.tokenId, 'series', 'tt-second', '2026-11-19T09:30:00.000Z')

    expect(await ctx.addon.get(
      'catalog', 'series', 'traktio-watchlist-series', {}, { token: first.token },
    )).toEqual({
      metas: [{ id: 'tt-first', type: 'series', name: 'tt-first' }],
    })
  })

  it('mengembalikan array kosong untuk token atau katalog Watchlist tidak valid', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    await addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:00:00.000Z')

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
    const { token, tokenId } = await ctx.newToken()
    await addToWatchlist(ctx.db, tokenId, 'movie', 'tt-watched', '2026-11-19T09:00:00.000Z')
    await addToWatchlist(ctx.db, tokenId, 'movie', 'tt-keep', '2026-11-19T09:30:00.000Z')
    await upsertProgress(ctx.db, {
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

  it('mengembalikan array kosong untuk Watchlist yang dinonaktifkan', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    await addToWatchlist(ctx.db, tokenId, 'movie', 'tt1', '2026-11-19T09:00:00.000Z')
    await setWatchlistEnabled(ctx.db, false, '2026-12-21T00:00:00.000Z')

    expect(await ctx.addon.get(
      'catalog', 'movie', 'traktio-watchlist-movie', {}, { token },
    )).toEqual({ metas: [] })
  })
})

describe('Traktio custom catalog handler', () => {
  let cleanup: (() => void) | undefined

  afterEach(async () => cleanup?.())

  it('mengembalikan item catalog buatan user', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    await upsertItem(ctx.db, cached)
    const catalog = await createCustomCatalog(ctx.db, tokenId, 'My Picks', 'movie', '2026-12-01T00:00:00.000Z')
    await addCatalogItem(ctx.db, catalog.id, 'tt1', '2026-12-01T00:00:00.000Z')

    const res = await ctx.addon.get('catalog', 'movie', `traktio-custom-${catalog.id}`, {}, { token })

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

  it('tidak membocorkan catalog milik token lain atau tipe lain', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token } = await ctx.newToken()
    const other = await ctx.newToken()
    const catalog = await createCustomCatalog(ctx.db, other.tokenId, 'Theirs', 'movie', '2026-12-01T00:00:00.000Z')

    expect(await ctx.addon.get('catalog', 'movie', `traktio-custom-${catalog.id}`, {}, { token }))
      .toEqual({ metas: [] })
    expect(await ctx.addon.get('catalog', 'series', `traktio-custom-${catalog.id}`, {}, { token: other.token }))
      .toEqual({ metas: [] })
  })

  it('mengembalikan array kosong untuk catalog buatan user yang dinonaktifkan', async () => {
    const ctx = await createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = await ctx.newToken()
    const catalog = await createCustomCatalog(ctx.db, tokenId, 'Hidden', 'movie', '2026-12-01T00:00:00.000Z')
    await addCatalogItem(ctx.db, catalog.id, 'tt1', '2026-12-01T00:00:00.000Z')
    await setCatalogEnabled(ctx.db, tokenId, catalog.id, false, '2026-12-01T00:00:00.000Z')

    expect(await ctx.addon.get('catalog', 'movie', `traktio-custom-${catalog.id}`, {}, { token }))
      .toEqual({ metas: [] })
  })
})
