import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchCinemeta } from '../../src/metadata/cinemeta'

afterEach(() => vi.unstubAllGlobals())

describe('fetchCinemeta', () => {
  it('memetakan respons Cinemeta', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        meta: {
          id: 'tt0898266',
          type: 'series',
          name: 'The Big Bang Theory',
          poster: 'https://img/p.jpg',
          background: 'https://img/bg.jpg',
          releaseInfo: '2007-2019',
          videos: [
            { id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1 },
            { id: null, title: 'Invalid' },
            { id: 'tt0898266:1:2', title: null },
          ],
        },
      }),
    }))

    const meta = await fetchCinemeta('series', 'tt0898266', new AbortController().signal)

    expect(meta).toMatchObject({
      metaId: 'tt0898266',
      type: 'series',
      name: 'The Big Bang Theory',
      poster: 'https://img/p.jpg',
      background: 'https://img/bg.jpg',
      releaseInfo: '2007-2019',
      videos: [{ id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1 }],
    })
    expect(fetch).toHaveBeenCalledWith(
      'https://v3-cinemeta.strem.io/meta/series/tt0898266.json',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('tidak memanggil jaringan untuk id non-imdb', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)

    expect(await fetchCinemeta('series', 'kitsu:4646', new AbortController().signal)).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('mengembalikan null saat HTTP gagal atau JSON rusak', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError('bad json') } }))

    expect(await fetchCinemeta('movie', 'tt1', new AbortController().signal)).toBeNull()
    expect(await fetchCinemeta('movie', 'tt1', new AbortController().signal)).toBeNull()
  })
})
