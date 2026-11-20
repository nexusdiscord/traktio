declare module 'stremio-addon-sdk' {
  export interface Manifest {
    id: string
    version: string
    name: string
    description: string
    resources: Array<string | { name: string; types?: string[]; idPrefixes?: string[] }>
    types: string[]
    catalogs: Array<{ type: string; id: string; name: string }>
    config?: Array<{
      key: string
      type: 'text' | 'number' | 'password' | 'checkbox' | 'select'
      title?: string
      required?: boolean
    }>
    behaviorHints?: {
      configurable?: boolean
      configurationRequired?: boolean
    }
  }

  export interface AddonRequest {
    type: string
    id: string
    extra: Record<string, unknown>
    config: Record<string, unknown>
  }

  export interface AddonInterface {
    manifest: Manifest
    get(
      resource: string,
      type: string,
      id: string,
      extra?: Record<string, unknown>,
      config?: Record<string, unknown>,
    ): Promise<unknown>
  }

  export class addonBuilder {
    constructor(manifest: Manifest)
    defineCatalogHandler(handler: (args: AddonRequest) => unknown): this
    defineResourceHandler(resource: string, handler: (args: AddonRequest) => unknown): this
    getInterface(): AddonInterface
  }

  export function getRouter(addonInterface: AddonInterface): unknown
}
