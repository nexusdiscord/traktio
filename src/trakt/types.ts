export interface TraktTokenResponse {
  access_token: string
  refresh_token: string
  expires_in: number
  created_at: number
}

export type TraktRecord = Record<string, unknown>

export interface TraktHistory {
  movies: TraktRecord[]
  episodes: TraktRecord[]
}

export interface TraktPlayback {
  movies: TraktRecord[]
  episodes: TraktRecord[]
}

export interface TraktSyncCounts {
  imported: number
  updated: number
  unchanged: number
  skipped: number
}

export interface TraktApiClient {
  authorizeUrl(state: string, codeChallenge: string): string
  exchangeCode(code: string, codeVerifier: string): Promise<TraktTokenResponse>
  refreshToken(refreshToken: string): Promise<TraktTokenResponse>
  revokeToken(accessToken: string): Promise<void>
  getUsername(accessToken: string): Promise<string>
  getHistory(accessToken: string, startAt?: string): Promise<TraktHistory>
  getPlayback(accessToken: string, startAt?: string): Promise<TraktPlayback>
}
