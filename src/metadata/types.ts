import type { MediaType } from '../domain/progress'

export type { MediaType }

export interface MetaVideo {
  id: string
  title: string
  season: number | null
  episode: number | null
}

export interface MetaInfo {
  metaId: string
  type: MediaType
  name: string
  poster: string | null
  background: string | null
  releaseInfo: string | null
  videos: MetaVideo[] | null
  fetchedAt: string
}

export type CachedMeta = MetaInfo

export interface MetadataService {
  ensure(type: MediaType, metaId: string): Promise<MetaInfo | null>
  getCached(metaId: string): CachedMeta | null
}
