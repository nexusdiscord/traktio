import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { WatchlistItem } from '../../web/src/api'
import { WatchlistCard } from '../../web/src/components/WatchlistCard'
import { Dashboard } from '../../web/src/pages/Dashboard'

const item: WatchlistItem = {
  metaId: 'tt-series',
  type: 'series',
  name: 'Lanterns',
  poster: 'https://image/lanterns.jpg',
  background: null,
  releaseInfo: '2024-',
  addedAt: '2026-12-19T10:00:00.000Z',
}

describe('WatchlistCard', () => {
  it('renders poster, title, type metadata, and open/remove actions', () => {
    const html = renderToStaticMarkup(
      <WatchlistCard item={item} onOpen={() => undefined} onRemove={() => undefined} />,
    )

    expect(html).toContain('class="watchlist-card"')
    expect(html).toContain('https://image/lanterns.jpg')
    expect(html).toContain('alt="Lanterns cover"')
    expect(html).toContain('aria-label="View details for Lanterns"')
    expect(html).toContain('Lanterns')
    expect(html).toContain('Series')
    expect(html).toContain('2024-')
    expect(html).toContain('aria-label="Remove Lanterns from watchlist"')
    expect(html).toContain('Remove')
  })

  it('uses a fallback initial and movie label without a poster', () => {
    const html = renderToStaticMarkup(
      <WatchlistCard
        item={{ ...item, metaId: 'tt-movie', type: 'movie', name: 'Dune', poster: null, releaseInfo: null }}
      />,
    )

    expect(html).toContain('watchlist-poster-fallback')
    expect(html).toContain('>D<')
    expect(html).toContain('Movie')
    expect(html).not.toContain('<img')
  })

  it('disables the remove dialog action while removing', () => {
    const html = renderToStaticMarkup(
      <WatchlistCard item={item} removing onRemove={() => undefined} />,
    )

    expect(html).toContain('Removing...')
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Removing\.\.\.<\/button>/)
  })
})

describe('Dashboard watchlist section', () => {
  it('renders the Watchlist section while loading', () => {
    const html = renderToStaticMarkup(<Dashboard navigate={() => undefined} />)

    expect(html).toContain('Watchlist')
    expect(html).toContain('Loading watchlist.')
  })
})
