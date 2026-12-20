import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemResponse } from '../../web/src/api'
import { SeasonRatingChart, ratingTone, showEpisodeLabel } from '../../web/src/components/SeasonRatingChart'

function makeEpisode(overrides: Partial<ItemResponse['episodes'][number]>): ItemResponse['episodes'][number] {
  return {
    videoId: 'tt-show:1:1',
    season: 1,
    episode: 1,
    title: 'Pilot',
    overview: null,
    stillUrl: null,
    rating: null,
    positionMs: 0,
    durationMs: 0,
    progress: 0,
    state: 'in_progress',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('SeasonRatingChart', () => {
  it('renders a bar for each rated episode and labels unrated ones', () => {
    const html = renderToStaticMarkup(
      <SeasonRatingChart
        seasonLabel="Season 1"
        episodes={[
          makeEpisode({ videoId: 'tt-show:1:1', episode: 1, title: 'Pilot & More', rating: 8.4 }),
          makeEpisode({ videoId: 'tt-show:1:2', episode: 2, title: 'Second', rating: null }),
          makeEpisode({ videoId: 'tt-show:1:3', episode: 3, title: 'Third', rating: 7.2 }),
        ]}
      />,
    )

    expect(html).toContain('aria-label="Episode ratings for Season 1"')
    expect(html).toContain('>E1<')
    expect(html).toContain('>E2<')
    expect(html).toContain('>E3<')
    expect(html).toContain('>8.4<')
    expect(html).toContain('>7.2<')
    expect(html).toContain('S1E1 · Pilot &amp; More · 8.4')
    expect(html.match(/class="season-rating-bar"/g)).toHaveLength(2)
  })

  it('renders nothing when no episode has a valid rating', () => {
    const html = renderToStaticMarkup(
      <SeasonRatingChart
        seasonLabel="Season 1"
        episodes={[
          makeEpisode({ episode: 1, rating: null }),
          makeEpisode({ episode: 2, rating: undefined }),
          makeEpisode({ episode: 3, rating: 0 }),
          makeEpisode({ episode: 4, rating: 11 }),
          makeEpisode({ episode: 5, rating: Number.NaN }),
        ]}
      />,
    )

    expect(html).toBe('')
  })

  it('renders responsive flex bars with percentage heights and full-width layout', () => {
    const html = renderToStaticMarkup(
      <SeasonRatingChart
        seasonLabel="Season 1"
        episodes={[
          makeEpisode({ videoId: 'tt-show:1:1', episode: 1, rating: 8.4 }),
          makeEpisode({ videoId: 'tt-show:1:2', episode: 2, rating: 10 }),
        ]}
      />,
    )

    expect(html).not.toContain('<svg')
    expect(html).toContain('class="season-rating-chart"')
    expect(html).toContain('style="height:84%"')
    expect(html).toContain('style="height:100%"')
  })

  it('assigns a rating tone to each bar from the displayed score', () => {
    const html = renderToStaticMarkup(
      <SeasonRatingChart
        seasonLabel="Season 1"
        episodes={[
          makeEpisode({ videoId: 'tt-show:1:1', episode: 1, rating: 4.9 }),
          makeEpisode({ videoId: 'tt-show:1:2', episode: 2, rating: 5 }),
          makeEpisode({ videoId: 'tt-show:1:3', episode: 3, rating: 6.9 }),
          makeEpisode({ videoId: 'tt-show:1:4', episode: 4, rating: 7 }),
          makeEpisode({ videoId: 'tt-show:1:5', episode: 5, rating: 7.9 }),
          makeEpisode({ videoId: 'tt-show:1:6', episode: 6, rating: 8 }),
          makeEpisode({ videoId: 'tt-show:1:7', episode: 7, rating: 4.96 }),
        ]}
      />,
    )

    expect(html).toContain('class="season-rating-bar" data-tone="bad" style="height:49%"')
    expect(html).toContain('class="season-rating-bar" data-tone="low" style="height:50%"')
    expect(html).toContain('class="season-rating-bar" data-tone="low" style="height:69%"')
    expect(html).toContain('class="season-rating-bar" data-tone="mid" style="height:70%"')
    expect(html).toContain('class="season-rating-bar" data-tone="mid" style="height:79%"')
    expect(html).toContain('class="season-rating-bar" data-tone="good" style="height:80%"')
    expect(html.match(/data-tone="low"/g)).toHaveLength(3)
  })

  it('maps rating thresholds to tones', () => {
    expect(ratingTone(4.9)).toBe('bad')
    expect(ratingTone(5)).toBe('low')
    expect(ratingTone(6.9)).toBe('low')
    expect(ratingTone(7)).toBe('mid')
    expect(ratingTone(7.9)).toBe('mid')
    expect(ratingTone(8)).toBe('good')
    expect(ratingTone(10)).toBe('good')
  })

  it('thins episode labels on dense seasons', () => {
    const episodes = Array.from({ length: 24 }, (_, index) =>
      makeEpisode({ videoId: `tt-show:1:${index + 1}`, episode: index + 1, rating: 8 }))
    const html = renderToStaticMarkup(<SeasonRatingChart seasonLabel="Season 1" episodes={episodes} />)

    expect(html).toContain('class="season-rating-bars is-dense"')
    for (const label of ['E1', 'E5', 'E10', 'E15', 'E20', 'E24']) {
      expect(html).toContain(`>${label}<`)
    }
    for (const label of ['E2', 'E3', 'E4', 'E6']) {
      expect(html).not.toContain(`>${label}<`)
    }
  })

  it('keeps every label on short seasons', () => {
    const html = renderToStaticMarkup(
      <SeasonRatingChart
        seasonLabel="Season 1"
        episodes={[
          makeEpisode({ videoId: 'tt-show:1:1', episode: 1, rating: 8.4 }),
          makeEpisode({ videoId: 'tt-show:1:2', episode: 2, rating: 7.2 }),
          makeEpisode({ videoId: 'tt-show:1:3', episode: 3, rating: 6.1 }),
        ]}
      />,
    )

    expect(html).not.toContain('is-dense')
    expect(html).toContain('>E1<')
    expect(html).toContain('>E2<')
    expect(html).toContain('>E3<')
  })

  it('decides which episode labels to show', () => {
    expect(showEpisodeLabel(0, 3)).toBe(true)
    expect(showEpisodeLabel(2, 3)).toBe(true)
    expect(showEpisodeLabel(0, 24)).toBe(true)
    expect(showEpisodeLabel(1, 24)).toBe(false)
    expect(showEpisodeLabel(4, 24)).toBe(true)
    expect(showEpisodeLabel(23, 24)).toBe(true)
  })
})
