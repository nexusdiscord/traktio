import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { getPrimaryTokenValue, getPrimaryTrackingId, hasAnyToken, regeneratePrimaryToken } from '../db/tokens'
import { clearMdblistChecks, clearTmdbChecks, getItem, getItemsByIds } from '../db/items'
import { getMetaMarkRecord, listMetaMarks } from '../db/library'
import { getSeriesFollow, listFollowedSeries, setSeriesFollow } from '../db/calendar'
import {
  addCatalogItem,
  catalogContainsItem,
  createCustomCatalog,
  deleteCustomCatalog,
  deleteCustomCatalogStatements,
  getCustomCatalog,
  listCatalogItems,
  listCustomCatalogs,
  removeCatalogItem,
  renameCustomCatalog,
  reorderCatalogs,
  setCatalogEnabled,
  setCatalogEnabledStatement,
} from '../db/catalogs'
import { addToWatchlist, getCompletedMetaIds, isInWatchlist, isItemWatched, listWatchlistItems, pruneWatchedFromWatchlist, removeFromWatchlist } from '../db/watchlist'
import { buildCalendarPayload } from '../domain/calendar'
import { buildStats } from '../db/stats'
import { dismissContinueItem, getProgress, listAllProgress, listContinueWatching, listItemProgress, listRecent, type ContinueItem } from '../db/progress'
import {
  getEffectiveMdblistApiKey,
  getEffectiveTmdbApiKey,
  getMdblistKeyStatus,
  getTmdbKeyStatus,
  getWatchlistPosition,
  isTraktAutoSyncEnabled,
  isWatchlistEnabled,
  removeStoredMdblistApiKey,
  removeStoredTmdbApiKey,
  saveMdblistApiKey,
  saveTmdbApiKey,
  setTraktAutoSyncEnabled,
  setWatchlistEnabled,
  setWatchlistPosition,
} from '../db/settings'
import { averageEpisodeRating } from '../metadata/scores'
import { fetchCompanyWithTmdb, fetchPersonWithTmdb, fetchSearchWithTmdb, fetchTitleImdbIdWithTmdb, fetchTitleRecommendationsWithTmdb, fetchTitleTrailersWithTmdb } from '../metadata/tmdb'
import { buildInstallUrl } from '../domain/install'
import { generateToken, hashToken } from '../domain/token'
import type { MediaType, ProgressRow } from '../domain/progress'
import { applyLibraryEvent } from '../domain/library'
import { completedTmdbIds } from '../domain/watched'
import { dayInTimeZone } from '../domain/time'
import type { AppEnv, Deps } from '../deps'
import type { CachedMeta } from '../metadata/types'
import {
  checkDashboardPassword,
  GATE_COOKIE,
  isGateUnlocked,
  isOwnerUnlocked,
  requireGate,
  requireOwnerGate,
  setGateCookie,
} from './auth'
import { createRateLimiter, type RateLimiter } from './rateLimit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { getTraktAccount, getTraktAccountStatus, saveTraktAccount, clearTraktAccount } from '../db/trakt'
import {
  createCodeChallenge,
  createCodeVerifier,
  createOAuthState,
  isValidOAuthState,
  TRAKT_STATE_COOKIE,
  TRAKT_STATE_MAX_AGE,
  TRAKT_VERIFIER_COOKIE,
} from '../trakt/oauth'
import { TraktApiError } from '../trakt/client'
import { resetAllData } from '../db/reset'

const passwordBodySchema = z.object({
  password: z.string().min(1),
}).strict()
const apiKeyBodySchema = z.object({
  apiKey: z.string().trim().min(1).max(256),
}).strict()
const autoSyncBodySchema = z.object({
  enabled: z.boolean(),
}).strict()
const resetBodySchema = z.object({
  confirmation: z.literal('RESET ALL DATA'),
}).strict()
const followBodySchema = z.object({
  following: z.boolean(),
}).strict()
const catalogBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['movie', 'series']),
}).strict()
const catalogPatchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  enabled: z.boolean().optional(),
}).strict().refine((value) => value.name !== undefined || value.enabled !== undefined)
const catalogOrderSchema = z.object({
  ids: z.array(z.number().int().min(0)).min(1).max(200),
}).strict()
const catalogBulkSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
  action: z.enum(['enable', 'disable', 'delete']),
}).strict()
const catalogImportSchema = z.object({
  url: z.string().trim().min(1).max(500),
}).strict()
const catalogItemSchema = z.object({
  metaId: z.string().trim().min(1).max(200),
}).strict()
const watchlistVisibilitySchema = z.object({
  enabled: z.boolean(),
}).strict()
const watchedBodySchema = z.object({
  watched: z.boolean(),
  videoIds: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
}).strict()
const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  page: z.coerce.number().int().min(1).default(1),
})
const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  page: z.coerce.number().int().min(1).max(500).default(1),
})
const statsQuerySchema = z.object({
  period: z.enum(['all', 'year', 'month']).default('all'),
})
// Continue is a fixed-size shelf; Recent can page deeper.
const CONTINUE_LIMIT_MAX = 50

async function getUpcomingEpisodeForWatchedSeries(
  db: Deps['db'],
  tokenId: number,
  cached: CachedMeta | null,
  progressByVideo?: Map<string, ProgressRow>,
) {
  const nextEpisode = cached?.nextEpisode
  if (!nextEpisode) return null

  const progressFor = async (videoId: string) => progressByVideo?.get(videoId) ??
    await getProgress(db, tokenId, videoId)

  const previousVideo = (cached.videos ?? [])
    .filter((video) => video.season !== null && video.episode !== null)
    .filter((video) => video.season! < nextEpisode.season ||
      (video.season === nextEpisode.season && video.episode! < nextEpisode.episode))
    .sort((a, b) => b.season! - a.season! || b.episode! - a.episode!)[0]
  if (!previousVideo) return null

  if (nextEpisode.episode === 1 && previousVideo.season! < nextEpisode.season) {
    const previousSeasonEpisodes = (cached.videos ?? []).filter(
      (video) => video.season === previousVideo.season && video.episode !== null,
    )
    let previousSeasonWatched = previousSeasonEpisodes.length > 0
    for (const video of previousSeasonEpisodes) {
      if ((await progressFor(video.id))?.state !== 'watched') {
        previousSeasonWatched = false
        break
      }
    }
    return previousSeasonWatched ? nextEpisode : null
  }

  return (await progressFor(previousVideo.id))?.state === 'watched' ? nextEpisode : null
}

