import { afterEach, describe, expect, it, vi } from 'bun:test'
import { api, PasswordRequiredError, UnauthorizedError } from '../../web/src/api'

const originalFetch = globalThis.fetch
const stubGlobal = (name: string, value: unknown) => {
  ;(globalThis as unknown as Record<string, unknown>)[name] = value
}
afterEach(() => { globalThis.fetch = originalFetch })

describe('web API client', () => {
  it('loads dashboard session status with same-origin credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ public: false, passwordRequired: false, unlocked: true, addonConfigured: true }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.getSession()

    expect(result.addonConfigured).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/session', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('requests an add-on URL without resending the password', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ installUrl: 'https://traktio.example/addon/manifest.json' }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.generateInstallUrl()

    expect(result.installUrl).toContain('/manifest.json')
    expect(fetchMock).toHaveBeenCalledWith('/api/install', expect.objectContaining({
      method: 'POST',
      credentials: 'same-origin',
    }))
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()
  })

  it('loads the saved add-on URL without rotating it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ installUrl: 'https://traktio.example/addon/manifest.json' }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.getInstallUrl()

    expect(result.installUrl).toContain('/manifest.json')
    expect(fetchMock).toHaveBeenCalledWith('/api/install', expect.objectContaining({
      credentials: 'same-origin',
    }))
    expect(fetchMock.mock.calls[0][1].method).toBeUndefined()
  })

  it('loads similar titles for a title', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ results: [] }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getSimilar('series', 'tt:1')

    expect(fetchMock).toHaveBeenCalledWith('/api/items/series/tt%3A1/similar', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('loads trailers for a title', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ trailers: [] }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getTrailers('movie', 'tt1')

    expect(fetchMock).toHaveBeenCalledWith('/api/items/movie/tt1/trailers', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('loads catalogs with title membership when a meta id is provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ catalogs: [], watchlistPosition: 0, watchlistEnabled: true, watchlisted: true }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getCatalogs('series', 'tt:1')

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/catalogs?type=series&metaId=tt%3A1',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })

  it('marks a title watched with optional episode ids', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ watched: true }),
    })
    stubGlobal('fetch', fetchMock)

    await api.markWatched('series', 'tt1', true, ['tt1:1:1'])

    expect(fetchMock).toHaveBeenCalledWith('/api/items/series/tt1/watched', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ watched: true, videoIds: ['tt1:1:1'] }),
    }))
  })

  it('follows a series for the calendar', async () => {    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ following: true }),
    })
    stubGlobal('fetch', fetchMock)

    await api.setSeriesFollow('tt1', true)

    expect(fetchMock).toHaveBeenCalledWith('/api/items/series/tt1/follow', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ following: true }),
    }))
  })

  it('dismisses a continue watching item', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ dismissed: true }),
    })
    stubGlobal('fetch', fetchMock)

    await api.dismissContinue('tt:1')

    expect(fetchMock).toHaveBeenCalledWith('/api/history/continue/tt%3A1', expect.objectContaining({
      method: 'DELETE',
    }))
  })

  it('logs out through the session endpoint', async () => {    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ unlocked: false }),
    })
    stubGlobal('fetch', fetchMock)

    await api.logout()

    expect(fetchMock).toHaveBeenCalledWith('/api/session/logout', expect.objectContaining({
      method: 'POST',
      credentials: 'same-origin',
    }))
  })

  it('maps password-gate responses to PasswordRequiredError', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: 'password required', gate: 'password' }),
    }))

    await expect(api.getTraktStatus()).rejects.toBeInstanceOf(PasswordRequiredError)
  })

  it('maps 401 responses to UnauthorizedError', async () => {
    stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'unauthorized' }),
    }))

    await expect(api.getHistory()).rejects.toBeInstanceOf(UnauthorizedError)
  })

  it('encodes history filters and item IDs in request paths', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    })
    stubGlobal('fetch', fetchMock)

    await api.getHistory('recent')
    await api.getItem('series', 'kitsu:4646')

    expect(fetchMock.mock.calls[0][0]).toBe('/api/history?filter=recent')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/items/series/kitsu%3A4646')
  })

  it('loads a person profile and credits by TMDB id', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ person: { id: 42 } }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getPerson(42)

    expect(fetchMock).toHaveBeenCalledWith('/api/people/42', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('loads a studio profile and productions by TMDB id', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ company: { id: 174 } }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getCompany(174)

    expect(fetchMock).toHaveBeenCalledWith('/api/companies/174', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('resolves a TMDB credit to a title ID', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ title: { type: 'series', id: 'tt1234567' } }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.resolveCredit('series', 42)

    expect(result).toEqual({ title: { type: 'series', id: 'tt1234567' } })
    expect(fetchMock).toHaveBeenCalledWith('/api/credits/series/42', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('includes paging parameters for Watch history pages', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    })
    stubGlobal('fetch', fetchMock)

    await api.getHistory('recent', 2, 20)

    expect(fetchMock.mock.calls[0][0]).toBe('/api/history?filter=recent&page=2&limit=20')
  })

  it('searches TMDB titles and actors with encoded query and page', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ query: 'Dune & Co', page: 2, totalPages: 3, totalResults: 42, results: [] }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.search('Dune & Co', 2)

    expect(result.totalResults).toBe(42)
    expect(fetchMock).toHaveBeenCalledWith('/api/search?q=Dune+%26+Co&page=2', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('reads, saves, and removes TMDB API key settings', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ configured: true, source: 'settings' }),
    })
    stubGlobal('fetch', fetchMock)

    const status = await api.getTmdbSettings()
    await api.saveTmdbKey('secret-key')
    await api.removeTmdbKey()

    expect(status).toEqual({ configured: true, source: 'settings' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/settings/tmdb')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/settings/tmdb')
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ apiKey: 'secret-key' }),
      credentials: 'same-origin',
    })
    expect(fetchMock.mock.calls[2][0]).toBe('/api/settings/tmdb')
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'DELETE', credentials: 'same-origin' })
  })

  it('reads, saves, and removes MDBList API key settings', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ configured: true, source: 'settings' }),
    })
    stubGlobal('fetch', fetchMock)

    const status = await api.getMdblistSettings()
    await api.saveMdblistKey('secret-key')
    await api.removeMdblistKey()

    expect(status).toEqual({ configured: true, source: 'settings' })
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      '/api/settings/mdblist',
      '/api/settings/mdblist',
      '/api/settings/mdblist',
    ])
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ apiKey: 'secret-key' }),
      credentials: 'same-origin',
    })
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'DELETE', credentials: 'same-origin' })
  })

  it('loads the calendar for the current or selected month', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ today: '2026-12-19', month: '2026-12', series: [], episodes: [] }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getCalendar()
    await api.getCalendar('2026-11')

    expect(fetchMock.mock.calls[0][0]).toBe('/api/calendar')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/calendar?month=2026-11')
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ credentials: 'same-origin' })
  })

  it('updates the Trakt auto sync setting', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ autoSyncEnabled: false }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.setTraktAutoSync(false)

    expect(result).toEqual({ autoSyncEnabled: false })
    expect(fetchMock).toHaveBeenCalledWith('/api/trakt/auto-sync', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ enabled: false }),
      credentials: 'same-origin',
    }))
  })

  it('loads, adds, and removes watchlist titles with encoded IDs', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ items: [], watchlisted: true }),
    })
    stubGlobal('fetch', fetchMock)

    await api.getWatchlist()
    await api.addToWatchlist('series', 'kitsu:4646')
    await api.removeFromWatchlist('movie', 'tt123')

    expect(fetchMock.mock.calls[0][0]).toBe('/api/watchlist')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/watchlist/series/kitsu%3A4646')
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'PUT',
      credentials: 'same-origin',
    })
    expect(fetchMock.mock.calls[2][0]).toBe('/api/watchlist/movie/tt123')
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      method: 'DELETE',
      credentials: 'same-origin',
    })
  })

  it('toggles the watchlist visibility', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ enabled: false }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.setWatchlistEnabled(false)

    expect(result.enabled).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith('/api/watchlist', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ enabled: false }),
    }))
  })

  it('loads watch stats for a period', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ period: 'month', totals: { titles: 1 } }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.getStats('month')

    expect(result.period).toBe('month')
    expect(fetchMock).toHaveBeenCalledWith('/api/stats?period=month', expect.objectContaining({
      credentials: 'same-origin',
    }))
  })

  it('posts the reset confirmation phrase to the reset endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ reset: true }),
    })
    stubGlobal('fetch', fetchMock)

    const result = await api.resetAllData('RESET ALL DATA')

    expect(result).toEqual({ reset: true })
    expect(fetchMock).toHaveBeenCalledWith('/api/settings/reset', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ confirmation: 'RESET ALL DATA' }),
      credentials: 'same-origin',
    }))
  })
})
