export function buildConfigSegment(token: string): string {
  return encodeURIComponent(JSON.stringify({ token }))
}

export function buildInstallUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${buildConfigSegment(token)}/manifest.json`
}

export function buildStremioUrl(installUrl: string): string {
  if (!/^https?:\/\//.test(installUrl)) {
    throw new Error('Install URL must use HTTP or HTTPS')
  }
  return installUrl.replace(/^https?:\/\//, 'stremio://')
}
