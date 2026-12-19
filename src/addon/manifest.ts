import type { Manifest } from 'stremio-addon-sdk'

export const manifest: Manifest = {
  id: 'org.traktio',
  name: 'Traktio',
  description: 'Track and continue watching in Stremio.',
  version: '1.0.0',
  resources: [
    'catalog',
    { name: 'player', types: ['movie', 'series'] },
    { name: 'library', types: ['movie', 'series'] },
  ],
  types: ['movie', 'series'],
  catalogs: [
    { type: 'movie', id: 'traktio-continue-movie', name: 'Continue watching' },
    { type: 'series', id: 'traktio-continue-series', name: 'Continue watching' },
    { type: 'movie', id: 'traktio-watchlist-movie', name: 'Watchlist' },
    { type: 'series', id: 'traktio-watchlist-series', name: 'Watchlist' },
  ],
  behaviorHints: { configurable: true, configurationRequired: true },
  config: [{ key: 'token', type: 'password', title: 'Install token', required: true }],
}
