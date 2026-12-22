import type { Logger } from '../logger'
import type {
  CompanyInfo,
  MediaType,
  MetaCastMember,
  MetaDetails,
  MetaInfo,
  MetaPerson,
  MetaProductionCompany,
  MetaVideo,
  NextEpisode,
  PersonCredit,
  PersonInfo,
  SearchResult,
  SearchResults,
  SeriesStatus,
  TitleCredit,
  TitleTrailer,
} from './types'

const IMDB_ID = /^tt\d+$/
const TMDB_API = 'https://api.themoviedb.org/3'
const TMDB_IMAGE = 'https://image.tmdb.org/t/p'
const REQUEST_TIMEOUT_MS = 8_000
const SEASON_CONCURRENCY = 4

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function integer(value: unknown, minimum = 0): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
    ? value
    : null
}

function validAirDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? value
    : null
}

function imageUrl(value: unknown, size: 'w185' | 'w500' | 'w780' | 'w1280' = 'w780'): string | null {
  if (typeof value !== 'string' || !/^\/[A-Za-z0-9._/-]+$/.test(value)) return null
  return `${TMDB_IMAGE}/${size}${value}`
}

function rating(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10) return null
  return Math.round(value * 10) / 10
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
}

function httpUrl(value: unknown): string | null {
  const text = nonEmptyString(value)
  if (!text) return null
  try {
    const url = new URL(text)
    return url.protocol === 'http:' || url.protocol === 'https:' ? text : null
  } catch {
    return null
  }
}

function stringNames(value: unknown, max = 10): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const entry of value) {
    const name = typeof entry === 'string'
      ? entry.trim()
      : isRecord(entry) ? nonEmptyString(entry.name) : null
    if (!name || seen.has(name)) continue
    seen.add(name)
    result.push(name)
    if (result.length >= max) break
  }
  return result
}

function castMembers(credits: unknown): MetaCastMember[] {
  if (!isRecord(credits) || !Array.isArray(credits.cast)) return []
  const result: MetaCastMember[] = []
  for (const entry of credits.cast) {
    if (!isRecord(entry)) continue
    const name = nonEmptyString(entry.name)
    if (!name) continue
    result.push({
      tmdbId: positiveInteger(entry.id),
      name,
      character: nonEmptyString(entry.character),
      profileUrl: imageUrl(entry.profile_path, 'w185'),
    })
    if (result.length >= 12) break
  }
  return result
}

function productionCompanies(value: unknown): MetaProductionCompany[] {
  if (!Array.isArray(value)) return []
  const result: MetaProductionCompany[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const name = nonEmptyString(entry.name)
    if (!name) continue
    result.push({
      tmdbId: positiveInteger(entry.id),
      name,
      logoUrl: imageUrl(entry.logo_path, 'w185'),
    })
    if (result.length >= 10) break
  }
  return result
}

function personEntry(entry: unknown): MetaPerson | null {
  if (typeof entry === 'string') {
    const name = entry.trim()
    return name ? { tmdbId: null, name, profileUrl: null } : null
  }
  if (!isRecord(entry)) return null
  const name = nonEmptyString(entry.name)
  if (!name) return null
  return {
    tmdbId: positiveInteger(entry.id),
    name,
    profileUrl: imageUrl(entry.profile_path, 'w185'),
  }
}

function personList(value: unknown, max = 10): MetaPerson[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: MetaPerson[] = []
  for (const entry of value) {
    const person = personEntry(entry)
    if (!person || seen.has(person.name)) continue
    seen.add(person.name)
    result.push(person)
    if (result.length >= max) break
  }
  return result
}

function movieDirectors(credits: unknown): MetaPerson[] {
  if (!isRecord(credits) || !Array.isArray(credits.crew)) return []
  return peopleByJob(credits.crew, 'Director')
}

function movieCreators(credits: unknown): MetaPerson[] {
  if (!isRecord(credits) || !Array.isArray(credits.crew)) return []
  return peopleByJob(credits.crew, 'Creator')
}

