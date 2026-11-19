export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void
  warn(message: string, fields?: Record<string, unknown>): void
  error(message: string, fields?: Record<string, unknown>): void
}

const CONFIG_SEGMENT = /^\/[^/]*%7B|^\/\{/

export function redactConfigPath(url: string): string {
  const segment = /^\/[^/?#]*/.exec(url)?.[0]
  if (!segment || !CONFIG_SEGMENT.test(segment)) {
    return url
  }
  return `/<config>${url.slice(segment.length)}`
}

function write(
  stream: NodeJS.WriteStream,
  level: string,
  message: string,
  fields?: Record<string, unknown>,
): void {
  stream.write(`${JSON.stringify({ level, time: new Date().toISOString(), message, ...fields })}\n`)
}

export function createLogger(): Logger {
  return {
    info: (message, fields) => write(process.stdout, 'info', message, fields),
    warn: (message, fields) => write(process.stderr, 'warn', message, fields),
    error: (message, fields) => write(process.stderr, 'error', message, fields),
  }
}
