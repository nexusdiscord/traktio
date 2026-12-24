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
    super('Your session is missing or has expired.', 401)
    this.name = 'UnauthorizedError'
  }
}

export class PasswordRequiredError extends ApiError {
  constructor() {
    super('This dashboard is locked. Enter your password to continue.', 403)
    this.name = 'PasswordRequiredError'
  }
}

export type StatsPeriod = 'all' | 'year' | 'month'

export interface WatchStats {
  period: StatsPeriod
  totals: {
    titles: number
    movies: number
    series: number
    episodes: number
    inProgress: number
  }
  watchTime: {
    minutes: number
    knownTitles: number
    estimatedTitles: number
  }
  topGenres: Array<{ name: string; count: number; share: number }>
  decades: Array<{ decade: string; count: number }>
  releaseYears: {
    oldest: number | null
    newest: number | null
    average: number | null
  }
  ratings: {
    average: number | null
    ratedCount: number
    top: Array<{
      metaId: string
      type: 'movie' | 'series'
      name: string
      poster: string | null
      year: number | null
      rating: number
    }>
  }
  activity: {
    currentStreak: number
    longestStreak: number
    busiestMonth: { month: string; count: number } | null
    busiestWeekday: { weekday: string; count: number } | null
    busiestYear: { year: string; count: number } | null
    busiestDate: { date: string; count: number } | null
    mostWatchedMonth: { month: string; count: number } | null
    busiestHour: { hour: number; count: number } | null
    thisMonth: number
  }
  completion: {
    completed: number
    inProgress: number
    rate: number | null
    watchlist: number
    catalogs: number
  }
  topActors: Array<{ tmdbId: number | null; name: string; count: number }>
  topDirectors: Array<{ tmdbId: number | null; name: string; count: number }>
  topCreators: Array<{ tmdbId: number | null; name: string; count: number }>
  weekdayActivity: Array<{ weekday: string; count: number }>
}

export interface SessionResponse {
  public: boolean
  passwordRequired: boolean
  unlocked: boolean
  ownerUnlocked: boolean
  addonConfigured: boolean
}

export interface TraktStatusResponse {
  available: boolean
  callbackUrl: string
  autoSyncEnabled: boolean
  connected: boolean
  username: string | null
  lastAttemptAt: string | null
  lastSyncedAt: string | null
  lastError: string | null
  importedCount: number
  updatedCount: number
  unchangedCount: number
  skippedCount: number
}

export interface TraktSyncResult {
  imported: number
  updated: number
  unchanged: number
  skipped: number
}

export interface TmdbSettingsResponse {
  configured: boolean
  source: 'settings' | 'environment' | null
}

export interface MdblistSettingsResponse {
  configured: boolean
  source: 'settings' | 'environment' | null
}

export interface InstallResponse {
  installUrl: string
}

