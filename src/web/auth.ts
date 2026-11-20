import type Database from 'better-sqlite3'
import type { RequestHandler, Response } from 'express'
import { findTokenIdByRawToken } from '../db/tokens'

export const TOKEN_COOKIE = 'traktio_token'

declare global {
  namespace Express {
    interface Request {
      tokenId?: number
      rawToken?: string
    }
  }
}

function cookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: 365 * 24 * 60 * 60 * 1000,
  }
}

export function setTokenCookie(res: Response, token: string, secure: boolean): void {
  res.cookie(TOKEN_COOKIE, token, cookieOptions(secure))
}

export function clearTokenCookie(res: Response, secure: boolean): void {
  res.clearCookie(TOKEN_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
  })
}

export function requireToken(db: Database.Database): RequestHandler {
  return (req, res, next) => {
    const rawToken = req.cookies?.[TOKEN_COOKIE]
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }

    const tokenId = findTokenIdByRawToken(db, rawToken)
    if (tokenId === null) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }

    req.tokenId = tokenId
    req.rawToken = rawToken
    next()
  }
}