function mergePeople(lists: MetaPerson[][]): MetaPerson[] {
  const seen = new Set<string>()
  const result: MetaPerson[] = []
  for (const list of lists) {
    for (const person of list) {
      if (seen.has(person.name)) continue
      seen.add(person.name)
      result.push(person)
      if (result.length >= 10) return result
    }
  }
  return result
}

function peopleByJob(crew: unknown, job: string): MetaPerson[] {
  if (!Array.isArray(crew)) return []
  const seen = new Set<string>()
  const result: MetaPerson[] = []
  for (const entry of crew) {
    if (!isRecord(entry) || entry.job !== job) continue
    const person = personEntry(entry)
    if (!person || seen.has(person.name)) continue
    seen.add(person.name)
    result.push(person)
    if (result.length >= 10) break
  }
  return result
}

function seriesStatus(value: unknown): SeriesStatus | null {
  switch (nonEmptyString(value)?.toLowerCase()) {
    case 'returning series': return 'ongoing'
    case 'in production': return 'in_production'
    case 'post production': return 'post_production'
    case 'planned': return 'planned'
    case 'pilot': return 'pilot'
    case 'ended': return 'ended'
    case 'canceled':
    case 'cancelled': return 'discontinued'
    default: return null
  }
}

function releaseDateValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return validAirDate(value.slice(0, 10))
}

function extractDigitalReleaseDate(value: unknown): string | null {
  if (!isRecord(value) || !Array.isArray(value.results)) return null
  let earliestUs: string | null = null
  let earliestAny: string | null = null
  for (const country of value.results) {
    if (!isRecord(country) || !Array.isArray(country.release_dates)) continue
    const isUs = typeof country.iso_3166_1 === 'string' && country.iso_3166_1.toUpperCase() === 'US'
    for (const release of country.release_dates) {
      if (!isRecord(release) || release.type !== 4) continue
      const date = releaseDateValue(release.release_date)
      if (date === null) continue
      if (earliestAny === null || date < earliestAny) earliestAny = date
      if (isUs && (earliestUs === null || date < earliestUs)) earliestUs = date
    }
  }
  return earliestUs ?? earliestAny
}

function mapMetaDetails(
  details: Record<string, unknown>,
  type: MediaType,
  episodeDirectors: MetaPerson[] = [],
): MetaDetails | null {
  const credits = details.credits
  const runtime = type === 'movie'
    ? positiveInteger(details.runtime)
    : Array.isArray(details.episode_run_time) ? positiveInteger(details.episode_run_time[0]) : null
  const status = type === 'series' ? seriesStatus(details.status) : null
  const digitalReleaseDate = type === 'movie' ? extractDigitalReleaseDate(details.release_dates) : null
  const directors = mergePeople([movieDirectors(credits), episodeDirectors])
  const creators = type === 'movie'
    ? movieCreators(credits)
    : mergePeople([personList(details.created_by), movieCreators(credits)])
  const mapped: MetaDetails = {
    overview: nonEmptyString(details.overview),
    genres: stringNames(details.genres),
    runtime,
    releaseDate: validAirDate(type === 'movie' ? details.release_date : details.first_air_date),
    ...(digitalReleaseDate !== null ? { digitalReleaseDate } : {}),
    directors,
    creators,
    cast: castMembers(credits),
    productionCompanies: productionCompanies(details.production_companies),
    productionCountries: stringNames(details.production_countries),
    ...(status !== null ? { status } : {}),
  }
  const hasDetails = mapped.overview !== null ||
    mapped.genres.length > 0 ||
    mapped.runtime !== null ||
    mapped.releaseDate !== null ||
    mapped.digitalReleaseDate !== undefined ||
    mapped.directors.length > 0 ||
    (mapped.creators?.length ?? 0) > 0 ||
    mapped.cast.length > 0 ||
    mapped.productionCompanies.length > 0 ||
    mapped.productionCountries.length > 0 ||
    status !== null
  return hasDetails ? mapped : null
}

