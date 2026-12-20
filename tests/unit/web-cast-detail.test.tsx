import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PersonInfo } from '../../web/src/api'
import { CastDetail, CastDetailView, CREDIT_PAGE_SIZE, CreditCard } from '../../web/src/components/CastDetail'

function makePerson(overrides: Partial<PersonInfo> = {}): PersonInfo {
  return {
    id: 42,
    name: 'Ada Actor',
    profileUrl: 'https://image.tmdb.org/t/p/w500/ada.jpg',
    biography: 'Born to act.',
    birthday: '1980-05-06',
    placeOfBirth: 'Bandung, Indonesia',
    credits: [
      {
        tmdbId: 101,
        mediaType: 'series',
        title: 'New Show',
        year: '2022',
        character: 'Detective',
        posterUrl: 'https://image.tmdb.org/t/p/w500/new.jpg',
        rating: 8.3,
      },
      {
        tmdbId: 100,
        mediaType: 'movie',
        title: 'Old Movie',
        year: '2010',
        character: 'Lead',
        posterUrl: null,
        rating: null,
      },
    ],
    ...overrides,
  }
}

describe('CastDetailView', () => {
  it('renders the profile, facts, biography, and credit cards', () => {
    const html = renderToStaticMarkup(<CastDetailView person={makePerson()} />)

    expect(html).toContain('class="cast-detail"')
    expect(html).toContain('Ada Actor')
    expect(html).toContain('https://image.tmdb.org/t/p/w500/ada.jpg')
    expect(html).toContain('Born 1980-05-06')
    expect(html).toContain('Bandung, Indonesia')
    expect(html).toContain('Born to act.')
    expect(html).toContain('New Show')
    expect(html).toContain('Detective')
    expect(html).toContain('2022')
    expect(html).toContain('https://image.tmdb.org/t/p/w500/new.jpg')
    expect(html).toContain('>Series<')
    expect(html).toContain('Old Movie')
    expect(html).toContain('>Movie<')
    expect(html).toContain('class="rating-badge"')
    expect(html).toContain('Filmography')

    const posterStart = html.indexOf('cast-credit-poster')
    const copyStart = html.indexOf('cast-credit-copy', posterStart)
    const cardEnd = html.indexOf('</article>', copyStart)
    const posterMarkup = html.slice(posterStart, copyStart)
    const copyMarkup = html.slice(copyStart, cardEnd)
    expect(posterMarkup).toContain('cast-credit-type is-series')
    expect(posterMarkup).toContain('>Series<')
    expect(posterMarkup).toContain('class="rating-badge"')
    expect(posterMarkup).toContain('TMDB rating for New Show')
    expect(copyMarkup).not.toContain('cast-credit-type')
    expect(copyMarkup).not.toContain('rating-badge')
  })

  it('omits absent profile fields and shows an empty filmography message', () => {
    const html = renderToStaticMarkup(
      <CastDetailView
        person={makePerson({ biography: null, birthday: null, placeOfBirth: null, credits: [] })}
      />,
    )

    expect(html).not.toContain('cast-detail-meta')
    expect(html).not.toContain('cast-detail-bio')
    expect(html).toContain('No credits are available for this person.')
    expect(html).not.toContain('cast-credit-card')
  })

  it('loads credits progressively in pages of twelve', () => {
    const credits = Array.from({ length: CREDIT_PAGE_SIZE + 1 }, (_, index) => ({
      tmdbId: index + 1,
      mediaType: 'movie' as const,
      title: `Title ${index + 1}`,
      year: null,
      character: null,
      posterUrl: null,
      rating: null,
    }))
    const person = makePerson({ credits })
    const onLoadMore = () => undefined

    const firstPage = renderToStaticMarkup(
      <CastDetailView person={person} onLoadMore={onLoadMore} />,
    )
    expect(firstPage).toContain('Title 12')
    expect(firstPage).not.toContain('Title 13')
    expect(firstPage).toContain('Load more')

    const allCredits = renderToStaticMarkup(
      <CastDetailView person={person} visibleCreditCount={13} onLoadMore={onLoadMore} />,
    )
    expect(allCredits).toContain('Title 13')
    expect(allCredits).not.toContain('Load more')

    const withoutHandler = renderToStaticMarkup(<CastDetailView person={person} />)
    expect(withoutHandler).not.toContain('Load more')
  })

  it('renders clickable credit buttons when a select handler is provided', () => {
    const html = renderToStaticMarkup(
      <CastDetailView person={makePerson()} onSelectCredit={() => undefined} />,
    )

    expect(html).toContain('<button')
    expect(html).toContain('cast-credit-card is-clickable')
    expect(html).toContain('aria-label="View details for New Show"')
    expect(html).toContain('aria-label="View details for Old Movie"')

    const plain = renderToStaticMarkup(<CastDetailView person={makePerson()} />)
    expect(plain).toContain('<article')
    expect(plain).not.toContain('<button')
  })

  it('disables the card being resolved and renders a resolve error', () => {
    const resolving = renderToStaticMarkup(
      <CastDetailView
        person={makePerson()}
        onSelectCredit={() => undefined}
        resolvingCreditKey="series:101"
      />,
    )
    const disabledButtons = resolving.match(/<button[^>]*disabled[^>]*>/g) ?? []
    expect(disabledButtons).toHaveLength(1)
    expect(disabledButtons[0]).toContain('aria-label="View details for New Show"')

    const failed = renderToStaticMarkup(
      <CastDetailView
        person={makePerson()}
        onSelectCredit={() => undefined}
        creditError="Unable to open title details."
      />,
    )
    expect(failed).toContain('role="alert"')
    expect(failed).toContain('Unable to open title details.')
  })
})

