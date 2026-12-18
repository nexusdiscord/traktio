import { afterEach, describe, expect, it, vi } from 'bun:test'
import { fetchCinemeta } from '../../src/metadata/cinemeta'

const originalFetch = globalThis.fetch
const stubGlobal = (name: string, value: unknown) => {
  ;(globalThis as unknown as Record<string, unknown>)[name] = value
}
afterEach(() => { globalThis.fetch = originalFetch })

describe('fetchCinemeta', () => {
  it('memetakan respons Cinemeta', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue({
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
    stubGlobal('fetch', spy)

    expect(await fetchCinemeta('series', 'kitsu:4646', new AbortController().signal)).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('hanya menerima ID berbentuk IMDb lengkap', async () => {
    const spy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ meta: { id: 'x', name: 'X' } }),
    })
    stubGlobal('fetch', spy)

    for (const id of ['tt', 'ttabc', 'tt12abc', 'tt0898266:1:1', 'xxtt0898266', 'tt0898266x', 'TT0898266', ' tt0898266']) {
      expect(await fetchCinemeta('series', id, new AbortController().signal)).toBeNull()
    }
    expect(spy).not.toHaveBeenCalled()

    await fetchCinemeta('series', 'tt0898266', new AbortController().signal)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('memetakan season/episode yang tidak diketahui menjadi null bukan nol', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        meta: {
          id: 'tt0898266',
          name: 'Series',
          videos: [
            { id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1 },
            { id: 'tt0898266:special', title: 'Special' },
            { id: 'tt0898266:1:extra', title: 'Extra', season: 1 },
            { id: 'tt0898266:x:y', title: 'Letters', season: 'x', episode: 'y' },
            { id: 'tt0898266:2:3', title: 'Third', season: '2', episode: '3' },
          ],
        },
      }),
    }))

    const meta = await fetchCinemeta('series', 'tt0898266', new AbortController().signal)

    expect(meta?.videos).toEqual([
      { id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1 },
      { id: 'tt0898266:special', title: 'Special', season: null, episode: null },
      { id: 'tt0898266:1:extra', title: 'Extra', season: 1, episode: null },
      { id: 'tt0898266:x:y', title: 'Letters', season: null, episode: null },
      { id: 'tt0898266:2:3', title: 'Third', season: 2, episode: 3 },
    ])
  })

  it('menolak nilai season/episode yang bukan bilangan bulat murni', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        meta: {
          id: 'tt0898266',
          name: 'Series',
          videos: [
            { id: 'a', title: 'Space', season: ' ', episode: '  2  ' },
            { id: 'b', title: 'Float', season: 1.5, episode: '2.0' },
            { id: 'c', title: 'Bool', season: true, episode: false },
            { id: 'd', title: 'Empty', season: '', episode: null },
            { id: 'e', title: 'Zero', season: '0', episode: 0 },
          ],
        },
      }),
    }))

    const meta = await fetchCinemeta('series', 'tt0898266', new AbortController().signal)

    expect(meta?.videos).toEqual([
      { id: 'a', title: 'Space', season: null, episode: 2 },
      { id: 'b', title: 'Float', season: null, episode: null },
      { id: 'c', title: 'Bool', season: null, episode: null },
      { id: 'd', title: 'Empty', season: null, episode: null },
      { id: 'e', title: 'Zero', season: 0, episode: 0 },
    ])
  })

  it('memetakan rating IMDb judul dan episode', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        meta: {
          id: 'tt0898266',
          name: 'Series',
          imdbRating: '8.1',
          videos: [
            { id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1, rating: '7.9' },
            { id: 'tt0898266:1:2', title: 'Unrated', season: 1, episode: 2, rating: '0' },
          ],
        },
      }),
    }))

    const meta = await fetchCinemeta('series', 'tt0898266', new AbortController().signal)

    expect(meta?.scores).toEqual({ imdb: 8.1 })
    expect(meta?.videos).toEqual([
      { id: 'tt0898266:1:1', title: 'Pilot', season: 1, episode: 1, imdbRating: 7.9 },
      { id: 'tt0898266:1:2', title: 'Unrated', season: 1, episode: 2 },
    ])
  })

  it('mengembalikan null saat HTTP gagal atau JSON rusak', async () => {
    stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError('bad json') } }))

    expect(await fetchCinemeta('movie', 'tt1', new AbortController().signal)).toBeNull()
    expect(await fetchCinemeta('movie', 'tt1', new AbortController().signal)).toBeNull()
  })
})
