import { hashPassword } from './web/password'

export interface AppConfig {
  baseUrl: string
  port: number
  databasePath: string
  trustProxy: boolean
  tz: string
  isProduction: boolean
  cookieSecure: boolean
  webDistPath: string
  appPasswordHash?: string
  publicDashboard?: boolean
  sessionSecret: string
  tmdbApiKey?: string
  mdblistApiKey?: string
  traktClientId?: string
}

const DEFAULT_PORT = 7000
const DEFAULT_TZ = 'Asia/Jakarta'
const FULL_DIGITS = /^\d+$/
const HTTP_URL = /^https?:\/\/[^\s/?#]+(?:[/?#].*)?$/

function parseBaseUrl(value: string | undefined): string {
  const raw = value?.trim()
  if (!raw) {
    throw new Error('BASE_URL is required')
  }

  const withoutTrailingSlash = raw.replace(/\/+$/, '')
  if (!HTTP_URL.test(withoutTrailingSlash)) {
    throw new Error('BASE_URL must be an absolute http(s) URL without query or hash')
  }

  let parsed: URL
  try {
    parsed = new URL(withoutTrailingSlash)
  } catch {
    throw new Error('BASE_URL must be an absolute http(s) URL')
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
    throw new Error('BASE_URL must be an absolute http(s) URL')
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new Error('BASE_URL must not contain credentials')
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    throw new Error('BASE_URL must not contain a query or hash')
  }

  return withoutTrailingSlash
}

function parsePort(value: string | undefined): number {
  const raw = value?.trim()
  if (raw === undefined || raw === '') {
    return DEFAULT_PORT
  }
  if (!FULL_DIGITS.test(raw)) {
    throw new Error('PORT must contain digits only')
  }

  const port = Number(raw)
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be an integer between 0 and 65535')
  }
  return port
}

function parseTimeZone(value: string | undefined): string {
  const raw = value?.trim()
  if (raw === undefined || raw === '') {
    return DEFAULT_TZ
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw })
  } catch {
    throw new Error('TZ must be a valid IANA time zone')
  }
  return raw
}

function parsePublicDashboard(value: string | undefined): boolean {
  const raw = value?.trim().toLowerCase()
  if (raw === undefined || raw === '') return false
  if (raw === 'true') return true
  if (raw === 'false') return false
  throw new Error('TRAKTIO_PUBLIC must be true or false')
}

export async function loadConfig(env: Record<string, string | undefined>): Promise<AppConfig> {
  const baseUrl = parseBaseUrl(env.BASE_URL)
  const port = parsePort(env.PORT)
  const tz = parseTimeZone(env.TZ)
  const password = env.APP_PASSWORD?.trim()
  const providedHash = env.APP_PASSWORD_HASH?.trim()
  if (!password && !providedHash) {
    throw new Error('APP_PASSWORD or APP_PASSWORD_HASH is required')
  }
  const appPasswordHash = providedHash || await hashPassword(password!)
  const sessionSecret = env.SESSION_SECRET?.trim() || password || appPasswordHash
  const legacyPublic = env.PUBLIC?.trim()
  const publicSetting = env.TRAKTIO_PUBLIC ?? (
    legacyPublic && /^[a-z]:[\\/]/i.test(legacyPublic) ? undefined : env.PUBLIC
  )
  const publicDashboard = parsePublicDashboard(publicSetting)
  const tmdbApiKey = env.TMDB_API_KEY?.trim()
  const mdblistApiKey = env.MDBLIST_API_KEY?.trim()
  const traktClientId = env.TRAKT_CLIENT_ID?.trim()

  return {
    baseUrl,
    port,
    databasePath: env.DATABASE_PATH ?? './data/traktio.db',
    trustProxy: env.TRUST_PROXY === '1',
    tz,
    isProduction: env.NODE_ENV === 'production',
    cookieSecure: baseUrl.startsWith('https://'),
    webDistPath: 'web/dist',
    appPasswordHash,
    publicDashboard,
    sessionSecret,
    ...(tmdbApiKey ? { tmdbApiKey } : {}),
    ...(mdblistApiKey ? { mdblistApiKey } : {}),
    ...(traktClientId ? { traktClientId } : {}),
  }
}
