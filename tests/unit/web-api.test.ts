import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, UnauthorizedError } from '../../web/src/api'

afterEach(() => vi.unstubAllGlobals())

describe('web API client', () => {
  it('mengirim token dengan cookie session dan membaca respons JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'abc', installUrl: 'https://x/manifest.json' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await api.createToken()

    expect(result.token).toBe('abc')
    expect(fetchMock).toHaveBeenCalledWith('/api/tokens', expect.objectContaining({
      method: 'POST',
      credentials: 'same-origin',
    }))
  })

  it('melempar UnauthorizedError untuk HTTP 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'unauthorized' }),
    }))

    await expect(api.getMe()).rejects.toBeInstanceOf(UnauthorizedError)
  })

  it('mengenkode filter riwayat dan ID item pada URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    })
    vi.stubGlobal('fetch', fetchMock)

    await api.getHistory('recent')
    await api.getItem('series', 'kitsu:4646')

    expect(fetchMock.mock.calls[0][0]).toBe('/api/history?filter=recent')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/items/series/kitsu%3A4646')
  })

  it('loginWithToken mengirim token sebagai JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'abc' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await api.loginWithToken('abc')

    expect(fetchMock).toHaveBeenCalledWith('/api/tokens', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ token: 'abc' }),
      credentials: 'same-origin',
    }))
  })
})
