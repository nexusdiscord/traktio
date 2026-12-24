import type { BatchStatement, Database } from '../db/database'
import { getItemsByIds, itemUpsertStatement } from '../db/items'
import {
  getTraktAccount,
  recordTraktAttempt,
  recordTraktSyncError,
  recordTraktSyncResult,
  updateTraktTokens,
} from '../db/trakt'
import { listAllProgress, progressUpsertStatement } from '../db/progress'
import { removeWatchedFromWatchlist } from '../db/watchlist'
import { getPrimaryTrackingId } from '../db/tokens'
import type { Logger } from '../logger'
import type { ProgressRow } from '../domain/progress'
import { TraktApiError } from './client'
import type { TraktApiClient, TraktRecord, TraktSyncCounts } from './types'

export interface TraktSyncDeps {
  db: Database
  client: TraktApiClient
  clock: () => Date
  logger: Logger
}

const EMPTY_COUNTS = (): TraktSyncCounts => ({ imported: 0, updated: 0, unchanged: 0, skipped: 0 })

function object(value: unknown): TraktRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as TraktRecord
    : null
}

function string(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function itemIds(item: TraktRecord | null): TraktRecord | null {
  return object(item?.ids)
}

function imdbId(item: TraktRecord | null): string | null {
  const value = string(itemIds(item)?.imdb)
  return value && /^tt\d+$/.test(value) ? value : null
}

function isoDate(value: unknown): string | null {
  const raw = string(value)
  if (!raw) return null
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function makeProgress(
  tokenId: number,
  media: 'movie' | 'episode',
  item: TraktRecord,
  parent: TraktRecord | null,
  updatedAtValue: unknown,
  progressPercent: number,
): ProgressRow | null {
  const updatedAt = isoDate(updatedAtValue)
  const metaId = media === 'movie' ? imdbId(item) : imdbId(parent)
  if (!metaId || !updatedAt) return null

  if (media === 'movie') {
    return {
      tokenId,
      videoId: metaId,
      metaId,
      type: 'movie',
      season: null,
      episode: null,
      episodeTitle: null,
      positionMs: 0,
      durationMs: 0,
      state: progressPercent >= 100 ? 'watched' : 'in_progress',
      updatedAt,
      progressPercent,
    }
  }

  const season = finiteNumber(item.season)
  const episode = finiteNumber(item.number)
  if (season === null || episode === null || season < 0 || episode < 0) return null
  return {
    tokenId,
    videoId: `${metaId}:${season}:${episode}`,
    metaId,
    type: 'series',
    season,
    episode,
    episodeTitle: string(item.title),
    positionMs: 0,
    durationMs: 0,
    state: progressPercent >= 100 ? 'watched' : 'in_progress',
    updatedAt,
    progressPercent,
  }
}

function candidateFromHistory(
  tokenId: number,
  media: 'movie' | 'episode',
  row: TraktRecord,
): ProgressRow | null {
  const item = object(row[media])
  const parent = media === 'episode' ? object(row.show) : null
  return item ? makeProgress(tokenId, media, item, parent, row.watched_at, 100) : null
}

function candidateFromPlayback(
  tokenId: number,
  media: 'movie' | 'episode',
  row: TraktRecord,
): ProgressRow | null {
  const item = object(row[media])
  const parent = media === 'episode' ? object(row.show) : null
  const percent = finiteNumber(row.progress)
  if (!item || percent === null || percent < 0 || percent >= 100) return null
  return makeProgress(tokenId, media, item, parent, row.paused_at, Math.round(percent * 100) / 100)
}

function shouldReplace(current: ProgressRow | null, incoming: ProgressRow): boolean {
  return current === null || incoming.updatedAt > current.updatedAt
}

function rememberCandidate(map: Map<string, ProgressRow>, candidate: ProgressRow | null): void {
  if (!candidate) return
  const existing = map.get(candidate.videoId)
  if (!existing || candidate.updatedAt > existing.updatedAt ||
      (candidate.updatedAt === existing.updatedAt && candidate.state === 'watched')) {
    map.set(candidate.videoId, candidate)
  }
}

export class TraktSyncService {
  private inFlight: Promise<TraktSyncCounts> | null = null
  private revision = 0

  constructor(private readonly deps: TraktSyncDeps) {}

  cancelPendingSync(): void {
    this.revision += 1
  }

  syncNow(): Promise<TraktSyncCounts> {
    if (this.inFlight) return this.inFlight
    this.inFlight = this.run().finally(() => { this.inFlight = null })
    return this.inFlight
  }

  private async run(): Promise<TraktSyncCounts> {
    const revision = this.revision
    const { db, client, clock, logger } = this.deps
    const startedAt = clock().toISOString()
    let account = await getTraktAccount(db)
    if (this.revision !== revision) return EMPTY_COUNTS()
    if (!account) throw new TraktApiError(401, 'Connect a Trakt account before syncing')

    await recordTraktAttempt(db, startedAt)
    try {
      if (Date.parse(account.expiresAt) <= Date.parse(startedAt) + 60_000) {
        const refreshed = await client.refreshToken(account.refreshToken)
        account = {
          ...account,
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token,
          expiresAt: new Date(refreshed.created_at * 1000 + refreshed.expires_in * 1000).toISOString(),
        }
        await updateTraktTokens(db, account)
      }

      const startAt = account.lastSyncedAt
        ? new Date(Date.parse(account.lastSyncedAt) - 5 * 60 * 1000).toISOString()
        : undefined
      const [history, playback] = await Promise.all([
        client.getHistory(account.accessToken, startAt),
        client.getPlayback(account.accessToken, startAt),
      ])
      if (this.revision !== revision) return EMPTY_COUNTS()
      const tokenId = await getPrimaryTrackingId(db)
      const candidates = new Map<string, ProgressRow>()
      const names = new Map<string, string>()
      let skipped = 0

      for (const row of history.movies) {
        const movie = object(row.movie)
        const candidate = candidateFromHistory(tokenId, 'movie', row)
        if (!candidate) skipped += 1
        else {
          rememberCandidate(candidates, candidate)
          const title = string(movie?.title)
          if (title) names.set(candidate.metaId, title)
        }
      }
      for (const row of history.episodes) {
        const episode = object(row.episode)
        const show = object(row.show)
        const candidate = candidateFromHistory(tokenId, 'episode', row)
        if (!candidate) skipped += 1
        else {
          rememberCandidate(candidates, candidate)
          const title = string(show?.title)
          if (title) names.set(candidate.metaId, title)
          const episodeTitle = string(episode?.title)
          if (episodeTitle) candidate.episodeTitle = episodeTitle
        }
      }
      for (const row of playback.movies) {
        const movie = object(row.movie)
        const candidate = candidateFromPlayback(tokenId, 'movie', row)
        if (!candidate) skipped += 1
        else {
          rememberCandidate(candidates, candidate)
          const title = string(movie?.title)
          if (title) names.set(candidate.metaId, title)
        }
      }
      for (const row of playback.episodes) {
        const episode = object(row.episode)
        const show = object(row.show)
        const candidate = candidateFromPlayback(tokenId, 'episode', row)
        if (!candidate) skipped += 1
        else {
          rememberCandidate(candidates, candidate)
          const title = string(show?.title)
          if (title) names.set(candidate.metaId, title)
          const episodeTitle = string(episode?.title)
          if (episodeTitle) candidate.episodeTitle = episodeTitle
        }
      }

      const counts = EMPTY_COUNTS()
      counts.skipped = skipped

      // Load existing state up front and write everything in one batch so a
      // sync uses a fixed number of Turso round trips instead of one per item.
      const existingByVideo = new Map(
        (await listAllProgress(db, tokenId)).map((row) => [row.videoId, row]),
      )
      const cachedItems = await getItemsByIds(db, [...names.keys()])
      const pendingItems = new Set<string>()
      const statements: BatchStatement[] = []
      let wroteWatched = false

      for (const candidate of candidates.values()) {
        const previous = existingByVideo.get(candidate.videoId) ?? null
        if (!shouldReplace(previous, candidate)) {
          counts.unchanged += 1
          continue
        }

        const name = names.get(candidate.metaId) ?? null
        if (name && !cachedItems.has(candidate.metaId) && !pendingItems.has(candidate.metaId)) {
          statements.push(itemUpsertStatement({
            metaId: candidate.metaId,
            type: candidate.type,
            name,
            poster: null,
            background: null,
            releaseInfo: null,
            videos: null,
            // Keep the imported display name as a fallback while allowing the
            // metadata service to enrich the cache on its next request.
            fetchedAt: new Date(Date.parse(startedAt) - 8 * 24 * 60 * 60 * 1000).toISOString(),
          }))
          pendingItems.add(candidate.metaId)
        }

        statements.push(progressUpsertStatement(candidate))
        if (candidate.state === 'watched') wroteWatched = true
        if (previous) counts.updated += 1
        else counts.imported += 1
      }

      if (this.revision !== revision) return EMPTY_COUNTS()
      await db.batch(statements)
      if (this.revision !== revision) return EMPTY_COUNTS()
      if (wroteWatched) await removeWatchedFromWatchlist(db, tokenId)

      await recordTraktSyncResult(db, clock().toISOString(), counts)
      return counts
    } catch (error) {
      const message = error instanceof TraktApiError
        ? error.message
        : 'Trakt sync failed'
      await recordTraktSyncError(db, clock().toISOString(), message)
      logger.warn('Trakt sync failed', {
        errorType: error instanceof TraktApiError ? error.status : 'internal',
        message,
      })
      throw error
    }
  }
}

export function startTraktSyncScheduler(
  service: TraktSyncService,
  logger: Logger,
  isAutoSyncEnabled: () => boolean | Promise<boolean> = () => true,
): { stop: () => void } {
  const runIfEnabled = () => {
    void Promise.resolve()
      .then(() => isAutoSyncEnabled())
      .then((enabled) => enabled ? service.syncNow() : undefined)
      .catch(() => undefined)
  }
  const interval = setInterval(runIfEnabled, 6 * 60 * 60 * 1000)
  const initial = setTimeout(runIfEnabled, 5_000)
  logger.info('Trakt sync scheduler started', { intervalHours: 6 })
  return {
    stop: () => {
      clearInterval(interval)
      clearTimeout(initial)
    },
  }
}
