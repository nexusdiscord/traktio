export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void
  warn(message: string, fields?: Record<string, unknown>): void
  error(message: string, fields?: Record<string, unknown>): void
}

export interface LoggerSinks {
  out?: { write(chunk: string): boolean }
  err?: { write(chunk: string): boolean }
}

export function sqliteErrorFields(error: unknown): Record<string, string> {
  if (!(error instanceof Error) || error.name !== 'SQLiteError') return {}

  const code = (error as Error & { code?: unknown }).code
  return {
    sqliteError: error.message.slice(0, 240),
    ...(typeof code === 'string' ? { sqliteCode: code } : {}),
  }
}

const CONFIG_SEGMENT = /^\/[^/]*%7B|^\/\{/

export function redactConfigPath(url: string): string {
  const segment = /^\/[^/?#]*/.exec(url)?.[0]
  if (!segment || !CONFIG_SEGMENT.test(segment)) {
    return url
  }
  return `/<config>${url.slice(segment.length)}`
}

function safeValue(value: unknown, ancestors: object[] = []): unknown {
  if (typeof value === 'bigint') {
    return value.toString()
  }
  if (typeof value === 'function' || typeof value === 'symbol') {
    return String(value)
  }
  if (value === null || typeof value !== 'object') {
    return value
  }
  // Only the current path counts as a cycle; the same object twice side by side
  // is a repeated reference and must still be serialised.
  if (ancestors.includes(value)) {
    return '[circular]'
  }
  const path = [...ancestors, value]

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
  }
  if (Array.isArray(value)) {
    return value.map((entry) => safeValue(entry, path))
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message }
  }

  const plain: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    plain[key] = safeValue(entry, path)
  }
  return plain
}

function serialise(
  level: string,
  message: string,
  fields: Record<string, unknown> | undefined,
): string {
  // Reserved keys are written last so a caller can never override the envelope.
  const record: Record<string, unknown> = {}
  if (fields) {
    for (const [key, value] of Object.entries(fields)) {
      if (key === 'level' || key === 'time' || key === 'message') {
        continue
      }
      record[key] = safeValue(value)
    }
  }
  record.level = level
  record.time = new Date().toISOString()
  record.message = message

  try {
    return JSON.stringify(record)
  } catch {
    return JSON.stringify({
      level,
      time: new Date().toISOString(),
      message,
      serialisationError: true,
    })
  }
}

function emit(
  stream: { write(chunk: string): boolean } | undefined,
  level: string,
  message: string,
  fields?: Record<string, unknown>,
): void {
  const line = serialise(level, message, fields)
  if (!stream) {
    if (level === 'info') console.log(line)
    else if (level === 'warn') console.warn(line)
    else console.error(line)
    return
  }
  try {
    stream.write(`${line}\n`)
  } catch {
    // Logging must never take down the caller, even on EPIPE or a closed stream.
  }
}

export function createLogger(sinks: LoggerSinks = {}): Logger {
  const processStreams = typeof process !== 'undefined' ? process : undefined
  const out = sinks.out ?? processStreams?.stdout
  const err = sinks.err ?? processStreams?.stderr

  return {
    info: (message, fields) => emit(out, 'info', message, fields),
    warn: (message, fields) => emit(err, 'warn', message, fields),
    error: (message, fields) => emit(err, 'error', message, fields),
  }
}