export interface HistoryItem {
  metaId: string
  type: 'movie' | 'series'
  completed?: boolean
  name: string
  poster: string | null
  background: string | null
  rating: number | null
  episodeStillUrl: string | null
  episodeRating: number | null
  nextEpisode?: NextEpisode | null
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
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export interface NextEpisode {
  season: number
  episode: number
  title: string | null
  airDate: string
  stillUrl: string | null
}

export interface ItemPerson {
  tmdbId: number | null
  name: string
  profileUrl: string | null
}

export interface ItemCastMember extends ItemPerson {
  character: string | null
}

export interface PersonCredit {
  tmdbId: number
  mediaType: 'movie' | 'series'
  title: string
  year: string | null
  character: string | null
  posterUrl: string | null
  rating: number | null
  watched?: boolean
}

export interface PersonInfo {
  id: number
  name: string
  profileUrl: string | null
  biography: string | null
  birthday: string | null
  placeOfBirth: string | null
  credits: PersonCredit[]
}

export interface PersonResponse {
  person: PersonInfo
}

export interface CompanyCredit {
  tmdbId: number
  mediaType: 'movie' | 'series'
  title: string
  year: string | null
  posterUrl: string | null
  rating: number | null
  watched?: boolean
}

export interface CompanyInfo {
  id: number
  name: string
  logoUrl: string | null
  description: string | null
  headquarters: string | null
  originCountry: string | null
  homepage: string | null
  credits: CompanyCredit[]
}

export interface CompanyResponse {
  company: CompanyInfo
}

export interface ResolvedTitle {
  type: 'movie' | 'series'
  id: string
}

export interface ResolveTitleResponse {
  title: ResolvedTitle
}

export interface ItemProductionCompany {
  tmdbId: number | null
  name: string
  logoUrl: string | null
}

export type SeriesStatus =
  | 'ongoing'
  | 'in_production'
  | 'planned'
  | 'pilot'
  | 'ended'
  | 'discontinued'
  | 'post_production'

export interface CalendarSeries {
  metaId: string
  name: string
  poster: string | null
  background: string | null
  status: SeriesStatus | null
  nextEpisode: NextEpisode | null
  watchedEpisodes: number
  completed: boolean
  releaseYear: number | null
  nextEpisodeWatched: boolean
}

export interface CalendarEpisode {
  date: string
  metaId: string
  seriesName: string
  poster: string | null
  season: number
  episode: number
  title: string | null
  stillUrl: string | null
}

export interface CalendarResponse {
  today: string
  month: string
  series: CalendarSeries[]
  episodes: CalendarEpisode[]
}

export interface WatchlistItem {
  metaId: string
  type: 'movie' | 'series'
  name: string
  poster: string | null
  background: string | null
  releaseInfo: string | null
  addedAt: string
  watched?: boolean
}

export interface WatchlistResponse {
  items: WatchlistItem[]
}

export interface SearchTitleResult {
  kind: 'title'
  type: 'movie' | 'series'
  tmdbId: number
  title: string
  year: string | null
  posterUrl: string | null
  rating: number | null
  watched?: boolean
}

export interface SimilarTitle {
  tmdbId: number
  mediaType: 'movie' | 'series'
  title: string
  year: string | null
  posterUrl: string | null
  rating: number | null
  watched?: boolean
}

export interface TitleTrailer {
  key: string
  name: string
  type: string
}

export interface CustomCatalog {
  id: number
  tokenId: number
  name: string
  type: 'movie' | 'series'
  enabled: boolean
  position: number
  createdAt: string
  updatedAt: string
  itemCount: number
  contains?: boolean
}

export interface CustomCatalogItem {
  metaId: string
  name: string
  poster: string | null
  releaseInfo: string | null
  type: 'movie' | 'series'
}

export interface SearchPersonResult {  kind: 'person'
  tmdbId: number
  name: string
  profileUrl: string | null
  department: string | null
}

export type SearchResult = SearchTitleResult | SearchPersonResult

export interface SearchResponse {
  query: string
  page: number
  totalPages: number
  totalResults: number
  results: SearchResult[]
}

export interface ItemDetails {
  overview: string | null
  genres: string[]
  runtime: number | null
  releaseDate: string | null
  digitalReleaseDate?: string
  directors: ItemPerson[]
  creators?: ItemPerson[]
  cast: ItemCastMember[]
  productionCompanies: ItemProductionCompany[]
  productionCountries: string[]
  status?: SeriesStatus | null
}

export interface ItemScores {
  imdb?: number | null
  tmdb?: number | null
  rottenTomatoes?: number | null
  metacritic?: number | null
  trakt?: number | null
  letterboxd?: number | null
}

export interface ItemResponse {
  item: {
    metaId: string
    type: 'movie' | 'series'
    name: string
    poster: string | null
    background: string | null
    releaseInfo: string | null
    rating: number | null
    scores?: ItemScores | null
    details?: ItemDetails | null
    nextEpisode?: NextEpisode | null
    watchlisted: boolean
    watched: boolean
    completed?: boolean
    following?: boolean
    state?: 'in_progress' | 'watched'
    updatedAt?: string
  }
  episodes: Array<{
    videoId: string
    season: number | null
    episode: number | null
    title: string | null
    overview?: string | null
    stillUrl?: string | null
    airDate?: string | null
    rating: number | null
    positionMs: number
    durationMs: number
    progress?: number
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

  if (response.status === 403 && body.gate === 'password') {
    throw new PasswordRequiredError()
  }
  if (response.status === 401) {
    throw new UnauthorizedError()
  }
  if (!response.ok) {
    throw new ApiError(body.error ?? 'Something went wrong. Please try again.', response.status)
  }
  return body as T
}

export const api = {
  getSession: () => jsonRequest<SessionResponse>('/api/session'),
  getTmdbSettings: () => jsonRequest<TmdbSettingsResponse>('/api/settings/tmdb'),
  saveTmdbKey: (apiKey: string) =>
    jsonRequest<TmdbSettingsResponse>('/api/settings/tmdb', {
      method: 'PUT',
      body: JSON.stringify({ apiKey }),
    }),
  removeTmdbKey: () =>
    jsonRequest<TmdbSettingsResponse>('/api/settings/tmdb', { method: 'DELETE' }),
  getMdblistSettings: () => jsonRequest<MdblistSettingsResponse>('/api/settings/mdblist'),
  saveMdblistKey: (apiKey: string) =>
    jsonRequest<MdblistSettingsResponse>('/api/settings/mdblist', {
      method: 'PUT',
      body: JSON.stringify({ apiKey }),
    }),
  removeMdblistKey: () =>
    jsonRequest<MdblistSettingsResponse>('/api/settings/mdblist', { method: 'DELETE' }),
  resetAllData: (confirmation: string) =>
    jsonRequest<{ reset: boolean }>('/api/settings/reset', {
      method: 'POST',
      body: JSON.stringify({ confirmation }),
    }),
  getTraktStatus: () => jsonRequest<TraktStatusResponse>('/api/trakt/status'),
  syncTrakt: () => jsonRequest<{ result: TraktSyncResult }>('/api/trakt/sync', { method: 'POST' }),
  setTraktAutoSync: (enabled: boolean) =>
    jsonRequest<{ autoSyncEnabled: boolean }>('/api/trakt/auto-sync', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
  disconnectTrakt: () => jsonRequest<{ connected: boolean }>('/api/trakt/disconnect', { method: 'POST' }),
  generateInstallUrl: () =>
    jsonRequest<InstallResponse>('/api/install', { method: 'POST' }),
  getInstallUrl: () =>
    jsonRequest<{ installUrl: string | null }>('/api/install'),
  unlock: (password: string) =>
    jsonRequest<{ unlocked: boolean }>('/api/session/unlock', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () =>
    jsonRequest<{ unlocked: boolean }>('/api/session/logout', { method: 'POST' }),
  getHistory: (filter: 'continue' | 'recent' = 'continue', page?: number, limit?: number) => {
    const params = new URLSearchParams({ filter })
    if (page !== undefined) params.set('page', String(page))
    if (limit !== undefined) params.set('limit', String(limit))
    return jsonRequest<HistoryResponse>(`/api/history?${params.toString()}`)
  },
  getCalendar: (month?: string) => {
    const query = month ? `?month=${encodeURIComponent(month)}` : ''
    return jsonRequest<CalendarResponse>(`/api/calendar${query}`)
  },
  getWatchlist: () => jsonRequest<WatchlistResponse>('/api/watchlist'),
  search: (query: string, page = 1, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q: query, page: String(page) })
    return jsonRequest<SearchResponse>(`/api/search?${params.toString()}`, { signal })
  },
  addToWatchlist: (type: 'movie' | 'series', id: string) =>
    jsonRequest<{ watchlisted: boolean }>(
      `/api/watchlist/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
      { method: 'PUT' },
    ),
  removeFromWatchlist: (type: 'movie' | 'series', id: string) =>
    jsonRequest<{ watchlisted: boolean }>(
      `/api/watchlist/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  getItem: (type: 'movie' | 'series', id: string) =>
    jsonRequest<ItemResponse>(`/api/items/${encodeURIComponent(type)}/${encodeURIComponent(id)}`),
  getSimilar: (type: 'movie' | 'series', id: string) =>
    jsonRequest<{ results: SimilarTitle[] }>(`/api/items/${type}/${encodeURIComponent(id)}/similar`),
  getTrailers: (type: 'movie' | 'series', id: string) =>
    jsonRequest<{ trailers: TitleTrailer[] }>(`/api/items/${type}/${encodeURIComponent(id)}/trailers`),
  markWatched: (type: 'movie' | 'series', id: string, watched: boolean, videoIds?: string[]) =>
    jsonRequest<{ watched: boolean }>(`/api/items/${type}/${encodeURIComponent(id)}/watched`, {
      method: 'PUT',
      body: JSON.stringify(videoIds && videoIds.length > 0 ? { watched, videoIds } : { watched }),
    }),
  setSeriesFollow: (id: string, following: boolean) =>
    jsonRequest<{ following: boolean }>(`/api/items/series/${encodeURIComponent(id)}/follow`, {
      method: 'PUT',
      body: JSON.stringify({ following }),
    }),
  dismissContinue: (metaId: string) =>
    jsonRequest<{ dismissed: boolean }>(`/api/history/continue/${encodeURIComponent(metaId)}`, {
      method: 'DELETE',
    }),
  getCatalogs: (type?: 'movie' | 'series', metaId?: string) => {
    const params = new URLSearchParams()
    if (type) params.set('type', type)
    if (metaId) params.set('metaId', metaId)
    const query = params.toString()
    return jsonRequest<{
      catalogs: CustomCatalog[]
      watchlistPosition: number
      watchlistEnabled: boolean
      watchlisted?: boolean
    }>(`/api/catalogs${query ? `?${query}` : ''}`)
  },
  getStats: (period: StatsPeriod = 'all') =>
    jsonRequest<WatchStats>(`/api/stats?period=${period}`),
  setWatchlistEnabled: (enabled: boolean) =>
    jsonRequest<{ enabled: boolean }>('/api/watchlist', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  createCatalog: (name: string, type: 'movie' | 'series') =>
    jsonRequest<{ catalog: CustomCatalog }>('/api/catalogs', {
      method: 'POST',
      body: JSON.stringify({ name, type }),
    }),
  renameCatalog: (id: number, name: string) =>
    jsonRequest<{ catalog: CustomCatalog }>(`/api/catalogs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  updateCatalog: (id: number, patch: { name?: string; enabled?: boolean }) =>
    jsonRequest<{ catalog: CustomCatalog }>(`/api/catalogs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  reorderCatalogs: (ids: number[]) =>
    jsonRequest<{ catalogs: CustomCatalog[]; watchlistPosition: number; watchlistEnabled: boolean }>(
      '/api/catalogs/reorder',
      {
        method: 'POST',
        body: JSON.stringify({ ids }),
      },
    ),
  importCatalog: (id: number, url: string) =>
    jsonRequest<{ imported: number; skipped: number }>(`/api/catalogs/${id}/import`, {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  deleteCatalog: (id: number) =>
    jsonRequest<{ deleted: boolean }>(`/api/catalogs/${id}`, { method: 'DELETE' }),
  getCatalogItems: (id: number) =>
    jsonRequest<{ items: CustomCatalogItem[] }>(`/api/catalogs/${id}/items`),
  addCatalogItem: (id: number, metaId: string) =>
    jsonRequest<{ added: boolean }>(`/api/catalogs/${id}/items`, {
      method: 'POST',
      body: JSON.stringify({ metaId }),
    }),
  removeCatalogItem: (id: number, metaId: string) =>
    jsonRequest<{ removed: boolean }>(`/api/catalogs/${id}/items/${encodeURIComponent(metaId)}`, {
      method: 'DELETE',
    }),
  getPerson: (id: number) =>
    jsonRequest<PersonResponse>(`/api/people/${id}`),
  getCompany: (id: number) =>
    jsonRequest<CompanyResponse>(`/api/companies/${id}`),
  resolveCredit: (type: 'movie' | 'series', tmdbId: number) =>
    jsonRequest<ResolveTitleResponse>(`/api/credits/${type}/${tmdbId}`),
}
