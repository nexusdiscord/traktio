function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parameterValue(
  values: Record<string, unknown>,
  prefix: string,
  name: string,
): unknown {
  const key = `${prefix}${name}`
  const fallback = prefix === '@' ? name : undefined
  if (Object.prototype.hasOwnProperty.call(values, key)) return values[key]
  if (fallback !== undefined && Object.prototype.hasOwnProperty.call(values, fallback)) {
    return values[fallback]
  }
  if (Object.prototype.hasOwnProperty.call(values, name)) return values[name]
  throw new Error(`Missing named parameter ${key}`)
}

export interface NormalizedQuery {
  sql: string
  args: unknown[]
}

/**
 * D1 only accepts positional (`?`) parameters, while the app uses SQLite
 * named parameters (`@name`, `:name`, `$name`). Rewrite named parameter
 * tokens to `?` and expand a single object argument into ordered values.
 * Tokens inside literals and comments are left alone.
 */
export function normalizeParams(sql: string, params: unknown[]): NormalizedQuery {
  if (params.length !== 1 || !isPlainObject(params[0])) {
    return { sql, args: params }
  }
  const values = params[0]
  const args: unknown[] = []
  let normalized = ''
  let quote: "'" | '"' | '`' | ']' | null = null
  let lineComment = false
  let blockComment = false

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!
    const next = sql[index + 1]

    if (lineComment) {
      normalized += char
      if (char === '\n') lineComment = false
      continue
    }
    if (blockComment) {
      normalized += char
      if (char === '*' && next === '/') {
        normalized += next
        index += 1
        blockComment = false
      }
      continue
    }
    if (quote !== null) {
      normalized += char
      if (quote === ']') {
        if (char === ']') quote = null
      } else if (char === quote) {
        if (next === quote) {
          normalized += next
          index += 1
        } else {
          quote = null
        }
      }
      continue
    }

    if (char === '-' && next === '-') {
      lineComment = true
      normalized += char + next
      index += 1
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      normalized += char + next
      index += 1
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      normalized += char
      continue
    }
    if (char === '[') {
      quote = ']'
      normalized += char
      continue
    }

    if ((char === ':' || char === '@' || char === '$') && next !== undefined && /[A-Za-z_]/.test(next)) {
      let end = index + 2
      while (end < sql.length && /[A-Za-z0-9_]/.test(sql[end]!)) end += 1
      const name = sql.slice(index + 1, end)
      args.push(parameterValue(values, char, name))
      normalized += '?'
      index = end - 1
      continue
    }

    normalized += char
  }

  return { sql: normalized, args }
}
