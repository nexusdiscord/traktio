import type { Context, MiddlewareHandler } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { timingSafeEqual } from 'node:crypto'
import type { AppEnv } from '../deps'
import { verifyPassword } from './password'

export const GATE_COOKIE = 'traktio_gate'

function cookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: 365 * 24 * 60 * 60,
  }
}

/** A signed proof that the dashboard password was entered, so the cookie cannot be forged. */
export function gateProof(secret: string): string {
  return new Bun.CryptoHasher('sha256', secret).update('traktio-gate-v1').digest('hex')
}

export interface PasswordGateDeps {
  appPasswordHash?: string
  publicDashboard?: boolean
  sessionSecret: string
  cookieSecure: boolean
}

export function setGateCookie(c: Context<AppEnv>, deps: PasswordGateDeps): void {
  setCookie(c, GATE_COOKIE, gateProof(deps.sessionSecret), cookieOptions(deps.cookieSecure))
}

function hasValidGateCookie(c: Context<AppEnv>, deps: PasswordGateDeps): boolean {
  const value = getCookie(c, GATE_COOKIE)
  if (typeof value !== 'string' || deps.appPasswordHash === undefined || !/^[0-9a-f]{64}$/.test(value)) {
    return false
  }
  const expected = Buffer.from(gateProof(deps.sessionSecret), 'hex')
  const actual = Buffer.from(value, 'hex')
  return timingSafeEqual(actual, expected)
}

export async function checkDashboardPassword(password: unknown, deps: PasswordGateDeps): Promise<boolean> {
  return deps.appPasswordHash !== undefined && await verifyPassword(password, deps.appPasswordHash)
}

export function isGateUnlocked(c: Context<AppEnv>, deps: PasswordGateDeps): boolean {
  return deps.publicDashboard === true || deps.appPasswordHash === undefined || hasValidGateCookie(c, deps)
}

export function isOwnerUnlocked(c: Context<AppEnv>, deps: PasswordGateDeps): boolean {
  return deps.appPasswordHash === undefined || hasValidGateCookie(c, deps)
}

/**
 * Protect dashboard read routes when public dashboard access is disabled.
 */
export function requireGate(deps: PasswordGateDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (isGateUnlocked(c, deps)) {
      await next()
      return
    }
    return c.json({ error: 'password required', gate: 'password' }, 403)
  }
}

/**
 * Protect owner-only settings routes even when the public dashboard is enabled.
 */
export function requireOwnerGate(deps: PasswordGateDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (isOwnerUnlocked(c, deps)) {
      await next()
      return
    }
    return c.json({ error: 'password required', gate: 'password' }, 403)
  }
}
