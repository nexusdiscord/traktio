import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { HistoryItem } from '../../web/src/api'
import { MediaCard } from '../../web/src/components/MediaCard'

const item: HistoryItem = {
  metaId: 'tt1',
  type: 'movie',
  name: 'Movie',
  poster: null,
  background: null,
  rating: null,
  episodeStillUrl: null,
  episodeRating: null,
  season: null,
  episode: null,
  episodeTitle: null,
  positionMs: 0,
  durationMs: 0,
  progress: 0.5,
  state: 'in_progress',
  updatedAt: '2026-12-01T00:00:00.000Z',
  day: '2026-12-01',
}

describe('MediaCard dismiss control', () => {
  it('shows a dismiss button when requested', () => {
    const html = renderToStaticMarkup(
      <MediaCard item={item} today="2026-12-01" onClick={() => undefined} onDismiss={() => undefined} />,
    )

    expect(html).toContain('aria-label="Remove Movie from continue watching"')
  })

  it('omits the dismiss button by default', () => {
    const html = renderToStaticMarkup(
      <MediaCard item={item} today="2026-12-01" onClick={() => undefined} />,
    )

    expect(html).not.toContain('media-card-dismiss')
  })
})
