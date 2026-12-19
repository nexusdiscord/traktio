import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemResponse } from '../../web/src/api'
import { EpisodeRow } from '../../web/src/components/EpisodeList'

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
