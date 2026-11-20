import cookieParser from 'cookie-parser'
import express, { type Express } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { getRouter } from 'stremio-addon-sdk'
import { createAddonInterface } from './addon/handlers'
import type { Deps } from './deps'
import { redactConfigPath } from './logger'
import { createApiRouter } from './web/routes'

export function createApp(deps: Deps): Express {
  const app = express()
  app.set('trust proxy', deps.config.trustProxy)
  app.use(express.json({ limit: '32kb' }))
  app.use(cookieParser())

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true })
  })

  app.use('/api', createApiRouter(deps))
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
    deps.logger.error('http request failed', {
      path: redactConfigPath(req.url),
      error: error instanceof Error ? error.message : String(error),
    })
    if (!res.headersSent) {
      res.status(500).json({ error: 'internal server error' })
    }
  })

  return app
}
