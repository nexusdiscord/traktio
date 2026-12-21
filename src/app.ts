import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import path from 'node:path'
import { createAddonInterface } from './addon/handlers'
import { createStremioRouter } from './addon/router'
import type { AppEnv, Deps } from './deps'
import { sqliteErrorFields } from './logger'
import { createApiRouter } from './web/routes'

const SPA_PATHS = new Set(['/', '/configure', '/dashboard', '/calendar', '/catalog', '/stats', '/search'])
const SPA_PREFIXES = ['/title/', '/person/', '/company/']

function getErrorStatus(error: unknown): 400 | 413 | 500 {
  if (typeof error !== 'object' || error === null) return 500
  const details = error as { status?: unknown; statusCode?: unknown; type?: unknown }
  if (details.status === 400 || details.statusCode === 400 || details.type === 'entity.parse.failed') return 400
  if (details.status === 413 || details.statusCode === 413 || details.type === 'entity.too.large') return 413
  return 500
}

function normalizeErrorRoute(pathname: string): string {
  if (pathname === '/healthz') return pathname
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const [prefix, route] = pathname.split('/').filter(Boolean)
    return route ? `/${prefix}/${route}` : '/api'
  }
  const segments = pathname.split('/').filter(Boolean)
  const resource = segments.find((segment) =>
    ['catalog', 'player', 'library', 'meta', 'stream', 'subtitles'].includes(segment.toLowerCase()),
  )
  if (resource) return `/addon/${resource.toLowerCase()}`
  if (pathname.toLowerCase().endsWith('/manifest.json')) return '/manifest.json'
  return '/web'
}

async function staticFile(deps: Deps, pathname: string): Promise<Bun.BunFile | null> {
  let segments: string[]
  try {
    segments = pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return null
  }
  if (segments.some((segment) => segment === '.' || segment === '..' || segment.includes('\\') || segment.includes('/'))) {
    return null
  }
  const root = path.resolve(deps.config.webDistPath)
  const filePath = path.resolve(root, ...segments)
  const relative = path.relative(root, filePath)
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return null
  const file = Bun.file(filePath)
  return await file.exists() ? file : null
}

export function createApp(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use('*', bodyLimit({ maxSize: 32 * 1024 }))
  app.use('/api', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    await next()
  })
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    await next()
  })
  app.use('*', async (c, next) => {
    if (c.req.method === 'GET' && /\.json$/i.test(new URL(c.req.url).pathname)) {
      c.header('Cache-Control', 'private, no-store')
    }
    await next()
  })

  app.get('/healthz', (c) => c.json({ ok: true }))
  app.route('/api', createApiRouter(deps))
  app.route('/', createStremioRouter(createAddonInterface(deps), deps.logger, deps))

  app.get('*', async (c) => {
    const pathname = new URL(c.req.url).pathname
    const file = await staticFile(deps, pathname)
    if (file) return c.body(file, 200, { 'Content-Type': file.type || 'application/octet-stream' })

    if (SPA_PATHS.has(pathname) || SPA_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      const indexFile = Bun.file(path.resolve(deps.config.webDistPath, 'index.html'))
      if (await indexFile.exists()) {
        return c.body(indexFile, 200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        })
      }
    }
    return c.json({ error: 'not found' }, 404)
  })

  app.notFound((c) => c.json({ error: 'not found' }, 404))
  app.onError((error, c) => {
    const status = getErrorStatus(error)
    deps.logger.error('http request failed', {
      method: c.req.method,
      route: normalizeErrorRoute(new URL(c.req.url).pathname),
      status,
      errorType: error instanceof Error && error.name === 'SQLiteError'
        ? error.name
        : typeof error === 'object' && error !== null &&
        typeof (error as unknown as { type?: unknown }).type === 'string'
        ? (error as unknown as { type: string }).type
        : 'internal',
      ...sqliteErrorFields(error),
    })
    return c.json({
      error: status === 400 ? 'invalid request'
        : status === 413 ? 'request too large'
          : 'internal server error',
    }, status)
  })

  return app
}
