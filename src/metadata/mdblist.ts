import type { Logger } from '../logger'
import type { MetaInfo, MetaScores } from './types'

const IMDB_ID = /^tt\d+$/
const MDBLIST_API = 'https://api.mdblist.com'
const REQUEST_TIMEOUT_MS = 8_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizedScore(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 100) return null
  return value
}

function tenPoint(score: number): number {
  return Math.round(score) / 10
}

function isPermanentFailureStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

export function parseMdblistScores(body: unknown): MetaScores | null {
  if (!isRecord(body) || !Array.isArray(body.ratings)) return null
  const scores: MetaScores = {}
  for (const entry of body.ratings) {
    if (!isRecord(entry) || typeof entry.source !== 'string') continue
    const score = normalizedScore(entry.score)
    if (score === null) continue
    switch (entry.source.toLowerCase()) {
      case 'imdb': scores.imdb = tenPoint(score); break
      case 'tmdb': scores.tmdb = tenPoint(score); break
      case 'trakt': scores.trakt = tenPoint(score); break
      case 'letterboxd': scores.letterboxd = tenPoint(score); break
      case 'tomatoes': scores.rottenTomatoes = Math.round(score); break
      case 'metacritic': scores.metacritic = Math.round(score); break
    }
  }
  return Object.keys(scores).length > 0 ? scores : null
}

export async function enrichWithMdblist(
  meta: MetaInfo,
  apiKey: string,
  signal: AbortSignal,
  logger?: Logger,
): Promise<MetaInfo> {
  if (!IMDB_ID.test(meta.metaId) || !apiKey.trim() || signal.aborted) return meta

  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('MDBList request timed out')), REQUEST_TIMEOUT_MS)

  try {
    const url = new URL(`${MDBLIST_API}/imdb/${meta.type === 'movie' ? 'movie' : 'show'}/${encodeURIComponent(meta.metaId)}`)
    url.searchParams.set('apikey', apiKey.trim())
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) {
      logger?.warn('MDBList ratings lookup failed', { metaId: meta.metaId, status: response.status })
      return isPermanentFailureStatus(response.status)
        ? { ...meta, mdblistCheckedAt: new Date().toISOString() }
        : meta
    }
    const body = await response.json() as unknown
    const scores = parseMdblistScores(body)
    const checkedAt = new Date().toISOString()
    if (!scores) return { ...meta, mdblistCheckedAt: checkedAt }
    return {
      ...meta,
      scores: { ...(meta.scores ?? {}), ...scores },
      mdblistCheckedAt: checkedAt,
    }
  } catch {
    logger?.warn('MDBList ratings lookup failed', {
      metaId: meta.metaId,
      reason: signal.aborted ? 'aborted' : 'network or invalid response',
    })
    return meta
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
