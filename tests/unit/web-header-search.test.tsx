import { describe, expect, it, vi } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ResolveTitleResponse, SearchResult } from '../../web/src/api'
import {
  HeaderSearch,
  searchPath,
  selectSuggestion,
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
  it('renders an accessible combobox whose icon submits typed text', () => {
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
    expect(html).toContain('type="submit"')
    expect(html).toContain('header-search-button is-active is-submit')
    expect(html).toContain('aria-label="Search"')
    expect(html).toContain('class="header-search is-open"')
  })

  it('renders an open search with an empty input as a toggle button', () => {
    const html = renderToStaticMarkup(<HeaderSearch expanded />)

    expect(html).toContain('class="header-search is-open"')
    expect(html).toContain('type="button"')
    expect(html).not.toContain('type="submit"')
    expect(html).toContain('header-search-button is-active')
    expect(html).not.toContain('is-submit')
  })

  it('collapses to an icon-only search button that expands on click', () => {
    const html = renderToStaticMarkup(<HeaderSearch />)

    expect(html).toContain('aria-label="Search"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('header-search-button')
    expect(html).toContain('class="header-search"')
    expect(html).not.toContain('header-search is-open')
    expect(html).not.toContain('role="search"')
    expect(html).toContain('type="button"')
    expect(html).not.toContain('type="submit"')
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

describe('selectSuggestion', () => {
  const resolved: ResolveTitleResponse = { title: { type: 'series', id: 'tt1160419' } }

  it('opens title details after resolving a title suggestion', async () => {
    const resolveCredit = vi.fn().mockResolvedValue(resolved)
    const openSearch = vi.fn()
    const openTitle = vi.fn()
    const openPerson = vi.fn()

    await selectSuggestion(movie, resolveCredit, { openSearch, openTitle, openPerson })

    expect(resolveCredit).toHaveBeenCalledWith('movie', 1)
    expect(openTitle).toHaveBeenCalledWith('series', 'tt1160419')
    expect(openSearch).not.toHaveBeenCalled()
    expect(openPerson).not.toHaveBeenCalled()
  })

  it('opens person details without resolving', async () => {
    const resolveCredit = vi.fn()
    const openSearch = vi.fn()
    const openTitle = vi.fn()
    const openPerson = vi.fn()

    await selectSuggestion(person, resolveCredit, { openSearch, openTitle, openPerson })

    expect(resolveCredit).not.toHaveBeenCalled()
    expect(openPerson).toHaveBeenCalledWith(3)
    expect(openTitle).not.toHaveBeenCalled()
    expect(openSearch).not.toHaveBeenCalled()
  })

  it('falls back to the search page when resolving fails', async () => {
    const resolveCredit = vi.fn().mockRejectedValue(new Error('not found'))
    const openSearch = vi.fn()
    const openTitle = vi.fn()
    const openPerson = vi.fn()

    await selectSuggestion(movie, resolveCredit, { openSearch, openTitle, openPerson })

    expect(openSearch).toHaveBeenCalledWith('Dune')
    expect(openTitle).not.toHaveBeenCalled()
  })
})
