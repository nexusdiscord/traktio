import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CompanyInfo } from '../../web/src/api'
import { CREDIT_PAGE_SIZE } from '../../web/src/components/CastDetail'
import { CompanyDetail, CompanyDetailView } from '../../web/src/components/CompanyDetail'

function makeCompany(overrides: Partial<CompanyInfo> = {}): CompanyInfo {
  return {
    id: 174,
    name: 'Warner Bros. Pictures',
    logoUrl: 'https://image.tmdb.org/t/p/w500/studio.png',
    description: 'Studio overview.',
    headquarters: 'Burbank, California',
    originCountry: 'US',
    homepage: 'https://www.warnerbros.com',
    credits: [
      {
        tmdbId: 101,
        mediaType: 'series',
        title: 'New Show',
        year: '2022',
        posterUrl: 'https://image.tmdb.org/t/p/w500/new.jpg',
        rating: 8.3,
      },
      {
        tmdbId: 100,
        mediaType: 'movie',
        title: 'Old Movie',
        year: '2010',
        posterUrl: null,
        rating: null,
      },
    ],
    ...overrides,
  }
}

describe('CompanyDetailView', () => {
  it('renders the studio profile, website, and production cards', () => {
    const html = renderToStaticMarkup(<CompanyDetailView company={makeCompany()} />)

    expect(html).toContain('class="company-detail"')
    expect(html).toContain('Warner Bros. Pictures')
    expect(html).toContain('https://image.tmdb.org/t/p/w500/studio.png')
    expect(html).toContain('Burbank, California')
    expect(html).toContain('>US<')
    expect(html).toContain('Studio overview.')
    expect(html).toContain('href="https://www.warnerbros.com"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('Productions')
    expect(html).toContain('New Show')
    expect(html).toContain('Old Movie')
    expect(html).toContain('>Series<')
    expect(html).toContain('>Movie<')
    expect(html).toContain('class="rating-badge"')

    const posterStart = html.indexOf('cast-credit-poster')
    const copyStart = html.indexOf('cast-credit-copy', posterStart)
    const cardEnd = html.indexOf('</article>', copyStart)
    const posterMarkup = html.slice(posterStart, copyStart)
    const copyMarkup = html.slice(copyStart, cardEnd)
    expect(posterMarkup).toContain('cast-credit-type is-series')
    expect(copyMarkup).not.toContain('cast-credit-type')
    expect(copyMarkup).not.toContain('rating-badge')
  })

  it('omits absent studio fields and shows an empty productions message', () => {
    const html = renderToStaticMarkup(
      <CompanyDetailView
        company={makeCompany({
          description: null,
          headquarters: null,
          originCountry: null,
          homepage: null,
          credits: [],
        })}
      />,
    )

    expect(html).not.toContain('cast-detail-meta')
    expect(html).not.toContain('cast-detail-bio')
    expect(html).not.toContain('company-detail-link')
    expect(html).toContain('No productions are available for this studio.')
    expect(html).not.toContain('cast-credit-card')
  })

  it('loads productions progressively in pages of twelve', () => {
    const credits = Array.from({ length: CREDIT_PAGE_SIZE + 1 }, (_, index) => ({
      tmdbId: index + 1,
      mediaType: 'movie' as const,
      title: `Title ${index + 1}`,
      year: null,
      posterUrl: null,
      rating: null,
    }))
    const company = makeCompany({ credits })
    const onLoadMore = () => undefined

    const firstPage = renderToStaticMarkup(
      <CompanyDetailView company={company} onLoadMore={onLoadMore} />,
    )
    expect(firstPage).toContain('Title 12')
    expect(firstPage).not.toContain('Title 13')
    expect(firstPage).toContain('Load more')

    const allCredits = renderToStaticMarkup(
      <CompanyDetailView company={company} visibleCreditCount={13} onLoadMore={onLoadMore} />,
    )
    expect(allCredits).toContain('Title 13')
    expect(allCredits).not.toContain('Load more')

    const withoutHandler = renderToStaticMarkup(<CompanyDetailView company={company} />)
    expect(withoutHandler).not.toContain('Load more')
  })

  it('renders clickable production buttons when a select handler is provided', () => {
    const html = renderToStaticMarkup(
      <CompanyDetailView company={makeCompany()} onSelectCredit={() => undefined} />,
    )

    expect(html).toContain('<button')
    expect(html).toContain('cast-credit-card is-clickable')
    expect(html).toContain('aria-label="View details for New Show"')
    expect(html).toContain('aria-label="View details for Old Movie"')

    const plain = renderToStaticMarkup(<CompanyDetailView company={makeCompany()} />)
    expect(plain).toContain('<article')
    expect(plain).not.toContain('<button')
  })

  it('disables the production being resolved and renders a resolve error', () => {
    const resolving = renderToStaticMarkup(
      <CompanyDetailView
        company={makeCompany()}
        onSelectCredit={() => undefined}
        resolvingCreditKey="series:101"
      />,
    )
    const disabledButtons = resolving.match(/<button[^>]*disabled[^>]*>/g) ?? []
    expect(disabledButtons).toHaveLength(1)
    expect(disabledButtons[0]).toContain('aria-label="View details for New Show"')

    const failed = renderToStaticMarkup(
      <CompanyDetailView
        company={makeCompany()}
        onSelectCredit={() => undefined}
        creditError="Unable to open title details."
      />,
    )
    expect(failed).toContain('role="alert"')
    expect(failed).toContain('Unable to open title details.')
  })
})

describe('CompanyDetail', () => {
  it('renders a back button and loading state before the studio loads', () => {
    const html = renderToStaticMarkup(<CompanyDetail companyId={174} onBack={() => undefined} />)

    expect(html).toContain('← Back')
    expect(html).toContain('Loading studio details')
  })
})