function scheduleBackground(deps: Deps, work: Promise<unknown>): void {
  const guarded = work.catch((error) => {
    deps.logger.warn('background task failed', {
      errorType: error instanceof Error ? error.name : 'internal',
    })
  })
  if (deps.waitUntil) deps.waitUntil(guarded)
  else void guarded
}

async function getJsonBody(c: Context<AppEnv>): Promise<unknown> {
  if (!c.req.raw.body) {
    return {}
  }
  const contentType = c.req.header('content-type') ?? ''
  if (!contentType.toLowerCase().includes('json')) {
    return {}
  }
  try {
    return await c.req.json()
  } catch {
    const error = new Error('invalid JSON body') as Error & { status: number; type: string }
    error.status = 400
    error.type = 'entity.parse.failed'
    throw error
  }
}

function rateLimitKey(c: Context<AppEnv>): string {
  return c.env?.clientAddress ?? 'unknown'
}

function parseTitleParams(c: Context<AppEnv>): { type: MediaType; id: string } | null {
  const type = c.req.param('type')
  const id = c.req.param('id')
  if ((type !== 'movie' && type !== 'series') || !id) return null
  return { type, id }
}

function parseMdblistUrl(value: string): { username: string; slug: string } | null {
  try {
    const url = new URL(value)
    if (url.hostname !== 'mdblist.com' && url.hostname !== 'www.mdblist.com') return null
    const [lists, username, slug] = url.pathname.split('/').filter(Boolean)
    if (lists !== 'lists' || !username || !slug) return null
    return { username, slug }
  } catch {
    return null
  }
}

// The router is rebuilt per request on Workers, so keep the limiter attached to
// the shared config object instead of resetting the counter on every request.
const unlockLimiters = new WeakMap<object, RateLimiter>()

function unlockLimiterFor(config: object): RateLimiter {
  let limiter = unlockLimiters.get(config)
  if (!limiter) {
    limiter = createRateLimiter(5, 15 * 60 * 1000)
    unlockLimiters.set(config, limiter)
  }
  return limiter
}

