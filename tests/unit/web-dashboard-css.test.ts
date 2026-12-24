import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../../web/src/dashboard.css', import.meta.url), 'utf8')

interface CssRule {
  selectors: string[]
  body: string
}

function parseRules(source: string): CssRule[] {
  const rules: CssRule[] = []
  let index = 0
  while (index < source.length) {
    const open = source.indexOf('{', index)
    if (open === -1) break
    const selectorStart = source.lastIndexOf('}', open) + 1
    const selectors = source
      .slice(selectorStart, open)
      .split(',')
      .map((selector) => selector.trim())
      .filter(Boolean)
    let depth = 1
    let cursor = open + 1
    while (cursor < source.length && depth > 0) {
      if (source[cursor] === '{') depth += 1
      else if (source[cursor] === '}') depth -= 1
      cursor += 1
    }
    rules.push({ selectors, body: source.slice(open + 1, cursor - 1) })
    index = cursor
  }
  return rules
}

const rules = parseRules(css)

function declarationsFor(selector: string): string[] {
  return rules
    .filter((rule) => rule.selectors.includes(selector))
    .map((rule) => rule.body)
}

function declaredValue(selector: string, property: string): string | null {
  const pattern = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`)
  for (const body of declarationsFor(selector)) {
    const match = body.match(pattern)
    if (match) return match[1]!.trim()
  }
  return null
}

describe('dashboard header overlay', () => {
  it('lets clicks pass through the transparent sticky header', () => {
    // The sticky header spans the full width but only the nav pill is visible.
    // Without pointer-events: none the empty sides swallow clicks on the content
    // scrolling underneath it.
    expect(declaredValue('.dashboard-page .dashboard-topbar', 'pointer-events')).toBe('none')
  })

  it('keeps the header contents interactive', () => {
    const restoring = rules.filter((rule) => {
      const value = rule.body.match(/(?:^|;)\s*pointer-events\s*:\s*([^;]+)/)
      if (!value || value[1]!.trim() !== 'auto') return false
      return rule.selectors.some((selector) => selector.includes('.dashboard-topbar'))
    })

    expect(restoring.length).toBeGreaterThan(0)
    // The nav pill is the only visible header content, so it must stay clickable.
    const selectors = restoring.flatMap((rule) => rule.selectors)
    expect(selectors.some((selector) => /\.dashboard-topbar[^,]*\*/.test(selector))).toBe(true)
  })
})

describe('up next card accents', () => {
  it('keeps the NEW marker and released date accented over generic card metadata', () => {
    expect(declaredValue('.media-card-new', 'color')).toBe('#ffe07a')
    expect(declaredValue('.media-art-info .media-card-meta.up-next-released', 'color')).toBe('#ffe07a')
  })
})

describe('stats card drag cursor', () => {
  it('shows the grab cursor only on the drag handle, not the whole card', () => {
    expect(declaredValue('.stats-card', 'cursor')).not.toBe('grab')
    expect(declaredValue('.stats-drag-handle', 'cursor')).toBe('grab')
    expect(declaredValue('.stats-drag-handle', 'pointer-events')).not.toBe('none')
  })
})
