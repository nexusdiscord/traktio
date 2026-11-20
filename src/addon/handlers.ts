import { addonBuilder, type AddonInterface } from 'stremio-addon-sdk'
import type { Deps } from '../deps'
import { getCatalogForToken } from './catalog'
import { manifest } from './manifest'

export function createAddonInterface(deps: Deps): AddonInterface {
  const builder = new addonBuilder(manifest)

  builder.defineCatalogHandler((args) => {
    const type = args.type
    if ((type !== 'movie' && type !== 'series') ||
        (args.id !== 'traktio-continue-movie' && args.id !== 'traktio-continue-series')) {
      return { metas: [] }
    }
    return getCatalogForToken(deps, type, args.config?.token)
  })

  // The SDK validates every manifest resource when building the interface.
  // Task 9 replaces these placeholders with persisted event handlers.
  builder.defineResourceHandler('player', async () => ({ success: false }))
  builder.defineResourceHandler('library', async () => ({ success: false }))

  return builder.getInterface()
}
