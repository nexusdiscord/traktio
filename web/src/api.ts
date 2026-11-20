export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export class UnauthorizedError extends ApiError {
  constructor() {
    super('Sesi tidak ditemukan atau sudah berakhir.', 401)
    this.name = 'UnauthorizedError'
  }
}

export interface MeResponse {
  createdAt: string
  installUrl: string
  tokenPreview: string
}

export interface TokenResponse {
  token: string
  installUrl: string
  dashboardUrl: string
}

export interface HistoryItem {
  metaId: string
  type: 'movie' | 'series'
  name: string
  poster: string | null
  season: number | null
  episode: number | null
  episodeTitle: string | null
  positionMs: number
  durationMs: number
  progress: number
  state: 'in_progress' | 'watched'
  updatedAt: string
  day: string
}

export interface HistoryResponse {
  today: string
  items: HistoryItem[]
}

export interface ItemResponse {
  item: {
    metaId: string
    type: 'movie' | 'series'
    name: string
    poster: string | null
    background: string | null
    releaseInfo: string | null
    state?: 'in_progress' | 'watched'
    updatedAt?: string
  }
  episodes: Array<{
    videoId: string
    season: number | null
    episode: number | null
    title: string | null
    positionMs: number
    durationMs: number
    state: 'in_progress' | 'watched'
    updatedAt: string
  }>
}

async function jsonRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
  const body = await response.json().catch(() => ({}))

  if (response.status === 401) {
    throw new UnauthorizedError()
  }
  if (!response.ok) {
    throw new ApiError(body.error ?? 'Terjadi kesalahan. Coba lagi.', response.status)
  }
  return body as T
}

export const api = {
  getMe: () => jsonRequest<MeResponse>('/api/me'),
  createToken: (newToken = false) =>
    jsonRequest<TokenResponse>(`/api/tokens${newToken ? '?new=1' : ''}`, { method: 'POST' }),
  loginWithToken: (token: string) =>
    jsonRequest<TokenResponse>('/api/tokens', { method: 'POST', body: JSON.stringify({ token }) }),
  revealToken: () => jsonRequest<{ token: string }>('/api/token/reveal', { method: 'POST' }),
  getHistory: (filter: 'continue' | 'recent' = 'continue') =>
    jsonRequest<HistoryResponse>(`/api/history?filter=${encodeURIComponent(filter)}`),
  getItem: (type: 'movie' | 'series', id: string) =>
    jsonRequest<ItemResponse>(`/api/items/${encodeURIComponent(type)}/${encodeURIComponent(id)}`),
  logout: () => jsonRequest<{ success: boolean }>('/api/logout', { method: 'POST' }),
}