describe('CastDetail', () => {
  const directedCredit = {
    tmdbId: 300, mediaType: 'movie' as const, title: 'Directed Movie', year: '2020',
    character: 'Director', posterUrl: null, rating: null,
  }
  const actedCredit = {
    tmdbId: 301, mediaType: 'series' as const, title: 'Acted Show', year: '2021',
    character: 'Lead', posterUrl: null, rating: null,
  }
  const createdCredit = {
    tmdbId: 302, mediaType: 'series' as const, title: 'Created Show', year: '2019',
    character: 'Creator', posterUrl: null, rating: null,
  }

  it('shows directed, created, and acting credits as text tabs', () => {
    const html = renderToStaticMarkup(
      <CastDetailView person={makePerson({ credits: [actedCredit, directedCredit, createdCredit] })} />,
    )

    expect(html).toContain('role="tablist"')
    expect(html).toContain('>Directed')
    expect(html).toContain('>Created')
    expect(html).toContain('>Filmography')
    expect(html).toMatch(/aria-selected="true"[^>]*>Directed|>Directed[\s\S]{0,80}aria-selected="true"/)
    expect(html).toContain('Directed Movie')
    expect(html).not.toContain('Created Show')
    expect(html).not.toContain('Acted Show')
  })

  it('switches to created credits', () => {
    const html = renderToStaticMarkup(
      <CastDetailView person={makePerson({ credits: [actedCredit, directedCredit, createdCredit] })} tab="created" />,
    )

    expect(html).toContain('Created Show')
    expect(html).not.toContain('Directed Movie')
    expect(html).not.toContain('Acted Show')
  })

  it('shows the filmography tab when requested', () => {
    const html = renderToStaticMarkup(
      <CastDetailView person={makePerson({ credits: [actedCredit, directedCredit] })} tab="filmography" />,
    )

    expect(html).toContain('Acted Show')
    expect(html).not.toContain('Directed Movie')
  })

  it('hides the tab bar when only one kind of credit exists and still shows the total', () => {
    const onlyDirected = renderToStaticMarkup(
      <CastDetailView person={makePerson({ credits: [directedCredit] })} />,
    )

    expect(onlyDirected).not.toContain('role="tablist"')
    expect(onlyDirected).toContain('Directed Movie')
    expect(onlyDirected).toContain('class="person-tab-single"')
    expect(onlyDirected).toContain('credit-total')
    expect(onlyDirected).toContain('>1<')

    const onlyActing = renderToStaticMarkup(
      <CastDetailView person={makePerson({ credits: [actedCredit] })} />,
    )

    expect(onlyActing).not.toContain('role="tablist"')
    expect(onlyActing).toContain('class="person-tab-single"')
    expect(onlyActing).toContain('Filmography')
    expect(onlyActing).toContain('>1<')
  })

  it('renders a back button and loading state before the person loads', () => {
    const html = renderToStaticMarkup(<CastDetail personId={42} onBack={() => undefined} />)

    expect(html).toContain('← Back')
    expect(html).toContain('Loading cast details')
  })
})

describe('CreditCard watched badge', () => {
  it('shows a badge only when the credit is watched', () => {
    const credit = { tmdbId: 1, mediaType: 'movie' as const, title: 'Seen', year: null, posterUrl: null, rating: null }

    expect(renderToStaticMarkup(<CreditCard credit={{ ...credit, watched: true }} />)).toContain('watched-badge')
    expect(renderToStaticMarkup(<CreditCard credit={credit} />)).not.toContain('watched-badge')
  })
})