function nextEpisode(value: unknown): NextEpisode | null {
  if (!isRecord(value)) return null
  const season = integer(value.season_number)
  const episode = integer(value.episode_number, 1)
  const airDate = validAirDate(value.air_date)
  if (season === null || episode === null || !airDate) return null
  return {
    season,
    episode,
    title: typeof value.name === 'string' ? value.name : null,
    airDate,
    stillUrl: imageUrl(value.still_path),
  }
}

function apiUrl(path: string, apiKey: string): URL {
  const url = new URL(`${TMDB_API}${path}`)
  url.searchParams.set('api_key', apiKey)
  url.searchParams.set('language', 'en-US')
  return url
}

interface FetchJsonResult {
  data: unknown | null
  permanentFailure: boolean
}

function isPermanentFailureStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

async function fetchJson(
  url: URL,
  signal: AbortSignal,
  metaId: string,
  logger?: Logger,
): Promise<FetchJsonResult> {
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) {
      logger?.warn('TMDB metadata lookup failed', { metaId, status: response.status, path: url.pathname })
      return { data: null, permanentFailure: isPermanentFailureStatus(response.status) }
    }
    return { data: await response.json() as unknown, permanentFailure: false }
  } catch {
    logger?.warn('TMDB metadata lookup failed', {
      metaId,
      reason: signal.aborted ? 'aborted' : 'network or invalid response',
    })
    return { data: null, permanentFailure: false }
  }
}

function getSeasonNumbers(videos: MetaVideo[] | null, tmdbSeasons: unknown): number[] {
  const seasons = new Set((videos ?? [])
    .map((video) => video.season)
    .filter((season): season is number => season !== null && Number.isSafeInteger(season) && season >= 0))
  if (Array.isArray(tmdbSeasons)) {
    for (const season of tmdbSeasons) {
      if (!isRecord(season)) continue
      const seasonNumber = integer(season.season_number)
      if (seasonNumber !== null) seasons.add(seasonNumber)
    }
  }
  return [...seasons].sort((a, b) => a - b)
}

