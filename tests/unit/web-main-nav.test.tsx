import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MainNav } from '../../web/src/components/MainNav'

describe('MainNav', () => {
  it('renders the pill navigation with main links, search, and settings', () => {
    const html = renderToStaticMarkup(<MainNav />)

    expect(html).toContain('class="main-nav"')
    expect(html).toContain('aria-label="Main navigation"')
    expect(html).toContain('href="/"')
    expect(html).toContain('>Dashboard<')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('>Catalogs<')
    expect(html).toContain('href="/calendar"')
    expect(html).toContain('>Calendar<')
    expect(html).toContain('href="/stats"')
    expect(html).toContain('>Stats<')
    expect(html).toContain('role="search"')
    expect(html).toContain('aria-label="Search movies, series, and actors"')
    expect(html).toContain('action="/search"')
    expect(html).toContain('method="get"')
    expect(html).not.toContain('header-search-button')
    expect(html).toContain('href="/configure"')
    expect(html).toContain('>Settings<')
  })

  it('marks only the active page and prefills the search query', () => {
    const html = renderToStaticMarkup(<MainNav active="catalog" searchQuery="dune" />)

    expect(html.match(/aria-current="page"/g)?.length).toBe(1)
    expect(html).toMatch(/href="\/catalog"[^>]*aria-current="page"/)
    expect(html).toContain('value="dune"')
  })

  it('marks Settings active on the settings page', () => {
    const html = renderToStaticMarkup(<MainNav active="settings" />)

    expect(html.match(/aria-current="page"/g)?.length).toBe(1)
    expect(html).toMatch(/href="\/configure"[^>]*aria-current="page"/)
  })

  it('marks Stats active on the stats page', () => {
    const html = renderToStaticMarkup(<MainNav active="stats" />)

    expect(html.match(/aria-current="page"/g)?.length).toBe(1)
    expect(html).toMatch(/href="\/stats"[^>]*aria-current="page"/)
  })

  it('keeps the brand inside the pill', () => {
    const html = renderToStaticMarkup(<MainNav active="dashboard" />)
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))

    expect(nav).toContain('class="brand main-nav-brand"')
    expect(nav).toContain('href="/"')
    expect(nav).toContain('traktio')
    expect(nav).not.toContain('brand-mark')
    expect(nav).not.toContain('main-nav-divider')
    expect(nav).toMatch(/href="\/"[^>]*aria-current="page"/)
  })
})
