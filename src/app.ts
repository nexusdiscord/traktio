import express, { type Express } from 'express'
import type { Deps } from './deps'

export function createApp(deps: Pick<Deps, 'config'>): Express {
  const app = express()
  app.set('trust proxy', deps.config.trustProxy)

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true })
  })

  return app
}