export function createApiRouter(deps: Deps): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const allowUnlock = unlockLimiterFor(deps.config)
  const gateDeps = {
    appPasswordHash: deps.config.appPasswordHash,
    publicDashboard: deps.config.publicDashboard,
    sessionSecret: deps.config.sessionSecret,
    cookieSecure: deps.config.cookieSecure,
  }
  const gate = requireGate(gateDeps)
  const ownerGate = requireOwnerGate(gateDeps)

  router.get('/session', async (c) => c.json({
    public: deps.config.publicDashboard === true,
    passwordRequired: deps.config.publicDashboard !== true && deps.config.appPasswordHash !== undefined,
    unlocked: isGateUnlocked(c, gateDeps),
    ownerUnlocked: isOwnerUnlocked(c, gateDeps),
    addonConfigured: await hasAnyToken(deps.db),
  }))

  router.get('/settings/tmdb', ownerGate, async (c) => c.json(
    await getTmdbKeyStatus(deps.db, deps.config.tmdbApiKey),
  ))

  router.put('/settings/tmdb', ownerGate, async (c) => {
    const parsedBody = apiKeyBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) {
      return c.json({ error: 'invalid request' }, 400)
    }
    await saveTmdbApiKey(deps.db, parsedBody.data.apiKey, deps.clock().toISOString())
    await clearTmdbChecks(deps.db)
    return c.json(await getTmdbKeyStatus(deps.db, deps.config.tmdbApiKey))
  })

  router.delete('/settings/tmdb', ownerGate, async (c) => {
    await removeStoredTmdbApiKey(deps.db)
    await clearTmdbChecks(deps.db)
    return c.json(await getTmdbKeyStatus(deps.db, deps.config.tmdbApiKey))
  })

  router.get('/settings/mdblist', ownerGate, async (c) => c.json(
    await getMdblistKeyStatus(deps.db, deps.config.mdblistApiKey),
  ))

  router.put('/settings/mdblist', ownerGate, async (c) => {
    const parsedBody = apiKeyBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) {
      return c.json({ error: 'invalid request' }, 400)
    }
    await saveMdblistApiKey(deps.db, parsedBody.data.apiKey, deps.clock().toISOString())
    await clearMdblistChecks(deps.db)
    return c.json(await getMdblistKeyStatus(deps.db, deps.config.mdblistApiKey))
  })

  router.delete('/settings/mdblist', ownerGate, async (c) => {
    await removeStoredMdblistApiKey(deps.db)
    await clearMdblistChecks(deps.db)
    return c.json(await getMdblistKeyStatus(deps.db, deps.config.mdblistApiKey))
  })

  router.post('/settings/reset', ownerGate, async (c) => {
    const parsedBody = resetBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) {
      return c.json({ error: 'Type RESET ALL DATA to confirm.' }, 400)
    }
    deps.traktSync?.cancelPendingSync?.()
    const account = await getTraktAccount(deps.db)
    if (account && deps.traktClient) {
      try {
        await deps.traktClient.revokeToken(account.accessToken)
      } catch {
        // Local reset still proceeds if Trakt is unreachable.
      }
    }
    await resetAllData(deps.db)
    return c.json({ reset: true })
  })

  router.get('/trakt/status', gate, async (c) => c.json({
    available: deps.traktClient !== undefined,
    callbackUrl: `${deps.config.baseUrl}/api/trakt/callback`,
    autoSyncEnabled: await isTraktAutoSyncEnabled(deps.db),
    ...await getTraktAccountStatus(deps.db),
  }))

  router.put('/trakt/auto-sync', gate, async (c) => {
    const parsedBody = autoSyncBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) {
      return c.json({ error: 'invalid request' }, 400)
    }
    await setTraktAutoSyncEnabled(deps.db, parsedBody.data.enabled)
    return c.json({ autoSyncEnabled: await isTraktAutoSyncEnabled(deps.db) })
  })

  router.get('/trakt/connect', gate, (c) => {
    if (!deps.traktClient) return c.json({ error: 'Trakt Client ID is not configured.' }, 503)
    const state = createOAuthState()
    const verifier = createCodeVerifier()
    const cookieOptions = {
      httpOnly: true,
      sameSite: 'Lax',
      secure: deps.config.cookieSecure,
      path: '/api/trakt',
      maxAge: TRAKT_STATE_MAX_AGE,
    } as const
    setCookie(c, TRAKT_STATE_COOKIE, state, cookieOptions)
    setCookie(c, TRAKT_VERIFIER_COOKIE, verifier, cookieOptions)
    return c.redirect(deps.traktClient.authorizeUrl(state, createCodeChallenge(verifier)), 302)
  })

  router.get('/trakt/callback', async (c) => {
    const state = c.req.query('state')
    const cookieState = getCookie(c, TRAKT_STATE_COOKIE)
    const verifier = getCookie(c, TRAKT_VERIFIER_COOKIE)
    deleteCookie(c, TRAKT_STATE_COOKIE, { path: '/api/trakt', secure: deps.config.cookieSecure })
    deleteCookie(c, TRAKT_VERIFIER_COOKIE, { path: '/api/trakt', secure: deps.config.cookieSecure })
    if (!isValidOAuthState(cookieState, state)) {
      return c.redirect('/configure?trakt=state-error', 302)
    }
    if (c.req.query('error')) return c.redirect('/configure?trakt=denied', 302)
    const code = c.req.query('code')
    if (!code || !verifier || !deps.traktClient) return c.redirect('/configure?trakt=error', 302)

    try {
      const tokens = await deps.traktClient.exchangeCode(code, verifier)
      let username = 'Trakt user'
      try {
        username = await deps.traktClient.getUsername(tokens.access_token)
      } catch {
        deps.logger.warn('Trakt username lookup failed')
      }
      await saveTraktAccount(deps.db, {
        username,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: new Date(tokens.created_at * 1000 + tokens.expires_in * 1000).toISOString(),
      })
      if (deps.traktSync && await isTraktAutoSyncEnabled(deps.db)) {
        scheduleBackground(deps, deps.traktSync.syncNow())
      }
      return c.redirect('/configure?trakt=connected', 302)
    } catch (error) {
      deps.logger.warn('Trakt OAuth callback failed', {
        errorType: error instanceof TraktApiError ? error.status : 'internal',
      })
      return c.redirect('/configure?trakt=error', 302)
    }
  })

  router.post('/trakt/sync', gate, async (c) => {
    if (!deps.traktSync) return c.json({ error: 'Trakt Client ID is not configured.' }, 503)
    if (!await getTraktAccount(deps.db)) return c.json({ error: 'Connect a Trakt account first.' }, 409)
    try {
      return c.json({ result: await deps.traktSync.syncNow() })
    } catch (error) {
      return c.json({
        error: error instanceof TraktApiError && (error.status === 401 || error.status === 400)
          ? 'Trakt authorization expired. Reconnect your account.'
          : 'Trakt sync failed. Check the connection and try again.',
      }, 502)
    }
  })

  router.post('/trakt/disconnect', gate, async (c) => {
    const account = await getTraktAccount(deps.db)
    if (account && deps.traktClient) {
      try {
        await deps.traktClient.revokeToken(account.accessToken)
      } catch {
        // Clear local authorization even if Trakt is temporarily unavailable.
      }
    }
    await clearTraktAccount(deps.db)
    return c.json({ connected: false })
  })

  router.get('/install', ownerGate, async (c) => {
    let token = await getPrimaryTokenValue(deps.db)
    if (!token && !await hasAnyToken(deps.db)) {
      token = generateToken()
      await regeneratePrimaryToken(deps.db, hashToken(token), deps.clock().toISOString(), token)
    }
    return c.json({ installUrl: token ? buildInstallUrl(deps.config.baseUrl, token) : null })
  })

  router.post('/install', ownerGate, async (c) => {
    const now = deps.clock().toISOString()
    const token = generateToken()
    await regeneratePrimaryToken(deps.db, hashToken(token), now, token)
    return c.json({ installUrl: buildInstallUrl(deps.config.baseUrl, token) })
  })

  router.post('/session/logout', (c) => {
    deleteCookie(c, GATE_COOKIE, { path: '/', secure: deps.config.cookieSecure })
    return c.json({ unlocked: false })
  })

  router.post('/session/unlock', async (c) => {
    const parsedBody = passwordBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) {
      return c.json({ error: 'invalid request' }, 400)
    }

    const now = deps.clock().toISOString()
    if (!allowUnlock(rateLimitKey(c), nowAsMillis(now))) {
      return c.json({ error: 'rate limit exceeded' }, 429)
    }

    if (!await checkDashboardPassword(parsedBody.data.password, gateDeps)) {
      return c.json({ error: 'invalid password' }, 401)
    }

    setGateCookie(c, gateDeps)
    return c.json({ unlocked: true })
  })

  router.get('/calendar', gate, async (c) => {
    const today = dayInTimeZone(deps.clock().toISOString(), deps.config.tz)
    const rawMonth = c.req.query('month')
    const month = rawMonth === undefined || rawMonth === '' ? today.slice(0, 7) : rawMonth
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return c.json({ error: 'invalid month' }, 400)
    }
    const tokenId = await getPrimaryTrackingId(deps.db)
    const followed = await listFollowedSeries(deps.db, tokenId)
    let index = 0
    await Promise.all(Array.from({ length: Math.min(4, followed.length) }, async () => {
      while (index < followed.length) {
        const entry = followed[index++]
        if (entry) await deps.metadata.ensure('series', entry.metaId)
      }
    }))
    const items = await getItemsByIds(deps.db, followed.map((entry) => entry.metaId))
    const completedIds = await getCompletedMetaIds(
      deps.db,
      tokenId,
      followed.map((entry) => ({ type: 'series' as const, metaId: entry.metaId })),
      today,
    )
    const watchedVideoIds = new Set(
      (await listAllProgress(deps.db, tokenId))
        .filter((row) => row.state === 'watched')
        .map((row) => row.videoId),
    )
    return c.json(buildCalendarPayload(
      month,
      today,
      followed,
      items as Map<string, CachedMeta | null>,
      completedIds,
      watchedVideoIds,
    ))
  })

  router.get('/search', gate, async (c) => {
    const parsed = searchQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      return c.json({ error: 'invalid search query' }, 400)
    }
    const apiKey = await getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey)
    if (!apiKey) {
      return c.json({ error: 'TMDB is not configured' }, 503)
    }
    const results = await fetchSearchWithTmdb(
      parsed.data.q,
      parsed.data.page,
      apiKey,
      c.req.raw.signal,
      deps.logger,
    )
    if (!results) {
      return c.json({ error: 'Unable to search TMDB' }, 502)
    }
    const completedIds = await completedTmdbIds(
      deps.db,
      await getPrimaryTrackingId(deps.db),
      results.results.flatMap((result) => result.kind === 'title'
        ? [{ tmdbId: result.tmdbId, title: result.title, year: result.year }]
        : []),
    )
    return c.json({
      query: parsed.data.q,
      ...results,
      results: results.results.map((result) =>
        result.kind === 'title' && completedIds.has(result.tmdbId)
          ? { ...result, watched: true }
          : result),
    })
  })

  router.patch('/watchlist', gate, async (c) => {
    const parsed = watchlistVisibilitySchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    await setWatchlistEnabled(deps.db, parsed.data.enabled, deps.clock().toISOString())
    return c.json({ enabled: parsed.data.enabled })
  })

  router.get('/watchlist', gate, async (c) => {
    const tokenId = await getPrimaryTrackingId(deps.db)
    await pruneWatchedFromWatchlist(deps.db, tokenId)
    const entries = await listWatchlistItems(deps.db, tokenId)
    const prefetched = await getItemsByIds(deps.db, entries.map((entry) => entry.metaId))
    let index = 0
    await Promise.all(Array.from({ length: Math.min(4, entries.length) }, async () => {
      while (index < entries.length) {
        const entry = entries[index++]
        if (!entry || prefetched.has(entry.metaId)) continue
        await deps.metadata.ensure(entry.type, entry.metaId)
      }
    }))
    const cachedById = await getItemsByIds(deps.db, entries.map((entry) => entry.metaId))
    const items = entries.map((entry) => {
      const cached = cachedById.get(entry.metaId)
      return {
        metaId: entry.metaId,
        type: entry.type,
        name: cached?.name ?? entry.metaId,
        poster: cached?.poster ?? null,
        background: cached?.background ?? null,
        releaseInfo: cached?.releaseInfo ?? null,
        addedAt: entry.addedAt,
      }
    })
    return c.json({ items })
  })

  const ownedCatalog = async (c: Context<AppEnv>) => {
    const rawId = c.req.param('id')
    if (!rawId || !/^[1-9]\d*$/.test(rawId)) return null
    const catalog = await getCustomCatalog(deps.db, Number(rawId))
    return catalog && catalog.tokenId === await getPrimaryTrackingId(deps.db) ? catalog : null
  }

  router.get('/catalogs', gate, async (c) => {
    const rawType = c.req.query('type')
    const type = rawType === 'movie' || rawType === 'series' ? rawType : undefined
    const metaId = c.req.query('metaId')?.trim() || undefined
    const tokenId = await getPrimaryTrackingId(deps.db)
    const baseCatalogs = await listCustomCatalogs(deps.db, tokenId, type)
    const catalogs = metaId
      ? await Promise.all(baseCatalogs.map(async (catalog) => ({
        ...catalog,
        contains: await catalogContainsItem(deps.db, catalog.id, metaId),
      })))
      : baseCatalogs
    const [watchlistPosition, watchlistEnabled, watchlisted] = await Promise.all([
      getWatchlistPosition(deps.db),
      isWatchlistEnabled(deps.db),
      metaId ? isInWatchlist(deps.db, tokenId, metaId) : Promise.resolve(undefined),
    ])
    return c.json({
      catalogs,
      watchlistPosition,
      watchlistEnabled,
      ...(metaId ? { watchlisted } : {}),
    })
  })

  router.post('/catalogs', gate, async (c) => {
    const parsed = catalogBodySchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const tokenId = await getPrimaryTrackingId(deps.db)
    const duplicate = (await listCustomCatalogs(deps.db, tokenId)).some(
      (catalog) => catalog.name.toLowerCase() === parsed.data.name.toLowerCase(),
    )
    if (duplicate) return c.json({ error: 'catalog name already exists' }, 409)
    return c.json({
      catalog: await createCustomCatalog(
        deps.db,
        tokenId,
        parsed.data.name,
        parsed.data.type,
        deps.clock().toISOString(),
      ),
    }, 201)
  })

  router.patch('/catalogs/:id', gate, async (c) => {
    const catalog = await ownedCatalog(c)
    if (!catalog) return c.json({ error: 'not found' }, 404)
    const parsed = catalogPatchSchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const now = deps.clock().toISOString()
    if (parsed.data.name !== undefined) {
      await renameCustomCatalog(deps.db, catalog.tokenId, catalog.id, parsed.data.name, now)
    }
    if (parsed.data.enabled !== undefined) {
      await setCatalogEnabled(deps.db, catalog.tokenId, catalog.id, parsed.data.enabled, now)
    }
    return c.json({ catalog: await getCustomCatalog(deps.db, catalog.id) })
  })

  router.post('/catalogs/reorder', gate, async (c) => {
    const parsed = catalogOrderSchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const tokenId = await getPrimaryTrackingId(deps.db)
    const ids = parsed.data.ids
    if (!await reorderCatalogs(deps.db, tokenId, ids)) {
      return c.json({ error: 'not found' }, 404)
    }
    const watchlistIndex = ids.indexOf(0)
    if (watchlistIndex >= 0) await setWatchlistPosition(deps.db, watchlistIndex, deps.clock().toISOString())
    const [catalogs, watchlistPosition, watchlistEnabled] = await Promise.all([
      listCustomCatalogs(deps.db, tokenId),
      getWatchlistPosition(deps.db),
      isWatchlistEnabled(deps.db),
    ])
    return c.json({ catalogs, watchlistPosition, watchlistEnabled })
  })

  router.post('/catalogs/bulk', gate, async (c) => {
    const parsed = catalogBulkSchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const tokenId = await getPrimaryTrackingId(deps.db)
    const owned = new Set((await listCustomCatalogs(deps.db, tokenId)).map((catalog) => catalog.id))
    if (parsed.data.ids.some((id) => !owned.has(id))) {
      return c.json({ error: 'not found' }, 404)
    }
    const now = deps.clock().toISOString()
    // A single batch keeps bulk edits atomic without interactive transactions.
    const statements = parsed.data.ids.flatMap((id) => parsed.data.action === 'delete'
      ? deleteCustomCatalogStatements(tokenId, id)
      : [setCatalogEnabledStatement(tokenId, id, parsed.data.action === 'enable', now)])
    await deps.db.batch(statements)
    return c.json({ catalogs: await listCustomCatalogs(deps.db, tokenId) })
  })

  router.post('/catalogs/:id/import', gate, async (c) => {
    const catalog = await ownedCatalog(c)
    if (!catalog) return c.json({ error: 'not found' }, 404)
    const parsed = catalogImportSchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const source = parseMdblistUrl(parsed.data.url)
    if (!source) return c.json({ error: 'invalid MDBList URL' }, 400)
    const apiKey = await getEffectiveMdblistApiKey(deps.db, deps.config.mdblistApiKey)
    if (!apiKey) return c.json({ error: 'MDBList is not configured' }, 503)

    const url = new URL(
      `https://api.mdblist.com/lists/${encodeURIComponent(source.username)}/${encodeURIComponent(source.slug)}/items`,
    )
    url.searchParams.set('apikey', apiKey)
    url.searchParams.set('unified', 'true')
    url.searchParams.set('limit', '1000')
    let payload: unknown
    try {
      const res = await fetch(url, { signal: c.req.raw.signal })
      if (!res.ok) return c.json({ error: 'Unable to load the MDBList playlist' }, 502)
      payload = await res.json()
    } catch {
      return c.json({ error: 'Unable to load the MDBList playlist' }, 502)
    }
    const items = Array.isArray(payload)
      ? payload
      : typeof payload === 'object' && payload !== null && Array.isArray((payload as { items?: unknown }).items)
        ? (payload as { items: unknown[] }).items
        : null
    if (!items) return c.json({ error: 'Unable to load the MDBList playlist' }, 502)

    const now = deps.clock().toISOString()
    let imported = 0
    let skipped = 0
    for (const entry of items) {
      const record = typeof entry === 'object' && entry !== null ? entry as Record<string, unknown> : null
      const imdbId = typeof record?.imdb_id === 'string' ? record.imdb_id.trim() : ''
      const media = typeof record?.mediatype === 'string' ? record.mediatype : null
      const itemType = media === 'movie' ? 'movie' : media === 'show' || media === 'series' ? 'series' : null
      if (!imdbId || (itemType !== null && itemType !== catalog.type)) {
        skipped += 1
        continue
      }
      await addCatalogItem(deps.db, catalog.id, imdbId, now)
      imported += 1
    }
    return c.json({ imported, skipped })
  })

  router.delete('/catalogs/:id', gate, async (c) => {
    const catalog = await ownedCatalog(c)
    if (!catalog) return c.json({ error: 'not found' }, 404)
    await deleteCustomCatalog(deps.db, catalog.tokenId, catalog.id)
    return c.json({ deleted: true })
  })

  router.get('/catalogs/:id/items', gate, async (c) => {
    const catalog = await ownedCatalog(c)
    if (!catalog) return c.json({ error: 'not found' }, 404)
    const entries = await listCatalogItems(deps.db, catalog.id)
    const cachedById = await getItemsByIds(deps.db, entries.map((entry) => entry.metaId))
    return c.json({
      items: entries.map((entry) => {
        const cached = cachedById.get(entry.metaId)
        return {
          metaId: entry.metaId,
          name: cached?.name ?? entry.metaId,
          poster: cached?.poster ?? null,
          releaseInfo: cached?.releaseInfo ?? null,
          type: cached?.type ?? catalog.type,
        }
      }),
    })
  })

  router.post('/catalogs/:id/items', gate, async (c) => {
    const catalog = await ownedCatalog(c)
    if (!catalog) return c.json({ error: 'not found' }, 404)
    const parsed = catalogItemSchema.safeParse(await getJsonBody(c))
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const meta = await deps.metadata.ensure(catalog.type, parsed.data.metaId)
    if (!meta || meta.type !== catalog.type) return c.json({ error: 'title not found' }, 400)
    await addCatalogItem(deps.db, catalog.id, parsed.data.metaId, deps.clock().toISOString())
    return c.json({ added: true })
  })

  router.delete('/catalogs/:id/items/:metaId', gate, async (c) => {
    const catalog = await ownedCatalog(c)
    if (!catalog) return c.json({ error: 'not found' }, 404)
    return c.json({ removed: await removeCatalogItem(deps.db, catalog.id, c.req.param('metaId')) })
  })

  router.put('/items/:type/:id/follow', gate, async (c) => {
    const params = parseTitleParams(c)
    if (!params || params.type !== 'series') return c.json({ error: 'invalid media type' }, 400)
    const parsedBody = followBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) return c.json({ error: 'invalid request' }, 400)
    await setSeriesFollow(
      deps.db,
      await getPrimaryTrackingId(deps.db),
      params.id,
      parsedBody.data.following,
      deps.clock().toISOString(),
    )
    return c.json({ following: parsedBody.data.following })
  })

  router.put('/items/:type/:id/watched', gate, async (c) => {
    const params = parseTitleParams(c)
    if (!params) return c.json({ error: 'invalid media type' }, 400)
    const parsedBody = watchedBodySchema.safeParse(await getJsonBody(c))
    if (!parsedBody.success) return c.json({ error: 'invalid request' }, 400)
    const videoIds = parsedBody.data.videoIds ?? []
    if (!videoIds.every((videoId) => videoId === params.id || videoId.startsWith(`${params.id}:`))) {
      return c.json({ error: 'invalid video id' }, 400)
    }
    await applyLibraryEvent(deps, {
      tokenId: await getPrimaryTrackingId(deps.db),
      type: params.type,
      metaId: params.id,
      action: parsedBody.data.watched ? 'watched' : 'unwatched',
      videoIds,
      now: deps.clock().toISOString(),
    })
    return c.json({ watched: parsedBody.data.watched })
  })

  router.put('/watchlist/:type/:id', gate, async (c) => {
    const params = parseTitleParams(c)
    if (!params) return c.json({ error: 'invalid media type' }, 400)
    const tokenId = await getPrimaryTrackingId(deps.db)
    if (await isItemWatched(deps.db, tokenId, params.type, params.id)) {
      await removeFromWatchlist(deps.db, tokenId, params.id)
      return c.json({ error: 'This title is already marked watched.' }, 409)
    }
    await addToWatchlist(deps.db, tokenId, params.type, params.id, deps.clock().toISOString())
    return c.json({ watchlisted: true })
  })

  router.delete('/watchlist/:type/:id', gate, async (c) => {
    const params = parseTitleParams(c)
    if (!params) return c.json({ error: 'invalid media type' }, 400)
    await removeFromWatchlist(deps.db, await getPrimaryTrackingId(deps.db), params.id)
    return c.json({ watchlisted: false })
  })

  router.delete('/history/continue/:id', gate, async (c) => {
    const metaId = c.req.param('id').trim()
    if (!metaId) return c.json({ error: 'invalid title id' }, 400)
    await dismissContinueItem(
      deps.db,
      await getPrimaryTrackingId(deps.db),
      metaId,
      deps.clock().toISOString(),
    )
    return c.json({ dismissed: true })
  })

  router.get('/stats', gate, async (c) => {
    const parsed = statsQuerySchema.safeParse({ period: c.req.query('period') ?? 'all' })
    if (!parsed.success) return c.json({ error: 'invalid request' }, 400)
    const tokenId = await getPrimaryTrackingId(deps.db)
    return c.json(await buildStats(deps.db, tokenId, parsed.data.period, deps.clock()))
  })

  router.get('/history', gate, async (c) => {
    const query = historyQuerySchema.safeParse(c.req.query())
    if (!query.success) {
      return c.json({ error: 'invalid query' }, 400)
    }

    const tokenId = await getPrimaryTrackingId(deps.db)
    const filter = c.req.query('filter') === 'recent' ? 'recent' : 'continue'
    const limit = filter === 'continue'
      ? Math.min(query.data.limit, CONTINUE_LIMIT_MAX)
      : query.data.limit
    let page = filter === 'continue' ? 1 : query.data.page
    let total = 0
    let totalPages = 1
    let entries: Array<{
      metaId: string
      type: MediaType
      row: ContinueItem | null
      mark?: { state: 'watched' | 'unwatched'; updatedAt: string }
      updatedAt: string
    }>

    if (filter === 'recent') {
      const entriesById = new Map<string, (typeof entries)[number]>()
      for (const row of await listRecent(deps.db, tokenId, null)) {
        entriesById.set(row.metaId, {
          metaId: row.metaId,
          type: row.type,
          row,
          updatedAt: row.updatedAt,
        })
      }
      const marks = await listMetaMarks(deps.db, tokenId)
      const markItems = await getItemsByIds(deps.db, marks.map((mark) => mark.metaId))
      for (const mark of marks) {
        const existing = entriesById.get(mark.metaId)
        if (existing && existing.updatedAt > mark.updatedAt) continue
        const cached = markItems.get(mark.metaId)
        entriesById.set(mark.metaId, {
          metaId: mark.metaId,
          type: existing?.type ?? cached?.type ?? 'series',
          row: existing?.row ?? null,
          mark: { state: mark.state, updatedAt: mark.updatedAt },
          updatedAt: mark.updatedAt,
        })
      }
      const all = [...entriesById.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      total = all.length
      totalPages = Math.max(1, Math.ceil(total / limit))
      page = Math.min(page, totalPages)
      entries = all.slice((page - 1) * limit, page * limit)
    } else {
      const rows = await listContinueWatching(deps.db, tokenId, limit)
      total = rows.length
      entries = rows.map((row) => ({
        metaId: row.metaId,
        type: row.type,
        row,
        updatedAt: row.updatedAt,
      }))
    }

    const [tmdbKey, mdblistKey] = await Promise.all([
      getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey),
      getEffectiveMdblistApiKey(deps.db, deps.config.mdblistApiKey),
    ])
    const tmdbKeyAvailable = tmdbKey !== null
    const mdblistKeyAvailable = mdblistKey !== null
    const ratingsAvailable = tmdbKeyAvailable || mdblistKeyAvailable
    const uniqueEntries = [...new Map(entries.map((entry) => [`${entry.type}:${entry.metaId}`, entry])).values()]
    const cachedById = await getItemsByIds(deps.db, entries.map((entry) => entry.metaId))
    const metadataRows = uniqueEntries.filter((entry) => {
      const cached = cachedById.get(entry.metaId)
      if (!cached || !cached.poster) return true
      const needsTmdb = !cached.tmdbCheckedAt && (entry.type === 'series' || tmdbKeyAvailable)
      const needsMdblist = mdblistKeyAvailable && !cached.mdblistCheckedAt
      return needsTmdb || needsMdblist
    })
    let metadataIndex = 0
    await Promise.all(Array.from({ length: Math.min(4, metadataRows.length) }, async () => {
      while (metadataIndex < metadataRows.length) {
        const entry = metadataRows[metadataIndex++]
        if (entry) await deps.metadata.ensure(entry.type, entry.metaId)
      }
    }))
    if (metadataRows.length > 0) {
      const refreshed = await getItemsByIds(deps.db, entries.map((entry) => entry.metaId))
      for (const [metaId, meta] of refreshed) cachedById.set(metaId, meta)
    }
    const completedIds = await getCompletedMetaIds(deps.db, tokenId, uniqueEntries)
    const progressByVideo = uniqueEntries.some((entry) => entry.type === 'series')
      ? new Map((await listAllProgress(deps.db, tokenId)).map((row) => [row.videoId, row]))
      : undefined
    const items = await Promise.all(entries.map(async (entry) => {
      const cached = cachedById.get(entry.metaId)
      if (entry.mark) {
        return {
          metaId: entry.metaId,
          type: entry.type,
          completed: completedIds.has(entry.metaId),
          name: cached?.name ?? entry.metaId,
          poster: cached?.poster ?? null,
          background: cached?.background ?? null,
          rating: ratingsAvailable ? cached?.scores?.tmdb ?? cached?.rating ?? null : null,
          episodeStillUrl: null,
          episodeRating: null,
          nextEpisode: entry.type === 'series'
            ? await getUpcomingEpisodeForWatchedSeries(deps.db, tokenId, cached ?? null, progressByVideo)
            : null,
          season: null,
          episode: null,
          episodeTitle: null,
          positionMs: 0,
          durationMs: 0,
          progressPercent: entry.mark.state === 'watched' ? 100 : 0,
          progress: entry.mark.state === 'watched' ? 1 : 0,
          state: entry.mark.state === 'watched' ? 'watched' as const : 'in_progress' as const,
          updatedAt: entry.mark.updatedAt,
          day: dayInTimeZone(entry.mark.updatedAt, deps.config.tz),
        }
      }
      const row = entry.row!
      const currentVideo = row.type === 'series' && row.season !== null && row.episode !== null
        ? cached?.videos?.find((video) => video.season === row.season && video.episode === row.episode)
        : null
      return {
        metaId: row.metaId,
        type: row.type,
        completed: completedIds.has(row.metaId),
        name: cached?.name ?? row.metaId,
        poster: cached?.poster ?? null,
        background: cached?.background ?? null,
        rating: ratingsAvailable ? cached?.scores?.tmdb ?? cached?.rating ?? null : null,
        episodeStillUrl: currentVideo?.stillUrl ?? null,
        episodeRating: ratingsAvailable ? averageEpisodeRating(currentVideo ?? {}) : null,
        nextEpisode: row.type === 'series'
          ? await getUpcomingEpisodeForWatchedSeries(deps.db, tokenId, cached ?? null, progressByVideo)
          : null,
        season: row.season,
        episode: row.episode,
        episodeTitle: row.episodeTitle,
        positionMs: row.positionMs,
        durationMs: row.durationMs,
        progress: row.progressPercent != null
          ? row.progressPercent / 100
          : row.durationMs > 0 ? row.positionMs / row.durationMs : 0,
        state: row.state,
        updatedAt: row.updatedAt,
        day: dayInTimeZone(row.updatedAt, deps.config.tz),
      }
    }))

    return c.json({
      today: dayInTimeZone(deps.clock().toISOString(), deps.config.tz),
      items,
      page,
      pageSize: limit,
      total,
      totalPages,
    })
  })

  router.get('/items/:type/:id/similar', gate, async (c) => {
    const requestedType = c.req.param('type')
    if (requestedType !== 'movie' && requestedType !== 'series') {
      return c.json({ error: 'invalid media type' }, 400)
    }
    const apiKey = await getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey)
    if (!apiKey) {
      return c.json({ error: 'TMDB is not configured' }, 503)
    }
    const results = await fetchTitleRecommendationsWithTmdb(
      requestedType,
      c.req.param('id'),
      apiKey,
      c.req.raw.signal,
      deps.logger,
    )
    if (results === null) {
      return c.json({ error: 'Unable to load similar titles' }, 502)
    }
    const completedIds = await completedTmdbIds(
      deps.db,
      await getPrimaryTrackingId(deps.db),
      results.map((title) => ({ tmdbId: title.tmdbId, title: title.title, year: title.year })),
    )
    return c.json({
      results: results.map((title) => completedIds.has(title.tmdbId)
        ? { ...title, watched: true }
        : title),
    })
  })

  router.get('/items/:type/:id/trailers', gate, async (c) => {
    const requestedType = c.req.param('type')
    if (requestedType !== 'movie' && requestedType !== 'series') {
      return c.json({ error: 'invalid media type' }, 400)
    }
    const apiKey = await getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey)
    if (!apiKey) {
      return c.json({ error: 'TMDB is not configured' }, 503)
    }
    const trailers = await fetchTitleTrailersWithTmdb(
      requestedType,
      c.req.param('id'),
      apiKey,
      c.req.raw.signal,
      deps.logger,
    )
    if (trailers === null) {
      return c.json({ error: 'Unable to load trailers' }, 502)
    }
    return c.json({ trailers })
  })

  router.get('/items/:type/:id', gate, async (c) => {
    const requestedType = c.req.param('type')
    if (requestedType !== 'movie' && requestedType !== 'series') {
      return c.json({ error: 'invalid media type' }, 400)
    }
    const type: MediaType = requestedType
    const metaId = c.req.param('id')
    const [tmdbKey, mdblistKey] = await Promise.all([
      getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey),
      getEffectiveMdblistApiKey(deps.db, deps.config.mdblistApiKey),
    ])
    const tmdbKeyAvailable = tmdbKey !== null
    const mdblistKeyAvailable = mdblistKey !== null
    const ratingsAvailable = tmdbKeyAvailable || mdblistKeyAvailable
    if (ratingsAvailable) {
      await deps.metadata.ensure(type, metaId)
    }
    const tokenId = await getPrimaryTrackingId(deps.db)
    const cached = await getItem(deps.db, metaId)
    const rows = await listItemProgress(deps.db, tokenId, metaId)
    const mark = type === 'series' ? await getMetaMarkRecord(deps.db, tokenId, metaId) : null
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
          progressPercent: mark.state === 'watched' ? 100 : 0,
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
      overview: string | null
      stillUrl: string | null
      airDate: string | null
      rating: number | null
      positionMs: number
      durationMs: number
      state: 'in_progress' | 'watched'
      progress: number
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
            overview: video.overview ?? null,
            stillUrl: video.stillUrl ?? null,
            airDate: video.airDate ?? null,
            rating: ratingsAvailable ? averageEpisodeRating(video) : null,
            positionMs: progress?.positionMs ?? 0,
            durationMs: progress?.durationMs ?? 0,
            state: progress?.state ?? 'in_progress',
            progress: progress?.state === 'watched'
              ? 1
              : progress?.progressPercent != null
                ? progress.progressPercent / 100
                : progress?.durationMs ? progress.positionMs / progress.durationMs : 0,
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
            overview: null,
            stillUrl: null,
            airDate: null,
            rating: null,
            positionMs: progress.positionMs,
            durationMs: progress.durationMs,
            state: progress.state,
            progress: progress.state === 'watched'
              ? 1
              : progress.progressPercent != null
                ? progress.progressPercent / 100
                : progress.durationMs ? progress.positionMs / progress.durationMs : 0,
            updatedAt: progress.updatedAt,
          })
        }
      }
      episodes.sort((a, b) =>
        (a.season ?? Number.NEGATIVE_INFINITY) - (b.season ?? Number.NEGATIVE_INFINITY) ||
        (a.episode ?? Number.NEGATIVE_INFINITY) - (b.episode ?? Number.NEGATIVE_INFINITY),
      )
    }

    const watched = await isItemWatched(deps.db, tokenId, type, metaId)
    const today = dayInTimeZone(deps.clock().toISOString(), deps.config.tz)
    const airedEpisodes = episodes.filter((episode) =>
      (episode.season ?? 1) > 0 && episode.airDate !== null && episode.airDate <= today)
    const completed = type === 'movie'
      ? watched
      : airedEpisodes.length > 0 && airedEpisodes.every((episode) => episode.state === 'watched')
    const watchlisted = !watched && await isInWatchlist(deps.db, tokenId, metaId)
    const following = type === 'series'
      ? (await getSeriesFollow(deps.db, tokenId, metaId)) ?? rows.some((row) => row.state === 'watched')
      : undefined
    return c.json({
      item: {
        metaId,
        type,
        name: cached?.name ?? metaId,
        poster: cached?.poster ?? null,
        background: cached?.background ?? null,
        releaseInfo: cached?.releaseInfo ?? null,
        rating: tmdbKeyAvailable ? cached?.rating ?? null : null,
        scores: ratingsAvailable ? cached?.scores ?? null : null,
        details: tmdbKeyAvailable ? cached?.details ?? null : null,
        nextEpisode: cached?.nextEpisode ?? null,
        watchlisted,
        watched,
        completed,
        ...(type === 'series' ? { following } : {}),
        ...(markedState ? {
          state: markedState,
          updatedAt: markedUpdatedAt,
        } : {}),
      },
      episodes,
    })
  })

  router.get('/credits/:type/:tmdbId', gate, async (c) => {
    const requestedType = c.req.param('type')
    if (requestedType !== 'movie' && requestedType !== 'series') {
      return c.json({ error: 'invalid media type' }, 400)
    }
    const rawId = c.req.param('tmdbId')
    if (!/^[1-9]\d*$/.test(rawId)) {
      return c.json({ error: 'invalid title id' }, 400)
    }
    const tmdbId = Number(rawId)
    if (!Number.isSafeInteger(tmdbId)) {
      return c.json({ error: 'invalid title id' }, 400)
    }
    const apiKey = await getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey)
    if (!apiKey) {
      return c.json({ error: 'TMDB is not configured' }, 503)
    }
    const imdbId = await fetchTitleImdbIdWithTmdb(
      requestedType,
      tmdbId,
      apiKey,
      c.req.raw.signal,
      deps.logger,
    )
    if (!imdbId) {
      return c.json({ error: 'title not found' }, 404)
    }
    return c.json({ title: { type: requestedType, id: imdbId } })
  })

  router.get('/people/:id', gate, async (c) => {
    const rawId = c.req.param('id')
    if (!/^[1-9]\d*$/.test(rawId)) {
      return c.json({ error: 'invalid person id' }, 400)
    }
    const personId = Number(rawId)
    if (!Number.isSafeInteger(personId)) {
      return c.json({ error: 'invalid person id' }, 400)
    }
    const apiKey = await getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey)
    if (!apiKey) {
      return c.json({ error: 'TMDB is not configured' }, 503)
    }
    const person = await fetchPersonWithTmdb(personId, apiKey, c.req.raw.signal, deps.logger)
    if (!person) {
      return c.json({ error: 'person not found' }, 404)
    }
    const completedIds = await completedTmdbIds(
      deps.db,
      await getPrimaryTrackingId(deps.db),
      person.credits.map((credit) => ({ tmdbId: credit.tmdbId, title: credit.title, year: credit.year })),
    )
    return c.json({
      person: {
        ...person,
        credits: person.credits.map((credit) => completedIds.has(credit.tmdbId)
          ? { ...credit, watched: true }
          : credit),
      },
    })
  })

  router.get('/companies/:id', gate, async (c) => {
    const rawId = c.req.param('id')
    if (!/^[1-9]\d*$/.test(rawId)) {
      return c.json({ error: 'invalid company id' }, 400)
    }
    const companyId = Number(rawId)
    if (!Number.isSafeInteger(companyId)) {
      return c.json({ error: 'invalid company id' }, 400)
    }
    const apiKey = await getEffectiveTmdbApiKey(deps.db, deps.config.tmdbApiKey)
    if (!apiKey) {
      return c.json({ error: 'TMDB is not configured' }, 503)
    }
    const company = await fetchCompanyWithTmdb(companyId, apiKey, c.req.raw.signal, deps.logger)
    if (!company) {
      return c.json({ error: 'company not found' }, 404)
    }
    const completedIds = await completedTmdbIds(
      deps.db,
      await getPrimaryTrackingId(deps.db),
      company.credits.map((credit) => ({ tmdbId: credit.tmdbId, title: credit.title, year: credit.year })),
    )
    return c.json({
      company: {
        ...company,
        credits: company.credits.map((credit) => completedIds.has(credit.tmdbId)
          ? { ...credit, watched: true }
          : credit),
      },
    })
  })

  return router
}

function nowAsMillis(iso: string): number {
  return Date.parse(iso)
}
