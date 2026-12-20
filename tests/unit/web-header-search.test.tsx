import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SearchResult } from '../../web/src/api'
import {
  HeaderSearch,
  searchPath,
  suggestionLabel,
  suggestionMeta,
  visibleSuggestions,
} from '../../web/src/components/HeaderSearch'

const movie: SearchResult = {
  kind: 'title',
  type: 'movie',
  tmdbId: 1,
  title: 'Dune',
  year: '2021',
  posterUrl: null,
  rating: 7.8,
}
const series: SearchResult = {
  kind: 'title',
  type: 'series',
  tmdbId: 2,
  title: 'Dune: Prophecy',
  year: null,
  posterUrl: null,
  rating: null,
}
const person: SearchResult = {
  kind: 'person',
  tmdbId: 3,
  name: 'Timothée Chalamet',
  profileUrl: null,
  department: 'Acting',
}

describe('HeaderSearch', () => {
  it('renders an accessible combobox without a search button', () => {
    const html = renderToStaticMarkup(<HeaderSearch initialQuery="dune" />)

    expect(html).toContain('role="search"')
    expect(html).toContain('action="/search"')
    expect(html).toContain('method="get"')
    expect(html).toContain('role="combobox"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-controls="header-search-suggestions"')
    expect(html).toContain('aria-autocomplete="list"')
    expect(html).toContain('autoComplete="off"')
    expect(html).toContain('value="dune"')
    expect(html).not.toContain('header-search-button')
  })

  it('builds search paths and trims the query', () => {
    expect(searchPath('  Dune & Co  ')).toBe('/search?q=Dune%20%26%20Co')
    expect(searchPath('   ')).toBe('/search')
  })

  it('labels and describes title and person suggestions', () => {
    expect(suggestionLabel(movie)).toBe('Dune')
    expect(suggestionLabel(person)).toBe('Timothée Chalamet')
    expect(suggestionMeta(movie)).toBe('Movie · 2021')
    expect(suggestionMeta(series)).toBe('Series')
    expect(suggestionMeta(person)).toBe('Acting')
    expect(suggestionMeta({ ...person, department: null })).toBe('Person')
  })

  it('caps the dropdown at six suggestions', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({ ...movie, tmdbId: index }))

    expect(visibleSuggestions(many).length).toBe(6)
  })
})
