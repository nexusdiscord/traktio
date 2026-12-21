import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { WatchlistItem } from '../../web/src/api'
import { Catalog, CatalogView } from '../../web/src/pages/Catalog'

const items: WatchlistItem[] = [
  {
    metaId: 'tt-series',
    type: 'series',
    name: 'Lanterns',
    poster: 'https://image/lanterns.jpg',
    background: null,
    releaseInfo: '2024-',
    addedAt: '2026-12-19T10:00:00.000Z',
  },
  {
    metaId: 'tt-movie',
    type: 'movie',
    name: 'Dune',
    poster: null,
    background: null,
    releaseInfo: '2021',
    addedAt: '2026-12-19T09:00:00.000Z',
  },
]

describe('CatalogView', () => {
  it('renders the Catalog header, navigation links, intro, and watchlist cards', () => {
    const html = renderToStaticMarkup(
      <CatalogView
        items={items}
        onNavigate={() => undefined}
        onOpen={() => undefined}
        onRemove={() => undefined}
      />,
    )

    expect(html).toContain('class="page-shell dashboard-page catalog-page"')
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/calendar"')
    expect(html).toContain('href="/configure"')
    expect(html).not.toContain('Public dashboard')
    expect(html).toContain('role="search"')
    expect(html).toContain('aria-label="Search movies, series, and actors"')
    expect(html).toContain('class="main-nav"')
    expect(html).toMatch(/href="\/catalog"[^>]*aria-current="page"/)
    expect(html).toContain('<h1>Catalogs</h1>')
    expect(html).toContain('2 titles')
    expect(html).toContain("built-in Watchlist plus your own Stremio")
    expect(html).toContain('https://image/lanterns.jpg')
    expect(html).toContain('Dune')
    expect(html).toContain('aria-label="View details for Lanterns"')
    expect(html).toContain('aria-label="Remove Lanterns from watchlist"')
  })

  it('renders the loading state before the watchlist arrives', () => {
    const html = renderToStaticMarkup(<CatalogView items={[]} loading />)

    expect(html).toContain('class="centered-state"')
    expect(html).toContain('Loading watchlist.')
    expect(html).not.toContain('watchlist-grid')
  })

  it('renders a simple empty state for the watchlist', () => {
    const html = renderToStaticMarkup(<CatalogView items={[]} />)

    expect(html).toContain('0 watchlist titles')
    expect(html).toContain('No titles in the watchlist yet.')
    expect(html).not.toContain('Watchlist is empty')
    expect(html).not.toContain('empty-state')
  })

  it('renders errors and disables the card being removed', () => {
    const html = renderToStaticMarkup(
      <CatalogView
        items={[items[0]]}
        error="Unable to update watchlist."
        removingKey="series:tt-series"
      />,
    )

    expect(html).toContain('role="alert"')
    expect(html).toContain('Unable to update watchlist.')
    expect(html).toContain('Removing...')
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Removing\.\.\.<\/button>/)
  })
})

describe('Catalog page', () => {
  it('renders the Catalog loading state before session data arrives', () => {
    const html = renderToStaticMarkup(<Catalog navigate={() => undefined} />)

    expect(html).toContain('Catalog')
    expect(html).toContain('Loading watchlist.')
    expect(html).toContain('href="/calendar"')
  })
})
