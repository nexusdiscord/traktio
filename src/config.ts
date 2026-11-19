export interface AppConfig {
  baseUrl: string
  port: number
  databasePath: string
  trustProxy: boolean
  tz: string
  isProduction: boolean
  cookieSecure: boolean
  webDistPath: string
}

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const baseUrl = env.BASE_URL?.trim().replace(/\/+$/, '')
  if (!baseUrl) {
    throw new Error('BASE_URL is required')
  }

  const port = Number.parseInt(env.PORT ?? '7000', 10)
  if (!Number.isInteger(port)) {
    throw new Error('PORT must be an integer')
  }

  return {
    baseUrl,
    port,
    databasePath: env.DATABASE_PATH ?? './data/traktio.db',
    trustProxy: env.TRUST_PROXY === '1',
    tz: env.TZ ?? 'Asia/Jakarta',
    isProduction: env.NODE_ENV === 'production',
    cookieSecure: baseUrl.startsWith('https://'),
    webDistPath: 'web/dist',
  }
}
