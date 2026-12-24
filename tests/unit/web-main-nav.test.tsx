import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MainNav } from '../../web/src/components/MainNav'

describe('MainNav', () => {
  it('renders the pill navigation with main links and icon-only settings', () => {
    const html = renderToStaticMarkup(<MainNav />)

    expect(html).toContain('class="main-nav"')
    expect(html).toContain('aria-label="Main navigation"')
    expect(html).toContain('href="/"')
    expect(html).toContain('>Home<')
    expect(html).not.toContain('>Dashboard<')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('>Catalogs<')
    expect(html).toContain('href="/calendar"')
    expect(html).toContain('>Calendar<')
    expect(html).toContain('href="/stats"')
    expect(html).toContain('>Stats<')
    expect(html).toContain('href="/configure"')
    expect(html).toContain('aria-label="Settings"')
    expect(html).toContain('main-nav-icon')
    expect(html).not.toContain('>Settings<')
  })

  it('keeps one search button that toggles the small input', () => {
    const idle = renderToStaticMarkup(<MainNav />)
    expect(idle).toContain('aria-label="Search"')
    expect(idle).toContain('aria-expanded="false"')
    expect(idle).toContain('main-nav-icon')
    expect(idle).toContain('class="header-search"')
    expect(idle).not.toContain('header-search is-open')
    expect(idle).toContain('header-search-button')
    expect(idle).toContain('type="button"')
    expect(idle).not.toContain('type="submit"')

    const open = renderToStaticMarkup(<MainNav searchOpen />)
    expect(open).toContain('role="search"')
    expect(open).toContain('aria-label="Search movies, series, and actors"')
    expect(open).toContain('action="/search"')
    expect(open).toContain('method="get"')
    expect(open).toContain('header-search is-open')
    expect(open).toContain('header-search-button is-active')
    expect(open).toContain('aria-expanded="true"')
    expect(open).not.toContain('type="submit"')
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
    expect(html).toMatch(/href="\/configure"[^>]*aria-label="Settings"[^>]*aria-current="page"/)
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
