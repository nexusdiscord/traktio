import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CustomCatalog } from '../../web/src/api'
import { CatalogManager, type CatalogManagerProps } from '../../web/src/components/CatalogManager'

function catalog(id: number, name: string, enabled: boolean, itemCount: number): CustomCatalog {
  return {
    id,
    tokenId: 1,
    name,
    type: 'movie',
    enabled,
    position: 0,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    itemCount,
  }
}

const catalogs = [catalog(1, 'Alpha', true, 2), catalog(2, 'Beta', false, 0)]

const props: CatalogManagerProps = {
  catalogs,
  activeId: 1,
  hideDisabled: false,
  onToggleHideDisabled: () => undefined,
  onSetEnabled: () => undefined,
  onOpen: () => undefined,
  onEdit: () => undefined,
  onNew: () => undefined,
  onDelete: () => undefined,
  onMove: () => undefined,
  onDrop: () => undefined,
}

describe('CatalogManager', () => {
  it('renders catalog rows with type, count, and enabled state', () => {
    const html = renderToStaticMarkup(<CatalogManager {...props} />)

    expect(html).toContain('Alpha')
    expect(html).toContain('Movies · 2 titles')
    expect(html).toContain('>On<')
    expect(html).toContain('>Off<')
    expect(html).toContain('aria-label="Move Beta up"')
  })

  it('does not render bulk actions or selection checkboxes', () => {
    const html = renderToStaticMarkup(<CatalogManager {...props} />)

    expect(html).not.toContain('Select all')
    expect(html).not.toContain('aria-label="Select Alpha"')
    expect(html).not.toContain('aria-label="Select Beta"')
    expect(html).not.toContain('>Enable<')
    expect(html).not.toContain('>Disable<')
  })

  it('keeps the watchlist sortable and toggleable without row actions', () => {
    const watchlist = catalog(0, 'Watchlist', false, 4)
    const html = renderToStaticMarkup(
      <CatalogManager {...props} catalogs={[watchlist]} lockedIds={[0]} />,
    )

    expect(html).toContain('Watchlist')
    expect(html).toContain('Movies &amp; series')
    expect(html).not.toContain('aria-label="Select Watchlist"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('>Off<')
    expect(html).toContain('aria-label="Move Watchlist up"')
    expect(html).not.toContain('<button type="button">Delete</button>')
  })

  it('offers an Edit action for unlocked catalog rows only', () => {
    const editProps = { ...props, catalogs: [...catalogs, catalog(0, 'Watchlist', true, 1)], lockedIds: [0] }
    const html = renderToStaticMarkup(<CatalogManager {...editProps} />)

    expect(html).toContain('aria-label="Edit Alpha"')
    expect(html).toContain('aria-label="Edit Beta"')
    expect(html).not.toContain('aria-label="Edit Watchlist"')
  })

  it('places New catalog at the right end of the toolbar', () => {
    const html = renderToStaticMarkup(<CatalogManager {...props} />)

    expect(html).toContain('class="load-more-button catalog-new-button"')
    const toolbar = html.slice(html.indexOf('catalog-toolbar'), html.indexOf('catalog-manager"'))
    expect(toolbar.indexOf('New catalog')).toBeGreaterThan(toolbar.indexOf('Hide disabled'))
    expect(toolbar).toMatch(/<button[^>]*>New catalog<\/button>/)
  })

  it('hides disabled catalogs when the filter is on', () => {
    const html = renderToStaticMarkup(<CatalogManager {...props} hideDisabled />)

    expect(html).toContain('Alpha')
    expect(html).not.toContain('Beta')
  })
})
