import express, { type Request, type Router } from 'express'
import { z } from 'zod'
import { createToken, findTokenByHash, findTokenIdByRawToken, touchToken } from '../db/tokens'
import { getItem } from '../db/items'
import { getMetaMarkRecord, listMetaMarks } from '../db/library'
import { listContinueWatching, listItemProgress, listRecent } from '../db/progress'
import { generateToken, hashToken } from '../domain/token'
import { buildInstallUrl } from '../domain/install'
import type { MediaType } from '../domain/progress'
import { dayInTimeZone } from '../domain/time'
import type { Deps } from '../deps'
import { clearTokenCookie, requireToken, setTokenCookie, TOKEN_COOKIE } from './auth'
import { createRateLimiter } from './rateLimit'

const tokenBodySchema = z.object({
  token: z.string().min(1).optional(),
}).strict()
const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
// Continue is a fixed-size shelf; Recent can page deeper.
const CONTINUE_LIMIT_MAX = 50

function getCookieToken(req: Request): string | null {
  const value = req.cookies?.[TOKEN_COOKIE]
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function createApiRouter(deps: Deps): Router {
  const router = express.Router()
  const allowCreateToken = createRateLimiter(5, 60 * 60 * 1000)

  router.post('/tokens', (req, res) => {
    const parsedBody = tokenBodySchema.safeParse(req.body ?? {})
    if (!parsedBody.success) {
      res.status(400).json({ error: 'invalid request' })
      return
    }

    if (parsedBody.data.token !== undefined) {
      const token = parsedBody.data.token
      const record = findTokenByHash(deps.db, hashToken(token))
      if (!record) {
        res.status(401).json({ error: 'unauthorized' })
        return
      }
      touchToken(deps.db, record.id, deps.clock().toISOString())
      setTokenCookie(res, token, deps.config.cookieSecure)
      res.json({
        token,
        installUrl: buildInstallUrl(deps.config.baseUrl, token),
        dashboardUrl: `${deps.config.baseUrl}/dashboard`,
      })
      return
    }

    const existingToken = getCookieToken(req)
    const existingTokenId = existingToken
      ? findTokenIdByRawToken(deps.db, existingToken, deps.clock().toISOString())
      : null
    if (existingToken && existingTokenId !== null && req.query.new !== '1') {
      res.json({
        token: existingToken,
        installUrl: buildInstallUrl(deps.config.baseUrl, existingToken),
        dashboardUrl: `${deps.config.baseUrl}/dashboard`,
      })
      return
    }

    const now = deps.clock().toISOString()
    const rateLimitKey = req.ip ?? req.socket.remoteAddress ?? 'unknown'
    if (!allowCreateToken(rateLimitKey, nowAsMillis(now))) {
      res.status(429).json({ error: 'rate limit exceeded' })
      return
    }

    const token = generateToken()
    createToken(deps.db, hashToken(token), now)
    setTokenCookie(res, token, deps.config.cookieSecure)
    res.json({
      token,
      installUrl: buildInstallUrl(deps.config.baseUrl, token),
      dashboardUrl: `${deps.config.baseUrl}/dashboard`,
    })
  })

  router.get('/me', requireToken(deps.db), (req, res) => {
    const token = req.rawToken!
    const record = findTokenByHash(deps.db, hashToken(token))
    if (!record) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }
    res.json({
      createdAt: record.createdAt,
      installUrl: buildInstallUrl(deps.config.baseUrl, token),
      tokenPreview: `${token.slice(0, 6)}…`,
    })
  })

  router.post('/token/reveal', requireToken(deps.db), (req, res) => {
    res.json({ token: req.rawToken })
  })

  router.post('/logout', requireToken(deps.db), (_req, res) => {
    clearTokenCookie(res, deps.config.cookieSecure)
    res.json({ success: true })
  })

  router.get('/history', requireToken(deps.db), (req, res) => {
    const query = historyQuerySchema.safeParse(req.query)
    if (!query.success) {
      res.status(400).json({ error: 'invalid query' })
      return
    }

    const filter = req.query.filter === 'recent' ? 'recent' : 'continue'
    const limit = filter === 'continue'
      ? Math.min(query.data.limit, CONTINUE_LIMIT_MAX)
      : query.data.limit
    const rows = filter === 'recent'
      ? listRecent(deps.db, req.tokenId!, limit)
      : listContinueWatching(deps.db, req.tokenId!, limit)
    const items = rows.map((row) => {
      const cached = getItem(deps.db, row.metaId)
      return {
        metaId: row.metaId,
        type: row.type,
        name: cached?.name ?? row.metaId,
        poster: cached?.poster ?? null,
        season: row.season,
        episode: row.episode,
        episodeTitle: row.episodeTitle,
        positionMs: row.positionMs,
        durationMs: row.durationMs,
        progress: row.durationMs > 0 ? row.positionMs / row.durationMs : 0,
        state: row.state,
        updatedAt: row.updatedAt,
        day: dayInTimeZone(row.updatedAt, deps.config.tz),
      }
    })
    if (filter === 'recent') {
      for (const mark of listMetaMarks(deps.db, req.tokenId!)) {
        const index = items.findIndex((item) => item.metaId === mark.metaId)
        const existing = index >= 0 ? items[index] : null
        if (existing && existing.updatedAt > mark.updatedAt) continue
        const cached = getItem(deps.db, mark.metaId)
        const markedItem = {
          metaId: mark.metaId,
          type: existing?.type ?? cached?.type ?? 'series',
          name: cached?.name ?? mark.metaId,
          poster: cached?.poster ?? null,
          season: null,
          episode: null,
          episodeTitle: null,
          positionMs: 0,
          durationMs: 0,
          progress: mark.state === 'watched' ? 1 : 0,
          state: mark.state === 'watched' ? 'watched' as const : 'in_progress' as const,
          updatedAt: mark.updatedAt,
          day: dayInTimeZone(mark.updatedAt, deps.config.tz),
        }
        if (existing) items[index] = markedItem
        else items.push(markedItem)
      }
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    }

    res.json({
      today: dayInTimeZone(deps.clock().toISOString(), deps.config.tz),
      items: items.slice(0, limit),
    })
  })

  router.get('/items/:type/:id', requireToken(deps.db), (req, res) => {
    if (req.params.type !== 'movie' && req.params.type !== 'series') {
      res.status(400).json({ error: 'invalid media type' })
      return
    }
    const type: MediaType = req.params.type
    const metaId = req.params.id
    const cached = getItem(deps.db, metaId)
    const rows = listItemProgress(deps.db, req.tokenId!, metaId)
    const mark = type === 'series' ? getMetaMarkRecord(deps.db, req.tokenId!, metaId) : null
    const latestProgress = rows.reduce<typeof rows[number] | null>(
      (latest, row) => !latest || row.updatedAt > latest.updatedAt ? row : latest,
      null,
    )
    const markedState = mark
      ? latestProgress && latestProgress.updatedAt > mark.updatedAt
        ? latestProgress.state
        : mark.state === 'watched' ? 'watched' : 'in_progress'
      : null
    const markedUpdatedAt = mark
      ? latestProgress && latestProgress.updatedAt > mark.updatedAt
        ? latestProgress.updatedAt
        : mark.updatedAt
      : null
    const progressById = new Map(rows.map((row) => [row.videoId, row]))
    const effectiveProgress = (progress: typeof rows[number] | undefined) => {
      if (mark && (!progress || progress.updatedAt < mark.updatedAt)) {
        const durationMs = progress?.durationMs ?? 0
        return {
          positionMs: mark.state === 'watched' ? durationMs : 0,
          durationMs,
          state: mark.state === 'watched' ? 'watched' as const : 'in_progress' as const,
          updatedAt: mark.updatedAt,
        }
      }
      return progress
    }
    const seen = new Set<string>()
    const episodes: Array<{
      videoId: string
      season: number | null
      episode: number | null
      title: string | null
      positionMs: number
      durationMs: number
      state: 'in_progress' | 'watched'
      updatedAt: string
    }> = type === 'series'
      ? (cached?.videos ?? []).map((video) => {
          seen.add(video.id)
          const progress = effectiveProgress(progressById.get(video.id))
          return {
            videoId: video.id,
            season: video.season,
            episode: video.episode,
            title: video.title,
            positionMs: progress?.positionMs ?? 0,
            durationMs: progress?.durationMs ?? 0,
            state: progress?.state ?? 'in_progress',
            updatedAt: progress?.updatedAt ?? cached!.fetchedAt,
          }
        })
      : []
    if (type === 'series') {
      for (const row of rows) {
        if (!seen.has(row.videoId)) {
          const progress = effectiveProgress(row)!
          episodes.push({
            videoId: row.videoId,
            season: row.season,
            episode: row.episode,
            title: row.episodeTitle,
            positionMs: progress.positionMs,
            durationMs: progress.durationMs,
            state: progress.state,
            updatedAt: progress.updatedAt,
          })
        }
      }
      episodes.sort((a, b) =>
        (a.season ?? Number.NEGATIVE_INFINITY) - (b.season ?? Number.NEGATIVE_INFINITY) ||
        (a.episode ?? Number.NEGATIVE_INFINITY) - (b.episode ?? Number.NEGATIVE_INFINITY),
      )
    }

    res.json({
      item: {
        metaId,
        type,
        name: cached?.name ?? metaId,
        poster: cached?.poster ?? null,
        background: cached?.background ?? null,
        releaseInfo: cached?.releaseInfo ?? null,
        ...(markedState ? {
          state: markedState,
          updatedAt: markedUpdatedAt,
        } : {}),
      },
      episodes,
    })
  })

  return router
}

function nowAsMillis(iso: string): number {
  return Date.parse(iso)
}
