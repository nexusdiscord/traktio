import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SearchResult } from '../../web/src/api'
import { Search, SearchView } from '../../web/src/pages/Search'

const results: SearchResult[] = [
  {
    kind: 'title',
    type: 'movie',
    tmdbId: 100,
    title: 'Dune',
    year: '2021',
    posterUrl: 'https://image/dune.jpg',
    rating: 7.8,
  },
  {
    kind: 'title',
    type: 'series',
    tmdbId: 101,
    title: 'Dune: Prophecy',
    year: '2024',
    posterUrl: null,
    rating: 7.2,
  },
  {
    kind: 'person',
    tmdbId: 42,
    name: 'Timothée Chalamet',
    profileUrl: 'https://image/tim.jpg',
    department: 'Acting',
  },
]

describe('SearchView', () => {
  it('renders the Search header with search box, navigation, tabs, and mixed results', () => {
    const html = renderToStaticMarkup(
      <SearchView
        query="dune"
        results={results}
        page={1}
        totalPages={2}
        totalResults={30}
        onNavigate={() => undefined}
        onFilterChange={() => undefined}
        onSelectResult={() => undefined}
        onLoadMore={() => undefined}
      />,
    )

    expect(html).toContain('class="page-shell dashboard-page search-page"')
    expect(html).toContain('role="search"')
    expect(html).toContain('aria-label="Search movies, series, and actors"')
    expect(html).toContain('class="main-nav"')
    expect(html).not.toContain('aria-current="page"')
    expect(html).toContain('value="dune"')
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('href="/calendar"')
    expect(html).toContain('href="/configure"')
    expect(html).not.toContain('Public dashboard')
    expect(html).toContain('<h1>Search</h1>')
    expect(html).toContain('30 results')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('Movies')
    expect(html).toContain('Series')
    expect(html).toContain('Actors')
    expect(html).toContain('aria-label="View details for Dune"')
    expect(html).toContain('https://image/dune.jpg')
    expect(html).toContain('aria-label="View details for Dune: Prophecy"')
    expect(html).toContain('aria-label="View details for Timothée Chalamet"')
    expect(html).toContain('https://image/tim.jpg')
    expect(html).toContain('Actor')
    expect(html).toContain('Acting')
    expect(html).toContain('>Load more<')
  })

  it('filters loaded results by the selected tab', () => {
    const html = renderToStaticMarkup(
      <SearchView
        query="dune"
        results={results}
        filter="person"
        totalResults={3}
      />,
    )

    expect(html).toContain('aria-label="View details for Timothée Chalamet"')
    expect(html).not.toContain('aria-label="View details for Dune"')
    expect(html).toContain('3 results')
  })

  it('renders a prompt before a query and a loading state while searching', () => {
    const prompt = renderToStaticMarkup(<SearchView query="" results={[]} />)
    expect(prompt).toContain('Type a title or name to search TMDB.')

    const loading = renderToStaticMarkup(
      <SearchView query="dune" results={[]} loading />,
    )
    expect(loading).toContain('class="centered-state"')
    expect(loading).toContain('Searching TMDB.')
    expect(loading).not.toContain('search-results-grid')
  })

  it('renders a simple empty state when no results match', () => {
    const html = renderToStaticMarkup(
      <SearchView query="zzz" results={[]} totalResults={0} />,
    )

    expect(html).toContain('No results found for &quot;zzz&quot;.')
    expect(html).not.toContain('empty-state')
    expect(html).not.toContain('Try another title or name.')
    expect(html).not.toContain('Search all movies, series, and actors across TMDB.')
    expect(html).not.toContain('0 results')
  })

  it('renders errors and a TMDB settings hint when no API key is configured', () => {
    const html = renderToStaticMarkup(
      <SearchView
        query="dune"
        results={results}
        error="TMDB is not configured"
        onNavigate={() => undefined}
      />,
    )

    expect(html).toContain('role="alert"')
    expect(html).toContain('Search requires a TMDB API key')
    expect(html).toContain('Open Settings')

    const actionError = renderToStaticMarkup(
      <SearchView
        query="dune"
        results={results}
        resolvingKey="movie:100"
        actionError="Unable to open title details."
      />,
    )

    expect(actionError).toContain('Unable to open title details.')
    expect(actionError).toMatch(/aria-label="View details for Dune"[^>]*disabled|disabled[^>]*aria-label="View details for Dune"/)
  })

  it('disables Load more while the next page is loading', () => {
    const html = renderToStaticMarkup(
      <SearchView
        query="dune"
        results={results}
        page={1}
        totalPages={3}
        totalResults={50}
        loadingMore
      />,
    )

    expect(html).toContain('Loading...')
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Loading\.\.\.<\/button>/)
  })
})

describe('Search page', () => {
  it('renders the header, search box, and prompt before a query is submitted', () => {
    const html = renderToStaticMarkup(<Search navigate={() => undefined} search="" />)

    expect(html).toContain('<h1>Search</h1>')
    expect(html).toContain('role="search"')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('Type a title or name to search TMDB.')
  })

  it('renders the loading state for a query in the URL before results arrive', () => {
    const html = renderToStaticMarkup(<Search navigate={() => undefined} search="?q=dune" />)

    expect(html).toContain('value="dune"')
    expect(html).toContain('Searching TMDB.')
  })
})
