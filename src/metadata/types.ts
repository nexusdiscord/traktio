import type { MediaType } from '../domain/progress'

export type { MediaType }

export interface MetaVideo {
  id: string
  title: string
  season: number | null
  episode: number | null
  airDate?: string | null
  stillUrl?: string | null
  rating?: number | null
  overview?: string | null
  imdbRating?: number | null
}

export interface NextEpisode {
  season: number
  episode: number
  title: string | null
  airDate: string
  stillUrl: string | null
}

export interface MetaPerson {
  tmdbId: number | null
  name: string
  profileUrl: string | null
}

export interface MetaCastMember extends MetaPerson {
  character: string | null
}

export type SeriesStatus =
  | 'ongoing'
  | 'in_production'
  | 'planned'
  | 'pilot'
  | 'ended'
  | 'discontinued'
  | 'post_production'

export interface MetaProductionCompany {
  tmdbId: number | null
  name: string
  logoUrl: string | null
}

export interface MetaScores {
  imdb?: number | null
  tmdb?: number | null
  rottenTomatoes?: number | null
  metacritic?: number | null
  trakt?: number | null
  letterboxd?: number | null
}

export interface TitleCredit {
  tmdbId: number
  mediaType: MediaType
  title: string
  year: string | null
  posterUrl: string | null
  rating: number | null
}

export interface PersonCredit extends TitleCredit {
  character: string | null
}

export interface TitleTrailer {
  key: string
  name: string
  type: string
}

export interface SearchTitleResult {
  kind: 'title'
  type: MediaType
  tmdbId: number
  title: string
  year: string | null
  posterUrl: string | null
  rating: number | null
}

export interface SearchPersonResult {
  kind: 'person'
  tmdbId: number
  name: string
  profileUrl: string | null
  department: string | null
}

export type SearchResult = SearchTitleResult | SearchPersonResult

export interface SearchResults {
  page: number
  totalPages: number
  totalResults: number
  results: SearchResult[]
}

export interface CompanyInfo {
  id: number
  name: string
  logoUrl: string | null
  description: string | null
  headquarters: string | null
  originCountry: string | null
  homepage: string | null
  credits: TitleCredit[]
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

export interface MetaDetails {
  overview: string | null
  genres: string[]
  runtime: number | null
  releaseDate: string | null
  digitalReleaseDate?: string
  directors: MetaPerson[]
  creators?: MetaPerson[]
  cast: MetaCastMember[]
  productionCompanies: MetaProductionCompany[]
  productionCountries: string[]
  status?: SeriesStatus | null
}

export interface MetaInfo {
  metaId: string
  type: MediaType
  name: string
  poster: string | null
  background: string | null
  releaseInfo: string | null
  videos: MetaVideo[] | null
  tmdbId?: number | null
  nextEpisode?: NextEpisode | null
  tmdbCheckedAt?: string | null
  mdblistCheckedAt?: string | null
  rating?: number | null
  scores?: MetaScores | null
  details?: MetaDetails | null
  fetchedAt: string
}

export type CachedMeta = MetaInfo

export interface MetadataService {
  ensure(type: MediaType, metaId: string): Promise<MetaInfo | null>
  getCached(metaId: string): Promise<CachedMeta | null>
}
