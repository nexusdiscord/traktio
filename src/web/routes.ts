import express, { type Request, type Router } from 'express'
import { z } from 'zod'
import { createToken, findTokenByHash, findTokenIdByRawToken, touchToken } from '../db/tokens'
import { generateToken, hashToken } from '../domain/token'
import { buildInstallUrl } from '../domain/install'
import type { Deps } from '../deps'
import { clearTokenCookie, requireToken, setTokenCookie, TOKEN_COOKIE } from './auth'
import { createRateLimiter } from './rateLimit'

const tokenBodySchema = z.object({
  token: z.string().min(1).optional(),
}).strict()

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

  return router
}

function nowAsMillis(iso: string): number {
  return Date.parse(iso)
}
