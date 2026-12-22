import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { AddonInterface } from 'stremio-addon-sdk'
import { listCustomCatalogs } from '../db/catalogs'
import { getWatchlistPosition, isWatchlistEnabled } from '../db/settings'
import { findPrimaryTrackingIdByRawToken } from '../db/tokens'
import type { AppEnv, Deps } from '../deps'
import { sqliteErrorFields, type Logger } from '../logger'

const JSON_CONTENT_TYPE = 'application/json; charset=utf-8'
const CACHE_HEADERS = {
  cacheMaxAge: 'max-age',
  staleRevalidate: 'stale-while-revalidate',
  staleError: 'stale-if-error',
} as const

function registeredResources(addon: AddonInterface): Set<string> {
  const resources = new Set<string>()
  if (addon.manifest.catalogs.length > 0) resources.add('catalog')
  for (const resource of addon.manifest.resources) {
    resources.add(typeof resource === 'string' ? resource : resource.name)
  }
  return new Set([...resources].map((resource) => resource.toLowerCase()))
}

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

function parseConfig(segment: string | undefined): unknown {
  if (!segment) return undefined
  try {
    return JSON.parse(decode(segment) ?? '')
  } catch {
    // Match the SDK: a present but invalid config is passed to handlers as false.
    return false
  }
}

function parseExtra(extraText: string): Record<string, string> {
  const extra: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(extraText)) {
    extra[key] = value
  }
  return extra
}

function getCacheControl(response: unknown): string | null {
  if (typeof response !== 'object' || response === null) return null
  const directives: string[] = []
  const record = response as Record<string, unknown>
  for (const [property, directive] of Object.entries(CACHE_HEADERS)) {
    const value = record[property]
    if (!Number.isInteger(value)) continue
    if ((value as number) > 365 * 24 * 60 * 60) {
      console.warn(`${property} set to more then 1 year, be advised that cache times are in seconds, not milliseconds.`)
    }
    directives.push(`${directive}=${value}`)
  }
  return directives.length > 0 ? `${directives.join(', ')}, public` : null
}

async function configuredManifest(addon: AddonInterface, config: string | undefined, deps: Deps) {
  const manifest = addon.manifest
  if (!config || !(manifest.config?.length) ||
      !(manifest.behaviorHints?.configurationRequired || manifest.behaviorHints?.configurable)) {
    return manifest
  }
  const configured = { ...manifest, behaviorHints: { ...manifest.behaviorHints } }
  delete configured.behaviorHints.configurationRequired
  delete configured.behaviorHints.configurable

  const parsed = parseConfig(config)
  const token = typeof parsed === 'object' && parsed !== null
    ? (parsed as Record<string, unknown>).token
    : undefined
  if (typeof token === 'string') {
    const tokenId = await findPrimaryTrackingIdByRawToken(deps.db, token, deps.clock().toISOString())
    if (tokenId !== null) {
      const watchlistPosition = await getWatchlistPosition(deps.db)
      const entries: Array<{ type: string; id: string; name: string; position: number; orderId: number }> = []
      if (await isWatchlistEnabled(deps.db)) {
        entries.push(
          { type: 'movie', id: 'traktio-watchlist-movie', name: 'Watchlist', position: watchlistPosition, orderId: 0 },
          { type: 'series', id: 'traktio-watchlist-series', name: 'Watchlist', position: watchlistPosition, orderId: 0 },
        )
      }
      for (const catalog of await listCustomCatalogs(deps.db, tokenId)) {
        if (!catalog.enabled) continue
        entries.push({
          type: catalog.type,
          id: `traktio-custom-${catalog.id}`,
          name: catalog.name,
          position: catalog.position,
          orderId: catalog.id,
        })
      }
      configured.catalogs = entries
        .sort((a, b) => a.position - b.position || a.orderId - b.orderId)
        .map(({ type, id, name }) => ({ type, id, name }))
    }
  }
  return configured
}

export function createStremioRouter(addon: AddonInterface, logger: Logger, deps: Deps): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const resources = registeredResources(addon)
  const supportsConfig = (addon.manifest.config?.length ?? 0) > 0
  router.use('*', cors({ origin: '*' }))

  router.get('*', async (c, next) => {
    const segments = new URL(c.req.url).pathname.split('/').filter(Boolean)

    if (segments.at(-1)?.toLowerCase() === 'manifest.json' &&
        (segments.length === 1 || (segments.length === 2 && supportsConfig))) {
      const configSegment = segments.length === 2 ? segments[0] : undefined
      return c.json(await configuredManifest(addon, configSegment, deps), 200, { 'Content-Type': JSON_CONTENT_TYPE })
    }

    const hasConfig = supportsConfig && !resources.has(decode(segments[0] ?? '')?.toLowerCase() ?? '') &&
      resources.has(decode(segments[1] ?? '')?.toLowerCase() ?? '')
    const offset = hasConfig ? 1 : 0
    const route = segments.slice(offset)
    const jsonSegment = route.length === 3 ? route[2] : route[3]
    if ((route.length !== 3 && route.length !== 4) ||
        !resources.has(decode(route[0])?.toLowerCase() ?? '') ||
        !jsonSegment?.toLowerCase().endsWith('.json')) {
      return next()
    }

    const resource = decode(route[0])
    const type = decode(route[1])
    const idPart = route[2]
    const id = decode(route.length === 3 ? idPart.slice(0, -5) : idPart)
    const extraPart = route.length === 4 ? route[3] : undefined
    if (!resource || !type || id === null || (extraPart !== undefined && !extraPart.toLowerCase().endsWith('.json'))) {
      return next()
    }

    const extraText = extraPart?.slice(0, -5) ?? ''
    const extra = extraPart ? parseExtra(extraText) : {}
    const config = parseConfig(hasConfig ? segments[0] : undefined)

    try {
      const result = await addon.get(resource, type, id, extra, config as Record<string, unknown> | undefined)
      const cacheControl = getCacheControl(result)
      if (cacheControl) c.header('Cache-Control', cacheControl)
      if (typeof result === 'object' && result !== null &&
          typeof (result as Record<string, unknown>).redirect === 'string' &&
          (result as { redirect: string }).redirect.length > 0) {
        return c.redirect((result as { redirect: string }).redirect, 307)
      }
      return c.json(result, 200, { 'Content-Type': JSON_CONTENT_TYPE })
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'noHandler' in error && Boolean(error.noHandler)) {
        return next()
      }
      logger.error('stremio request failed', {
        route: `/addon/${resource}`,
        errorType: error instanceof Error ? error.name : 'internal',
        ...sqliteErrorFields(error),
      })
      return c.json({ err: 'handler error' }, 500, { 'Content-Type': JSON_CONTENT_TYPE })
    }
  })

  return router
}
