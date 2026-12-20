import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CompanyPage } from '../../web/src/pages/CompanyPage'
import { PersonPage } from '../../web/src/pages/PersonPage'
import { TitlePage } from '../../web/src/pages/TitlePage'

describe('detail pages', () => {
  it('renders the title page shell with the nav and loading details', () => {
    const html = renderToStaticMarkup(
      <TitlePage type="movie" id="tt1234567" navigate={() => undefined} back={() => undefined} />,
    )

    expect(html).toContain('class="main-nav"')
    expect(html).toContain('href="/catalog"')
    expect(html).toContain('class="centered-state"')
    expect(html).toContain('Loading details')
  })

  it('renders the person page shell with a back control', () => {
    const html = renderToStaticMarkup(
      <PersonPage id={42} search="" navigate={() => undefined} back={() => undefined} />,
    )

    expect(html).toContain('class="main-nav"')
    expect(html).toContain('Back')
    expect(html).toContain('Loading cast details')
  })

  it('renders the company page shell', () => {
    const html = renderToStaticMarkup(
      <CompanyPage id={174} navigate={() => undefined} back={() => undefined} />,
    )

    expect(html).toContain('class="main-nav"')
    expect(html).toContain('Loading studio details')
  })
})
