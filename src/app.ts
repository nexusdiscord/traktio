import cookieParser from 'cookie-parser'
import express, { type Express } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { getRouter } from 'stremio-addon-sdk'
import { createAddonInterface } from './addon/handlers'
import type { Deps } from './deps'
import { createApiRouter } from './web/routes'

export function createApp(deps: Deps): Express {
  const app = express()
  app.set('trust proxy', deps.config.trustProxy)
  app.use(express.json({ limit: '32kb' }))
  app.use(cookieParser())

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true })
  })

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store')
    next()
  }, createApiRouter(deps))
  app.use((req, res, next) => {
    // Resource paths are matched case-insensitively by the SDK router, so the
    // no-store boundary must be too; otherwise `.JSON` can be cached.
    if (req.method === 'GET' && /\.json$/i.test(req.path)) {
      res.setHeader('Cache-Control', 'private, no-store')
    }
    next()
  })
  app.use(getRouter(createAddonInterface(deps)))
  app.use(express.static(deps.config.webDistPath))

  app.get(['/', '/configure', '/dashboard'], (_req, res) => {
    const indexPath = path.resolve(deps.config.webDistPath, 'index.html')
    if (!fs.existsSync(indexPath)) {
      res.status(404).json({ error: 'not found' })
      return
    }
    res.sendFile(indexPath)
  })

  app.use((_req, res) => {
    res.status(404).json({ error: 'not found' })
  })

  app.use((error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const errorInfo = typeof error === 'object' && error !== null
      ? error as { status?: unknown; type?: unknown }
      : {}
    const status = errorInfo.status === 400 ? 400 : errorInfo.status === 413 ? 413 : 500
    const segments = req.path.split('/').filter(Boolean)
    const resource = segments.find((segment) =>
      ['catalog', 'player', 'library', 'meta', 'stream', 'subtitles'].includes(segment),
    )
    const route = req.path.startsWith('/api/') ? '/api'
      : resource ? `/addon/${resource}`
        : req.path.endsWith('/manifest.json') ? '/manifest.json'
          : req.path === '/healthz' ? '/healthz' : '/web'
    deps.logger.error('http request failed', {
      method: req.method,
      route,
      status,
      errorType: typeof errorInfo.type === 'string' ? errorInfo.type : 'internal',
    })
    if (!res.headersSent) {
      res.status(status).json({
        error: status === 400 ? 'invalid request'
          : status === 413 ? 'request too large'
            : 'internal server error',
      })
    }
  })

  return app
}
