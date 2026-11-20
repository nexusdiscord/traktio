import type { Manifest } from 'stremio-addon-sdk'

export const manifest: Manifest = {
  id: 'org.traktio',
  name: 'Traktio',
  description: 'Catat dan lanjutkan tontonanmu di Stremio.',
  version: '1.0.0',
  resources: [
    'catalog',
    { name: 'player', types: ['movie', 'series'] },
    { name: 'library', types: ['movie', 'series'] },
  ],
  types: ['movie', 'series'],
  catalogs: [
    { type: 'movie', id: 'traktio-continue-movie', name: 'Lanjut Tonton' },
    { type: 'series', id: 'traktio-continue-series', name: 'Lanjut Tonton' },
  ],
  behaviorHints: { configurable: true, configurationRequired: true },
  config: [{ key: 'token', type: 'password', title: 'Token Traktio', required: true }],
}
