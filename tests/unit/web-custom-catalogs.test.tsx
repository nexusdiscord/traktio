import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CustomCatalog } from '../../web/src/api'
import { CatalogPickerModal, CreateCatalogModal } from '../../web/src/components/CustomCatalogs'

const catalogs: CustomCatalog[] = [
  {
    id: 1,
    tokenId: 1,
    name: 'Test Picks',
    type: 'movie',
    enabled: true,
    position: 0,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    itemCount: 3,
  },
]

describe('CreateCatalogModal', () => {
  it('renders a catalog creation form in a modal', () => {
    const html = renderToStaticMarkup(
      <CreateCatalogModal
        name=""
        type="movie"
        busy={false}
        onNameChange={() => undefined}
        onTypeChange={() => undefined}
        onSubmit={() => undefined}
        onClose={() => undefined}
      />,
    )

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-label="Create catalog"')
    expect(html).toContain('New catalog name')
    expect(html).toContain('Catalog type')
    expect(html).toContain('Movies')
    expect(html).toContain('Series')
    expect(html).toContain('Create catalog')
    expect(html).toContain('Cancel')
  })
})

describe('EditCatalogModal', () => {
  it('renders rename, type, add-title, and import controls', async () => {
    const { EditCatalogModal } = await import('../../web/src/components/CustomCatalogs')
    const html = renderToStaticMarkup(
      <EditCatalogModal
        catalog={catalogs[0]}
        name="Test Picks"
        metaId=""
        importUrl=""
        busy={false}
        notice=""
        onNameChange={() => undefined}
        onMetaIdChange={() => undefined}
        onImportUrlChange={() => undefined}
        onRename={() => undefined}
        onAddTitle={() => undefined}
        onImport={() => undefined}
        onClose={() => undefined}
      />,
    )

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-label="Edit catalog"')
    expect(html).toContain('Catalog type')
    expect(html).toContain('Movies')
    expect(html).toContain('Save name')
    expect(html).toContain('IMDb id')
    expect(html).toContain('Add title')
    expect(html).toContain('MDBList URL')
    expect(html).toContain('Import MDBList')
    expect(html).toContain('Cancel')
  })
})

describe('CatalogPickerModal', () => {
  it('lists catalogs to choose from', () => {
    const html = renderToStaticMarkup(
      <CatalogPickerModal
        catalogs={catalogs}
        includeWatchlist
        onSelect={() => undefined}
        onSelectWatchlist={() => undefined}
        onClose={() => undefined}
      />,
    )

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('Watchlist')
    expect(html).toContain('Built-in')
    expect(html).toContain('Test Picks')
    expect(html).toContain('Movies · 3 titles')
    expect(html).toContain('aria-label="Close"')
  })

  it('disables the choices while one is being saved', () => {
    const html = renderToStaticMarkup(
      <CatalogPickerModal catalogs={catalogs} busyId={1} onSelect={() => undefined} onClose={() => undefined} />,
    )

    expect(html).toContain('disabled')
  })

  it('disables choices that already contain the title', () => {
    const html = renderToStaticMarkup(
      <CatalogPickerModal
        catalogs={[{ ...catalogs[0], contains: true }]}
        includeWatchlist
        watchlisted
        onSelect={() => undefined}
        onSelectWatchlist={() => undefined}
        onClose={() => undefined}
      />,
    )

    const buttons = html.split('<button').slice(1)
    const watchlistButton = buttons.find((button) => button.includes('<span>Watchlist</span>')) ?? ''
    const catalogButton = buttons.find((button) => button.includes('<span>Test Picks</span>')) ?? ''
    expect(watchlistButton).toContain('disabled')
    expect(catalogButton).toContain('disabled')
    expect(html).toContain('Already in watchlist')
    expect(html).toContain('Already in catalog')
  })

  it('keeps choices enabled when the title is not in them', () => {
    const html = renderToStaticMarkup(
      <CatalogPickerModal
        catalogs={[{ ...catalogs[0], contains: false }]}
        includeWatchlist
        watchlisted={false}
        onSelect={() => undefined}
        onSelectWatchlist={() => undefined}
        onClose={() => undefined}
      />,
    )

    const buttons = html.split('<button').slice(1)
    const watchlistButton = buttons.find((button) => button.includes('<span>Watchlist</span>')) ?? ''
    const catalogButton = buttons.find((button) => button.includes('<span>Test Picks</span>')) ?? ''
    expect(watchlistButton).not.toContain('disabled')
    expect(catalogButton).not.toContain('disabled')
  })
})
