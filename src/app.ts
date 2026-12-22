import { Hono } from 'hono'
import path from 'node:path'
import { createCoreApp } from './coreApp'
import type { AppEnv, Deps } from './deps'

const SPA_PATHS = new Set(['/', '/configure', '/dashboard', '/calendar', '/catalog', '/stats', '/search'])
const SPA_PREFIXES = ['/title/', '/person/', '/company/']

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
  const app = createCoreApp(deps)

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

  return app
}