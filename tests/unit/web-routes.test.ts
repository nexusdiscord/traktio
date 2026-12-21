import { describe, expect, it } from 'bun:test'
import { parsePersonTab, parseRoute } from '../../web/src/routes'

describe('parseRoute', () => {
  it('maps the main pages', () => {
    expect(parseRoute('/')).toEqual({ kind: 'dashboard' })
    expect(parseRoute('/dashboard')).toEqual({ kind: 'dashboard' })
    expect(parseRoute('/catalog')).toEqual({ kind: 'catalog' })
    expect(parseRoute('/calendar')).toEqual({ kind: 'calendar' })
    expect(parseRoute('/stats')).toEqual({ kind: 'stats' })
    expect(parseRoute('/search')).toEqual({ kind: 'search' })
    expect(parseRoute('/configure')).toEqual({ kind: 'configure' })
  })

  it('maps title, person, and company detail paths', () => {
    expect(parseRoute('/title/movie/tt1234567'))
      .toEqual({ kind: 'title', type: 'movie', id: 'tt1234567' })
    expect(parseRoute('/title/series/tt%3A1'))
      .toEqual({ kind: 'title', type: 'series', id: 'tt:1' })
    expect(parseRoute('/person/42')).toEqual({ kind: 'person', id: 42 })
    expect(parseRoute('/company/174')).toEqual({ kind: 'company', id: 174 })
  })

  it('falls back to the dashboard for unknown or invalid paths', () => {
    expect(parseRoute('/unknown')).toEqual({ kind: 'dashboard' })
    expect(parseRoute('/title/book/tt1')).toEqual({ kind: 'dashboard' })
    expect(parseRoute('/title/movie/')).toEqual({ kind: 'dashboard' })
    expect(parseRoute('/person/abc')).toEqual({ kind: 'dashboard' })
    expect(parseRoute('/company/0')).toEqual({ kind: 'dashboard' })
  })

  it('parses the person tab hint', () => {
    expect(parsePersonTab('?tab=directed')).toBe('directed')
    expect(parsePersonTab('?tab=created')).toBe('created')
    expect(parsePersonTab('?tab=filmography')).toBe('filmography')
    expect(parsePersonTab('?tab=other')).toBeNull()
    expect(parsePersonTab('')).toBeNull()
  })
})
