import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ScoreList } from '../../web/src/components/ScoreList'

describe('ScoreList', () => {
  it('renders provider logos next to each score instead of visible text labels', () => {
    const html = renderToStaticMarkup(
      <ScoreList
        scores={{
          imdb: 8.1,
          tmdb: 7.6,
          rottenTomatoes: 97,
          metacritic: 87,
          trakt: 7.8,
          letterboxd: 8,
        }}
      />,
    )

    for (const logo of ['imdb', 'tmdb', 'rt-fresh', 'metacritic', 'trakt', 'letterboxd']) {
      expect(html).toContain(`src="/logos/${logo}.svg"`)
    }
    expect(html).toContain('aria-label="IMDb rating 8.1 out of 10"')
    expect(html).toContain('aria-label="Rotten Tomatoes 97% Fresh"')
    expect(html).toContain('>8.1<')
    expect(html).toContain('>97%<')
    expect(html).not.toContain('class="dialog-score-label"')
  })

  it('uses the rotten icon when Rotten Tomatoes is below 60%', () => {
    const html = renderToStaticMarkup(
      <ScoreList scores={{ rottenTomatoes: 59 }} />,
    )

    expect(html).toContain('src="/logos/rt-rotten.svg"')
    expect(html).toContain('>59%<')
  })

  it('uses the fresh icon at 60% and above', () => {
    const html = renderToStaticMarkup(
      <ScoreList scores={{ rottenTomatoes: 60 }} />,
    )

    expect(html).toContain('src="/logos/rt-fresh.svg"')
    expect(html).toContain('>60%<')
  })
})
