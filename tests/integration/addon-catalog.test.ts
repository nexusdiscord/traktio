import { afterEach, describe, expect, it, vi } from 'bun:test'
import { upsertProgress } from '../../src/db/progress'
import { upsertItem } from '../../src/db/items'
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
