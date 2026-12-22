import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemCastMember, ItemDetails, ItemPerson, ItemProductionCompany, ItemResponse } from '../../web/src/api'
import { CastMemberCard, DetailArtwork, DetailFacts, DirectorList, EpisodeRow, FollowButton, ProductionCompanyCard, SeasonEpisodesPanel, SimilarTitles, TitleDetail, TrailerThumbnails, WatchedButton, WatchlistButton } from '../../web/src/components/EpisodeList'

const episode: ItemResponse['episodes'][number] = {
  videoId: 'tt-episode:1:1',
  season: 1,
  episode: 1,
  title: 'Pilot',
  overview: 'Pilot synopsis.',
  stillUrl: null,
  rating: 8.1,
  positionMs: 0,
  durationMs: 0,
  progress: 0,
  state: 'in_progress',
  updatedAt: '2026-12-01T00:00:00.000Z',
}

describe('EpisodeRow', () => {
  it('renders the episode overview when present', () => {
    const html = renderToStaticMarkup(<EpisodeRow episode={episode} />)

    expect(html).toContain('Pilot synopsis.')
    expect(html).toContain('class="episode-overview"')
  })

  it('omits the overview paragraph when no overview is available', () => {
    const html = renderToStaticMarkup(<EpisodeRow episode={{ ...episode, overview: null }} />)

    expect(html).not.toContain('episode-overview')
  })

  it('offers a watched toggle when a handler is provided', () => {
    const onToggleWatched = () => undefined
    const unwatched = renderToStaticMarkup(<EpisodeRow episode={episode} onToggleWatched={onToggleWatched} />)
    expect(unwatched).toContain('episode-status-line')
    expect(unwatched).toContain('Mark watched')

    const watched = renderToStaticMarkup(
      <EpisodeRow episode={{ ...episode, state: 'watched' }} onToggleWatched={onToggleWatched} />,
    )
    expect(watched).toContain('Mark unwatched')

    const busy = renderToStaticMarkup(
      <EpisodeRow episode={episode} onToggleWatched={onToggleWatched} watchedBusy />,
    )
    expect(busy).toContain('disabled')
  })

  it('omits the watched toggle without a handler', () => {
    expect(renderToStaticMarkup(<EpisodeRow episode={episode} />)).not.toContain('Mark watched')
  })
})

describe('CastMemberCard', () => {
  const member: ItemCastMember = {
    tmdbId: 42,
    name: 'Jim Parsons',
    character: 'Sheldon Cooper',
    profileUrl: 'https://image/actor.jpg',
  }

  it('renders a clickable button when a TMDB person id is available', () => {
    const html = renderToStaticMarkup(<CastMemberCard member={member} />)

    expect(html).toContain('<button')
    expect(html).toContain('is-clickable')
    expect(html).toContain('aria-label="View cast detail for Jim Parsons"')
    expect(html).toContain('Jim Parsons')
    expect(html).toContain('Sheldon Cooper')
    expect(html).toContain('https://image/actor.jpg')
  })

  it('renders a non-clickable card when no TMDB person id is available', () => {
    const html = renderToStaticMarkup(<CastMemberCard member={{ ...member, tmdbId: null }} />)

    expect(html).toContain('<article')
    expect(html).not.toContain('<button')
    expect(html).toContain('Jim Parsons')
    expect(html).toContain('Sheldon Cooper')
  })

  it('renders a non-clickable card for legacy cached cast entries without tmdbId', () => {
    const { tmdbId: _tmdbId, ...legacy } = member
    const html = renderToStaticMarkup(<CastMemberCard member={legacy as ItemCastMember} />)

    expect(html).toContain('<article')
    expect(html).not.toContain('<button')
    expect(html).toContain('Jim Parsons')
  })
})

