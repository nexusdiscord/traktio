/**
 * Split a SQL script into individual statements without being fooled by
 * semicolons inside string literals, quoted identifiers, or comments.
 */
export function splitStatements(sql: string): string[] {
  const statements: string[] = []
  let current = ''
  let quote: "'" | '"' | '`' | ']' | null = null
  let lineComment = false
  let blockComment = false

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!
    const next = sql[index + 1]

    if (lineComment) {
      if (char === '\n') {
        lineComment = false
        current += char
      }
      continue
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false
        index += 1
      }
      continue
    }
    if (quote !== null) {
      current += char
      if (quote === ']') {
        if (char === ']') quote = null
      } else if (char === quote) {
        if (next === quote) {
          current += next
          index += 1
        } else {
          quote = null
        }
      }
      continue
    }

    if (char === '-' && next === '-') {
      lineComment = true
      current += ' '
      index += 1
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      current += ' '
      index += 1
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      current += char
      continue
    }
    if (char === '[') {
      quote = ']'
      current += char
      continue
    }
    if (char === ';') {
      const statement = current.trim()
      if (statement) statements.push(statement)
      current = ''
      continue
    }
    current += char
  }

  const tail = current.trim()
  if (tail) statements.push(tail)
  return statements
}
