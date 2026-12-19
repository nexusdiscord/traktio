import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemCastMember, ItemResponse } from '../../web/src/api'
import { CastMemberCard, EpisodeRow, SeasonEpisodesPanel } from '../../web/src/components/EpisodeList'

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
})
