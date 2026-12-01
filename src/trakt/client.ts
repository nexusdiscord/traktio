import type { TraktApiClient, TraktRecord, TraktTokenResponse } from './types'

const API_BASE = 'https://api.trakt.tv'
const AUTH_BASE = 'https://auth.trakt.tv'
const PAGE_LIMIT = 100

export class TraktApiError extends Error {
  constructor(readonly status: number, message = 'Trakt API request failed') {
    super(message)
    this.name = 'TraktApiError'
  }
}

interface TraktClientOptions {
  clientId: string
  redirectUri: string
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseToken(value: unknown): TraktTokenResponse {
  if (!isRecord(value) || typeof value.access_token !== 'string' ||
      typeof value.refresh_token !== 'string' || !Number.isFinite(value.expires_in) ||
      !Number.isFinite(value.created_at)) {
    throw new TraktApiError(502, 'Trakt returned an invalid authorization response')
  }
  return value as unknown as TraktTokenResponse
}

export function createTraktClient(options: TraktClientOptions): TraktApiClient {
  const request = options.fetchImpl ?? fetch

  async function sendJson(url: string, init: RequestInit = {}): Promise<unknown> {
    let response: Response
    try {
      response = await request(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(15_000),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Traktio/0.1.0',
          'trakt-api-key': options.clientId,
          'trakt-api-version': '2',
          ...init.headers,
        },
      })
    } catch {
      throw new TraktApiError(502, 'Could not reach Trakt')
    }
    if (!response.ok) {
      throw new TraktApiError(response.status)
    }
    if (response.status === 204) return null
    return response.json().catch(() => {
      throw new TraktApiError(502, 'Trakt returned invalid JSON')
    })
  }

  async function tokenRequest(body: Record<string, string>): Promise<TraktTokenResponse> {
    return parseToken(await sendJson(`${AUTH_BASE}/oauth/token`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        client_id: options.clientId,
        redirect_uri: options.redirectUri,
      }),
    }))
  }

  async function getPages(path: string, accessToken: string, startAt?: string): Promise<TraktRecord[]> {
    const all: TraktRecord[] = []
    for (let page = 1; ; page += 1) {
      const query = new URLSearchParams({ limit: String(PAGE_LIMIT), page: String(page) })
      if (startAt) query.set('start_at', startAt)
      const result = await sendJson(`${API_BASE}${path}?${query}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (result === null) return all
      if (!Array.isArray(result) || !result.every(isRecord)) {
        throw new TraktApiError(502, 'Trakt returned invalid sync data')
      }
      all.push(...result)
      if (result.length < PAGE_LIMIT) return all
    }
  }

  return {
    authorizeUrl(state, codeChallenge) {
      const url = new URL('/oauth/authorize', AUTH_BASE)
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('client_id', options.clientId)
      url.searchParams.set('redirect_uri', options.redirectUri)
      url.searchParams.set('state', state)
      url.searchParams.set('code_challenge', codeChallenge)
      url.searchParams.set('code_challenge_method', 'S256')
      return url.toString()
    },
    exchangeCode: (code, codeVerifier) => tokenRequest({ grant_type: 'authorization_code', code, code_verifier: codeVerifier }),
    async refreshToken(refreshToken) {
      try {
        return await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken })
      } catch (error) {
        if (error instanceof TraktApiError && error.status === 400) {
          throw new TraktApiError(401, 'Trakt authorization expired. Reconnect your account.')
        }
        throw error
      }
    },
    async revokeToken(accessToken) {
      await sendJson(`${AUTH_BASE}/oauth/revoke`, {
        method: 'POST',
        body: JSON.stringify({
          token: accessToken,
          client_id: options.clientId,
        }),
      })
    },
    async getUsername(accessToken) {
      const result = await sendJson(`${API_BASE}/users/settings`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const user = isRecord(result) && isRecord(result.user) ? result.user : null
      return user && typeof user.username === 'string' ? user.username : 'Trakt user'
    },
    async getHistory(accessToken, startAt) {
      const [movies, episodes] = await Promise.all([
        getPages('/sync/history/movies', accessToken, startAt),
        getPages('/sync/history/episodes', accessToken, startAt),
      ])
      return { movies, episodes }
    },
    async getPlayback(accessToken, startAt) {
      const [movies, episodes] = await Promise.all([
        getPages('/sync/playback/movies', accessToken, startAt),
        getPages('/sync/playback/episodes', accessToken, startAt),
      ])
      return { movies, episodes }
    },
  }
}
