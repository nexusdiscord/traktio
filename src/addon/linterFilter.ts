const STALE_RESOURCE_WARNING = 'WARNING: manifest.resources: unknown value player'
const STALE_LIBRARY_WARNING = 'WARNING: manifest.resources: unknown value library'

/**
 * The bundled stremio-addon-linter only knows catalog/meta/stream/subtitles and
 * warns about the protocol's `player`/`library` event resources. Those warnings
 * are printed with console.log at builder construction time.
 */
export function isStaleSdkManifestWarning(line: string): boolean {
  return line === STALE_RESOURCE_WARNING || line === STALE_LIBRARY_WARNING
}

function isStaleWarnCall(args: unknown[]): boolean {
  if (args.length === 1 && typeof args[0] === 'string') {
    return isStaleSdkManifestWarning(args[0])
  }
  if (args.length === 2 && args[0] === 'WARNING:' && typeof args[1] === 'string') {
    return isStaleSdkManifestWarning(`WARNING: ${args[1]}`)
  }
  return false
}

export function withSuppressedManifestWarnings<T>(build: () => T): T {
  const original = console.log
  console.log = (...args: unknown[]) => {
    if (isStaleWarnCall(args)) {
      return
    }
    original.apply(console, args as Parameters<typeof console.log>)
  }
  try {
    return build()
  } finally {
    console.log = original
  }
}