describe('DirectorList', () => {
  const director: ItemPerson = {
    tmdbId: 601,
    name: 'Jane Director',
    profileUrl: 'https://image/jane.jpg',
  }

  it('renders clickable directors with a profile photo', () => {
    const html = renderToStaticMarkup(<DirectorList directors={[director]} onSelect={() => undefined} />)

    expect(html).toContain('<button')
    expect(html).toContain('detail-director is-clickable')
    expect(html).toContain('aria-label="View cast detail for Jane Director"')
    expect(html).toContain('https://image/jane.jpg')
    expect(html).toContain('Jane Director')
  })

  it('renders non-clickable directors when no TMDB id is available', () => {
    const html = renderToStaticMarkup(
      <DirectorList directors={[{ ...director, tmdbId: null, profileUrl: null }]} />,
    )

    expect(html).toContain('<span class="detail-director"')
    expect(html).not.toContain('<button')
    expect(html).toContain('>J<')
    expect(html).toContain('Jane Director')
  })

  it('renders legacy cached director names as non-clickable entries', () => {
    const html = renderToStaticMarkup(<DirectorList directors={['Legacy Director'] as unknown as ItemPerson[]} />)

    expect(html).toContain('<span class="detail-director"')
    expect(html).not.toContain('<button')
    expect(html).toContain('Legacy Director')
  })
})

describe('ProductionCompanyCard', () => {
  const company: ItemProductionCompany = {
    tmdbId: 174,
    name: 'Warner Bros. Pictures',
    logoUrl: 'https://image/studio.png',
  }

  it('renders a clickable studio logo button when a TMDB id is available', () => {
    const html = renderToStaticMarkup(
      <ProductionCompanyCard company={company} onSelect={() => undefined} />,
    )

    expect(html).toContain('<button')
    expect(html).toContain('detail-company is-clickable')
    expect(html).toContain('aria-label="View studio details for Warner Bros. Pictures"')
    expect(html).toContain('src="https://image/studio.png"')
    expect(html).toContain('alt="Warner Bros. Pictures"')
  })

  it('renders a non-clickable company name when no TMDB id or logo is available', () => {
    const html = renderToStaticMarkup(
      <ProductionCompanyCard company={{ ...company, tmdbId: null, logoUrl: null }} />,
    )

    expect(html).toContain('<span')
    expect(html).not.toContain('<button')
    expect(html).toContain('detail-company-name')
    expect(html).toContain('Warner Bros. Pictures')
  })

  it('renders a non-clickable company for legacy cached entries without tmdbId', () => {
    const { tmdbId: _tmdbId, ...legacy } = company
    const html = renderToStaticMarkup(
      <ProductionCompanyCard company={legacy as ItemProductionCompany} />,
    )

    expect(html).not.toContain('<button')
    expect(html).toContain('https://image/studio.png')
  })
})

describe('DetailArtwork', () => {
  it('renders a decorative backdrop image for the title art', () => {
    const html = renderToStaticMarkup(<DetailArtwork url="https://image/backdrop.jpg" />)

    expect(html).toContain('class="title-detail-art"')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('src="https://image/backdrop.jpg"')
    expect(html).toContain('alt=""')
  })
})

describe('WatchlistButton', () => {
  it('offers adding to the watchlist by default', () => {
    const html = renderToStaticMarkup(
      <WatchlistButton watchlisted={false} watched={false} onToggle={() => undefined} />,
    )

    expect(html).toContain('class="watchlist-button"')
    expect(html).toContain('Add to watchlist')
    expect(html).toContain('aria-pressed="false"')
    expect(html).not.toContain('disabled')
  })

  it('shows the in-watchlist state as a pressed toggle', () => {
    const html = renderToStaticMarkup(
      <WatchlistButton watchlisted watched={false} onToggle={() => undefined} />,
    )

    expect(html).toContain('In watchlist')
    expect(html).toContain('is-added')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('Remove from watchlist')
    expect(html).not.toContain('disabled')
  })

  it('disables the button for watched titles and while busy', () => {
    const watched = renderToStaticMarkup(
      <WatchlistButton watchlisted={false} watched onToggle={() => undefined} />,
    )
    expect(watched).toContain('In watchlist')
    expect(watched).toContain('disabled')

    const busy = renderToStaticMarkup(
      <WatchlistButton watchlisted={false} watched={false} busy onToggle={() => undefined} />,
    )
    expect(busy).toContain('disabled')
    expect(busy).toContain('aria-busy="true"')
  })
})