export async function enrichSeriesWithTmdb(
  meta: MetaInfo,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<MetaInfo> {
  if (meta.type !== 'series' || !IMDB_ID.test(meta.metaId) || !apiKey.trim() || signal.aborted) {
    return meta
  }

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const findUrl = apiUrl(`/find/${encodeURIComponent(meta.metaId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const lookupResult = await fetchJson(
      findUrl,
      controller.signal,
      meta.metaId,
      logger,
    )
    const lookup = lookupResult.data
    if (!isRecord(lookup) || !Array.isArray(lookup.tv_results)) {
      return lookupResult.permanentFailure
        ? { ...meta, tmdbCheckedAt: new Date().toISOString() }
        : meta
    }
    const tvId = isRecord(lookup.tv_results[0]) ? integer(lookup.tv_results[0].id, 1) : null
    if (tvId === null) return { ...meta, tmdbCheckedAt: new Date().toISOString() }

    const detailsResult = await fetchJson(
      apiUrl(`/tv/${tvId}?append_to_response=credits`, apiKey),
      controller.signal,
      meta.metaId,
      logger,
    )
    const details = detailsResult.data
    if (!isRecord(details)) {
      return detailsResult.permanentFailure
        ? { ...meta, tmdbCheckedAt: new Date().toISOString() }
        : meta
    }

    const tmdbVideosByEpisode = new Map<string, MetaVideo>()
    const episodeDirectors: MetaPerson[] = []
    const seasons = getSeasonNumbers(meta.videos, details.seasons)
    let nextSeason = 0
    const loadSeason = async () => {
      while (nextSeason < seasons.length) {
        const season = seasons[nextSeason++]
        const seasonResult = await fetchJson(
          apiUrl(`/tv/${tvId}/season/${season}`, apiKey),
          controller.signal,
          meta.metaId,
          logger,
        )
        const seasonBody = seasonResult.data
        if (!isRecord(seasonBody) || !Array.isArray(seasonBody.episodes)) continue
        for (const entry of seasonBody.episodes) {
          if (!isRecord(entry)) continue
          const entrySeason = integer(entry.season_number)
          const episode = integer(entry.episode_number, 1)
          if (entrySeason === null || episode === null) continue
          episodeDirectors.push(...peopleByJob(entry.crew, 'Director'))
          const airDate = validAirDate(entry.air_date)
          const stillUrl = imageUrl(entry.still_path)
          const episodeRating = rating(entry.vote_average)
          const overview = nonEmptyString(entry.overview)
          tmdbVideosByEpisode.set(`${entrySeason}:${episode}`, {
            id: `${meta.metaId}:${entrySeason}:${episode}`,
            title: typeof entry.name === 'string' ? entry.name : `Episode ${episode}`,
            season: entrySeason,
            episode,
            ...(airDate ? { airDate } : {}),
            ...(stillUrl ? { stillUrl } : {}),
            ...(episodeRating !== null ? { rating: episodeRating } : {}),
            ...(overview ? { overview } : {}),
          })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(SEASON_CONCURRENCY, seasons.length) }, loadSeason))

    const videos = [...(meta.videos ?? [])]
    const videoIndexByEpisode = new Map<string, number>()
    videos.forEach((video, index) => {
      if (video.season !== null && video.episode !== null) {
        videoIndexByEpisode.set(`${video.season}:${video.episode}`, index)
      }
    })
    for (const [episodeKey, tmdbVideo] of tmdbVideosByEpisode) {
      const existingIndex = videoIndexByEpisode.get(episodeKey)
      if (existingIndex === undefined) {
        videoIndexByEpisode.set(episodeKey, videos.length)
        videos.push(tmdbVideo)
      } else {
        const existing = videos[existingIndex]
        if ((!existing.airDate && tmdbVideo.airDate)
          || (!existing.stillUrl && tmdbVideo.stillUrl)
          || (existing.rating == null && tmdbVideo.rating != null)
          || (!existing.overview && tmdbVideo.overview)) {
          videos[existingIndex] = {
            ...existing,
            ...(!existing.airDate && tmdbVideo.airDate ? { airDate: tmdbVideo.airDate } : {}),
            ...(!existing.stillUrl && tmdbVideo.stillUrl ? { stillUrl: tmdbVideo.stillUrl } : {}),
            ...(existing.rating == null && tmdbVideo.rating != null ? { rating: tmdbVideo.rating } : {}),
            ...(!existing.overview && tmdbVideo.overview ? { overview: tmdbVideo.overview } : {}),
          }
        }
      }
    }

    const seriesRating = rating(details.vote_average)
    const seriesScores = seriesRating !== null ? { ...(meta.scores ?? {}), tmdb: seriesRating } : meta.scores
    const seriesDetails = mapMetaDetails(details, 'series', episodeDirectors)
    return {
      ...meta,
      tmdbId: tvId,
      videos: videos.length > 0 ? videos : null,
      nextEpisode: nextEpisode(details.next_episode_to_air),
      ...(seriesRating !== null ? { rating: seriesRating } : {}),
      ...(seriesScores ? { scores: seriesScores } : {}),
      ...(seriesDetails !== null ? { details: seriesDetails } : {}),
      tmdbCheckedAt: new Date().toISOString(),
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

interface MappedCredit extends PersonCredit {
  _date: string | null
  _popularity: number
}

function mapCreditEntry(entry: unknown, mediaType: MediaType): MappedCredit | null {
  if (!isRecord(entry)) return null
  const tmdbId = positiveInteger(entry.id)
  if (tmdbId === null) return null
  const title = nonEmptyString(mediaType === 'movie' ? entry.title : entry.name)
  if (!title) return null
  const date = validAirDate(mediaType === 'movie' ? entry.release_date : entry.first_air_date)
  return {
    tmdbId,
    mediaType,
    title,
    year: date ? date.slice(0, 4) : null,
    character: nonEmptyString(entry.character),
    posterUrl: imageUrl(entry.poster_path, 'w500'),
    rating: rating(entry.vote_average),
    _date: date,
    _popularity: typeof entry.popularity === 'number' && Number.isFinite(entry.popularity) ? entry.popularity : 0,
  }
}

function sortCreditEntries(result: MappedCredit[]): MappedCredit[] {
  return result.sort((a, b) => {
    if (a._date !== b._date) {
      if (a._date === null) return 1
      if (b._date === null) return -1
      return b._date.localeCompare(a._date)
    }
    if (a._popularity !== b._popularity) return b._popularity - a._popularity
    return a.title.localeCompare(b.title)
  })
}

function toTitleCredit({
  tmdbId, mediaType, title, year, posterUrl, rating: value,
}: MappedCredit): TitleCredit {
  return { tmdbId, mediaType, title, year, posterUrl, rating: value }
}

const SELF_CHARACTER = /^(self|himself|herself|themselves)\b/i

/** A real role: a named character that is not the person playing themselves. */
export function isActingRole(character: string | null): boolean {
  if (character === null) return false
  const trimmed = character.trim()
  return trimmed.length > 0 && !SELF_CHARACTER.test(trimmed)
}

function personCredits(value: unknown): PersonCredit[] {  if (!isRecord(value)) return []
  const seen = new Set<string>()
  const result: MappedCredit[] = []
  const add = (
    kind: 'cast' | 'crew',
    entries: unknown,
    toRole: (entry: Record<string, unknown>) => string | null | undefined,
  ) => {
    if (!Array.isArray(entries)) return
    for (const entry of entries) {
      if (!isRecord(entry)) continue
      const mediaType: MediaType | null = entry.media_type === 'movie'
        ? 'movie'
        : entry.media_type === 'tv' ? 'series' : null
      if (!mediaType) continue
      const mapped = mapCreditEntry(entry, mediaType)
      if (!mapped) continue
      const role = toRole(entry)
      if (role === undefined) continue
      const character = mapped.character ?? role
      // Cast is deduped per title; crew keeps each role (e.g. Director and Creator on one series).
      const key = kind === 'cast'
        ? `cast:${mediaType}:${mapped.tmdbId}`
        : `crew:${mediaType}:${mapped.tmdbId}:${character}`
      if (seen.has(key)) continue
      seen.add(key)
      result.push({ ...mapped, character })
    }
  }
  add('cast', value.cast, (entry) => isActingRole(nonEmptyString(entry.character)) ? null : undefined)
  add('crew', value.crew, (entry) => {
    const job = nonEmptyString(entry.job)
    return job === 'Director' || job === 'Creator' ? job : undefined
  })
  return sortCreditEntries(result).map((entry) => ({
    ...toTitleCredit(entry),
    character: entry.character,
  }))
}

function companyCredits(movieResults: unknown, tvResults: unknown): TitleCredit[] {
  const seen = new Set<string>()
  const result: MappedCredit[] = []
  const add = (value: unknown, mediaType: MediaType) => {
    if (!Array.isArray(value)) return
    for (const entry of value) {
      const mapped = mapCreditEntry(entry, mediaType)
      if (!mapped) continue
      const key = `${mediaType}:${mapped.tmdbId}`
      if (seen.has(key)) continue
      seen.add(key)
      result.push(mapped)
    }
  }
  add(movieResults, 'movie')
  add(tvResults, 'series')
  return sortCreditEntries(result).map(toTitleCredit)
}

export async function fetchCompanyWithTmdb(
  companyId: number,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<CompanyInfo | null> {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const movieUrl = apiUrl('/discover/movie', apiKey)
    movieUrl.searchParams.set('with_companies', String(companyId))
    movieUrl.searchParams.set('sort_by', 'primary_release_date.desc')
    movieUrl.searchParams.set('include_adult', 'false')
    const tvUrl = apiUrl('/discover/tv', apiKey)
    tvUrl.searchParams.set('with_companies', String(companyId))
    tvUrl.searchParams.set('sort_by', 'first_air_date.desc')
    tvUrl.searchParams.set('include_adult', 'false')

    const metaId = `company:${companyId}`
    const [detailsResult, movieResult, tvResult] = await Promise.all([
      fetchJson(apiUrl(`/company/${companyId}`, apiKey), controller.signal, metaId, logger),
      fetchJson(movieUrl, controller.signal, metaId, logger),
      fetchJson(tvUrl, controller.signal, metaId, logger),
    ])
    const details = detailsResult.data
    if (!isRecord(details)) return null
    const name = nonEmptyString(details.name)
    if (!name) return null
    const movieData = isRecord(movieResult.data) ? movieResult.data : null
    const tvData = isRecord(tvResult.data) ? tvResult.data : null
    return {
      id: positiveInteger(details.id) ?? companyId,
      name,
      logoUrl: imageUrl(details.logo_path, 'w500'),
      description: nonEmptyString(details.description),
      headquarters: nonEmptyString(details.headquarters),
      originCountry: nonEmptyString(details.origin_country),
      homepage: httpUrl(details.homepage),
      credits: companyCredits(movieData?.results, tvData?.results),
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export async function fetchTitleImdbIdWithTmdb(
  mediaType: MediaType,
  tmdbId: number,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<string | null> {
  if ((mediaType !== 'movie' && mediaType !== 'series')
    || !Number.isSafeInteger(tmdbId) || tmdbId <= 0
    || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const segment = mediaType === 'movie' ? 'movie' : 'tv'
    const result = await fetchJson(
      apiUrl(`/${segment}/${tmdbId}/external_ids`, apiKey),
      controller.signal,
      `title:${mediaType}:${tmdbId}`,
      logger,
    )
    const details = result.data
    if (!isRecord(details)) return null
    const imdbId = nonEmptyString(details.imdb_id)
    return imdbId && IMDB_ID.test(imdbId) ? imdbId : null
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

const SIMILAR_LIMIT = 12

export async function fetchTmdbIdByImdbId(
  mediaType: MediaType,
  imdbId: string,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<number | null> {
  if ((mediaType !== 'movie' && mediaType !== 'series')
    || !imdbId.trim()
    || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const findUrl = apiUrl(`/find/${encodeURIComponent(imdbId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const found = await fetchJson(findUrl, controller.signal, imdbId, logger)
    if (!isRecord(found.data)) return null
    const matches = mediaType === 'movie' ? found.data.movie_results : found.data.tv_results
    const first = Array.isArray(matches) ? matches[0] : null
    return isRecord(first) ? positiveInteger(first.id) : null
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export async function fetchTitleRecommendationsWithTmdb(
  mediaType: MediaType,
  imdbId: string,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<TitleCredit[] | null> {
  if ((mediaType !== 'movie' && mediaType !== 'series')
    || !imdbId.trim()
    || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const segment = mediaType === 'movie' ? 'movie' : 'tv'
    const findUrl = apiUrl(`/find/${encodeURIComponent(imdbId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const found = await fetchJson(findUrl, controller.signal, imdbId, logger)
    if (!isRecord(found.data)) return null

    const matches = mediaType === 'movie' ? found.data.movie_results : found.data.tv_results
    const first = Array.isArray(matches) ? matches[0] : null
    const tmdbId = isRecord(first) ? positiveInteger(first.id) : null
    if (tmdbId === null) return []

    const result = await fetchJson(
      apiUrl(`/${segment}/${tmdbId}/recommendations`, apiKey),
      controller.signal,
      `${mediaType}:${tmdbId}:similar`,
      logger,
    )
    if (!isRecord(result.data) || !Array.isArray(result.data.results)) return null

    const seen = new Set<string>()
    const titles: TitleCredit[] = []
    for (const entry of result.data.results) {
      const mapped = mapCreditEntry(entry, mediaType)
      if (!mapped) continue
      const key = `${mediaType}:${mapped.tmdbId}`
      if (seen.has(key)) continue
      seen.add(key)
      titles.push(toTitleCredit(mapped))
      if (titles.length === SIMILAR_LIMIT) break
    }
    return titles
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

const TRAILER_LIMIT = 6

export async function fetchTitleTrailersWithTmdb(
  mediaType: MediaType,
  imdbId: string,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<TitleTrailer[] | null> {
  if ((mediaType !== 'movie' && mediaType !== 'series')
    || !imdbId.trim()
    || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const segment = mediaType === 'movie' ? 'movie' : 'tv'
    const findUrl = apiUrl(`/find/${encodeURIComponent(imdbId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const found = await fetchJson(findUrl, controller.signal, imdbId, logger)
    if (!isRecord(found.data)) return null

    const matches = mediaType === 'movie' ? found.data.movie_results : found.data.tv_results
    const first = Array.isArray(matches) ? matches[0] : null
    const tmdbId = isRecord(first) ? positiveInteger(first.id) : null
    if (tmdbId === null) return []

    const result = await fetchJson(
      apiUrl(`/${segment}/${tmdbId}/videos`, apiKey),
      controller.signal,
      `${mediaType}:${tmdbId}:videos`,
      logger,
    )
    if (!isRecord(result.data) || !Array.isArray(result.data.results)) return null

    const seen = new Set<string>()
    const trailers: TitleTrailer[] = []
    for (const entry of result.data.results) {
      if (!isRecord(entry) || entry.site !== 'YouTube') continue
      const type = nonEmptyString(entry.type)
      if (type !== 'Trailer' && type !== 'Teaser') continue
      const key = nonEmptyString(entry.key)
      if (!key || seen.has(key)) continue
      seen.add(key)
      trailers.push({ key, name: nonEmptyString(entry.name) ?? type, type })
      if (trailers.length === TRAILER_LIMIT) break
    }
    return trailers
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

function searchResult(entry: unknown): SearchResult | null {  if (!isRecord(entry)) return null
  const tmdbId = positiveInteger(entry.id)
  if (tmdbId === null) return null
  if (entry.media_type === 'movie' || entry.media_type === 'tv') {
    const type: MediaType = entry.media_type === 'movie' ? 'movie' : 'series'
    const title = nonEmptyString(type === 'movie' ? entry.title : entry.name)
    if (!title) return null
    const date = validAirDate(type === 'movie' ? entry.release_date : entry.first_air_date)
    return {
      kind: 'title',
      type,
      tmdbId,
      title,
      year: date ? date.slice(0, 4) : null,
      posterUrl: imageUrl(entry.poster_path, 'w500'),
      rating: rating(entry.vote_average),
    }
  }
  if (entry.media_type === 'person') {
    const name = nonEmptyString(entry.name)
    if (!name) return null
    return {
      kind: 'person',
      tmdbId,
      name,
      profileUrl: imageUrl(entry.profile_path, 'w500'),
      department: nonEmptyString(entry.known_for_department),
    }
  }
  return null
}

export async function fetchSearchWithTmdb(
  query: string,
  page: number,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<SearchResults | null> {
  const trimmedQuery = query.trim()
  if (!trimmedQuery || trimmedQuery.length > 100
    || !Number.isSafeInteger(page) || page < 1
    || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const url = apiUrl('/search/multi', apiKey)
    url.searchParams.set('query', trimmedQuery)
    url.searchParams.set('page', String(page))
    url.searchParams.set('include_adult', 'false')
    const result = await fetchJson(url, controller.signal, `search:${trimmedQuery}`, logger)
    const data = result.data
    if (!isRecord(data) || !Array.isArray(data.results)) return null

    const seen = new Set<string>()
    const results: SearchResult[] = []
    for (const entry of data.results) {
      const mapped = searchResult(entry)
      if (!mapped) continue
      const key = mapped.kind === 'title'
        ? `title:${mapped.type}:${mapped.tmdbId}`
        : `person:${mapped.tmdbId}`
      if (seen.has(key)) continue
      seen.add(key)
      results.push(mapped)
    }
    return {
      page: integer(data.page, 1) ?? page,
      totalPages: integer(data.total_pages, 0) ?? 0,
      totalResults: integer(data.total_results, 0) ?? results.length,
      results,
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export async function fetchPersonWithTmdb(
  personId: number,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<PersonInfo | null> {
  if (!Number.isSafeInteger(personId) || personId <= 0 || !apiKey.trim() || signal.aborted) return null

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const result = await fetchJson(
      apiUrl(`/person/${personId}?append_to_response=combined_credits`, apiKey),
      controller.signal,
      `person:${personId}`,
      logger,
    )
    const details = result.data
    if (!isRecord(details)) return null
    const name = nonEmptyString(details.name)
    if (!name) return null
    return {
      id: positiveInteger(details.id) ?? personId,
      name,
      profileUrl: imageUrl(details.profile_path, 'w500'),
      biography: nonEmptyString(details.biography),
      birthday: validAirDate(details.birthday),
      placeOfBirth: nonEmptyString(details.place_of_birth),
      credits: personCredits(details.combined_credits),
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export async function enrichMovieWithTmdb(
  meta: MetaInfo,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<MetaInfo> {
  if (meta.type !== 'movie' || !IMDB_ID.test(meta.metaId) || !apiKey.trim() || signal.aborted) {
    return meta
  }

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('TMDB request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const findUrl = apiUrl(`/find/${encodeURIComponent(meta.metaId)}`, apiKey)
    findUrl.searchParams.set('external_source', 'imdb_id')
    const lookupResult = await fetchJson(findUrl, controller.signal, meta.metaId, logger)
    const lookup = lookupResult.data
    if (!isRecord(lookup) || !Array.isArray(lookup.movie_results)) {
      return lookupResult.permanentFailure
        ? { ...meta, tmdbCheckedAt: new Date().toISOString() }
        : meta
    }
    const movie = lookup.movie_results.find(isRecord)
    if (!movie) return { ...meta, tmdbCheckedAt: new Date().toISOString() }

    const movieId = integer(movie.id, 1)
    let detailsBody: Record<string, unknown> | null = null
    let detailsPermanentFailure = false
    if (movieId !== null) {
      const detailsResult = await fetchJson(
        apiUrl(`/movie/${movieId}?append_to_response=credits,release_dates`, apiKey),
        controller.signal,
        meta.metaId,
        logger,
      )
      if (isRecord(detailsResult.data)) detailsBody = detailsResult.data
      else detailsPermanentFailure = detailsResult.permanentFailure
    }
    const source = detailsBody ?? movie
    const movieRating = rating(source.vote_average)
    const movieScores = movieRating !== null ? { ...(meta.scores ?? {}), tmdb: movieRating } : meta.scores
    const details = detailsBody ? mapMetaDetails(detailsBody, 'movie') : null
    const enriched: MetaInfo = {
      ...meta,
      ...(movieId !== null ? { tmdbId: movieId } : {}),
      poster: meta.poster ?? imageUrl(source.poster_path, 'w500'),
      background: meta.background ?? imageUrl(source.backdrop_path, 'w1280'),
      ...(movieRating !== null ? { rating: movieRating } : {}),
      ...(movieScores ? { scores: movieScores } : {}),
      ...(details !== null ? { details } : {}),
    }
    if (movieId !== null && detailsBody === null && !detailsPermanentFailure) return enriched
    return { ...enriched, tmdbCheckedAt: new Date().toISOString() }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
