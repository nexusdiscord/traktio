import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { WatchedBadge } from '../../web/src/components/WatchedBadge'

describe('WatchedBadge', () => {
  it('renders a small accessible check icon', () => {
    const html = renderToStaticMarkup(<WatchedBadge />)

    expect(html).toContain('class="watched-badge"')
    expect(html).toContain('aria-label="Watched"')
    expect(html).toContain('<svg')
  })
})