describe('DetailFacts', () => {
  const details: ItemDetails = {
    overview: null,
    genres: ['Drama'],
    runtime: 120,
    releaseDate: '2026-03-04',
    digitalReleaseDate: '2026-11-10',
    directors: [],
    creators: [],
    cast: [],
    productionCompanies: [],
    productionCountries: [],
  }

  it('shows the digital release date for movies after the release date', () => {
    const html = renderToStaticMarkup(<DetailFacts type="movie" details={details} />)

    expect(html).toContain('<dt>Released</dt><dd>Mar 4, 2026</dd>')
    expect(html).toContain('<dt>Digital release</dt><dd>Nov 10, 2026</dd>')
    expect(html.indexOf('<dt>Released</dt>')).toBeLessThan(html.indexOf('<dt>Digital release</dt>'))
  })

  it('omits the digital release date for series or when unavailable', () => {
    const seriesHtml = renderToStaticMarkup(<DetailFacts type="series" details={details} />)
    expect(seriesHtml).not.toContain('Digital release')
    expect(seriesHtml).toContain('<dt>Released</dt><dd>Mar 4, 2026</dd>')

    const { digitalReleaseDate: _digitalReleaseDate, ...withoutDate } = details
    expect(renderToStaticMarkup(<DetailFacts type="movie" details={withoutDate} />)).not.toContain('Digital release')
  })

  it('renders the digital release fact when it is the only fact', () => {
    const html = renderToStaticMarkup(
      <DetailFacts
        type="movie"
        details={{ ...details, genres: [], runtime: null, releaseDate: null, directors: [] }}
      />,
    )

    expect(html).toContain('class="detail-facts"')
    expect(html).toContain('<dt>Digital release</dt><dd>Nov 10, 2026</dd>')
  })

  it('renders directors for movies and creators for series with separate labels', () => {
    const movie = renderToStaticMarkup(
      <DetailFacts
        type="movie"
        details={{
          ...details,
          directors: [{ tmdbId: 1, name: 'Movie Director', profileUrl: null }],
          creators: [{ tmdbId: 2, name: 'Movie Creator', profileUrl: null }],
        }}
      />,
    )
    expect(movie).toContain('<dt>Directed by</dt>')
    expect(movie).toContain('Movie Director')
    expect(movie).toContain('<dt>Created by</dt>')
    expect(movie).toContain('Movie Creator')

    const series = renderToStaticMarkup(
      <DetailFacts
        type="series"
        details={{
          ...details,
          directors: [{ tmdbId: 1, name: 'Series Director', profileUrl: null }],
          creators: [{ tmdbId: 2, name: 'Series Creator', profileUrl: null }],
        }}
      />,
    )
    expect(series).toContain('<dt>Directed by</dt>')
    expect(series).toContain('Series Director')
    expect(series).toContain('<dt>Created by</dt>')
    expect(series).toContain('Series Creator')
  })

  it('omits the directors and creators facts when empty', () => {
    const html = renderToStaticMarkup(
      <DetailFacts type="series" details={{ ...details, directors: [], creators: [] }} />,
    )
    expect(html).not.toContain('Directed by')
    expect(html).not.toContain('Created by')
  })
})

describe('title detail back navigation', () => {
  it('shows a Back button on nested title details only', () => {
    const nested = renderToStaticMarkup(<TitleDetail type="movie" id="tt1234567" onBack={() => undefined} />)
    expect(nested).toContain('class="detail-back"')
    expect(nested).toContain('← Back')

    const root = renderToStaticMarkup(<TitleDetail type="movie" id="tt1234567" />)
    expect(root).not.toContain('detail-back')
    expect(root).not.toContain('← Back')
  })
})

describe('SeasonEpisodesPanel', () => {
  it('renders the season rating chart above the episode list', () => {
    const html = renderToStaticMarkup(
      <SeasonEpisodesPanel
        seasonLabel="Season 1"
        labelledBy="season-tab-season:1"
        episodes={[episode]}
      />,
    )

    const chartIndex = html.indexOf('class="season-rating-chart"')
    const listIndex = html.indexOf('class="episode-list"')

    expect(html).toContain('role="tabpanel"')
    expect(html).toContain('aria-labelledby="season-tab-season:1"')
    expect(chartIndex).toBeGreaterThan(-1)
    expect(listIndex).toBeGreaterThan(chartIndex)
  })

  it('scopes season panel ids for stacked title views', () => {
    const html = renderToStaticMarkup(
      <SeasonEpisodesPanel
        seasonLabel="Season 1"
        labelledBy="season-tab-view-1-season:1"
        episodes={[episode]}
        panelId="season-episodes-view-1"
      />,
    )

    expect(html).toContain('id="season-episodes-view-1"')
    expect(html).toContain('aria-labelledby="season-tab-view-1-season:1"')
  })
})

describe('SimilarTitles', () => {
  it('renders similar titles as credit cards', () => {
    const html = renderToStaticMarkup(
      <SimilarTitles
        titles={[{ tmdbId: 1, mediaType: 'movie', title: 'Similar One', year: '2020', posterUrl: null, rating: 7.8 }]}
        onSelect={() => undefined}
      />,
    )

    expect(html).toContain('More like this')
    expect(html).toContain('aria-label="View details for Similar One"')
  })

  it('renders nothing when there are no similar titles', () => {
    expect(renderToStaticMarkup(<SimilarTitles titles={[]} />)).toBe('')
  })
})

describe('SimilarTitles paging', () => {
  it('shows six titles at a time with a load more tile', () => {
    const titles = Array.from({ length: 8 }, (_, index) => ({
      tmdbId: index + 1, mediaType: 'movie' as const, title: `Similar ${index + 1}`,
      year: '2020', posterUrl: null, rating: 7,
    }))
    const html = renderToStaticMarkup(<SimilarTitles titles={titles} />)

    expect(html).toContain('similar-grid')
    expect(html.match(/class="cast-credit-card"/g)).toHaveLength(6)
    expect(html).toContain('Load more')
    expect(html).not.toContain('Similar 7')
  })
})

describe('TrailerThumbnails', () => {
  it('renders small trailer links', () => {
    const html = renderToStaticMarkup(
      <TrailerThumbnails trailers={[{ key: 'AAA', name: 'Official Trailer', type: 'Trailer' }]} />,
    )

    expect(html).toContain('trailer-thumbs')
    expect(html).toContain('https://img.youtube.com/vi/AAA/mqdefault.jpg')
    expect(html).toContain('href="https://www.youtube.com/watch?v=AAA"')
    expect(html).toContain('aria-label="Watch Official Trailer on YouTube"')
  })

  it('renders nothing without trailers', () => {
    expect(renderToStaticMarkup(<TrailerThumbnails trailers={[]} />)).toBe('')
  })
})

describe('WatchedButton', () => {
  it('toggles between watched labels', () => {
    expect(renderToStaticMarkup(<WatchedButton watched={false} />)).toContain('Mark watched')
    expect(renderToStaticMarkup(<WatchedButton watched />)).toContain('Mark unwatched')
    expect(renderToStaticMarkup(<WatchedButton watched={false} busy />)).toContain('disabled')
  })
})

describe('FollowButton', () => {
  it('toggles between follow labels', () => {
    expect(renderToStaticMarkup(<FollowButton following={false} />)).toContain('Follow')
    expect(renderToStaticMarkup(<FollowButton following />)).toContain('Unfollow')
    expect(renderToStaticMarkup(<FollowButton following={false} busy />)).toContain('disabled')
  })
})

describe('EpisodeRow air date', () => {
  it('shows the air date next to the episode number', () => {
    const html = renderToStaticMarkup(<EpisodeRow episode={{ ...episode, airDate: '2026-01-05' }} />)

    expect(html).toContain('Jan 5, 2026')
  })
})
