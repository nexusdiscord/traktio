import type { ItemResponse } from '../api'
import { formatRating } from '../dashboard'

const AXIS_VALUES = [10, 5, 0]

interface SeasonRatingChartProps {
  seasonLabel: string
  episodes: ItemResponse['episodes'][number][]
}

export function SeasonRatingChart({ seasonLabel, episodes }: SeasonRatingChartProps) {
  const hasValidRating = episodes.some((episode) => formatRating(episode.rating) !== null)
  if (!hasValidRating) return null

  return (
    <div className="season-rating-chart" role="img" aria-label={`Episode ratings for ${seasonLabel}`}>
      <div className="season-rating-axis" aria-hidden="true">
        {AXIS_VALUES.map((value) => (
          <span key={value}>{value}</span>
        ))}
      </div>
      <div className="season-rating-body">
        <div className="season-rating-grid" aria-hidden="true">
          {AXIS_VALUES.map((value) => (
            <span key={value} style={{ bottom: `${value * 10}%` }} />
          ))}
        </div>
        <div className="season-rating-bars">
          {episodes.map((episode, index) => {
            const episodeNumber = episode.episode ?? index + 1
            const formatted = formatRating(episode.rating)
            const episodeTitle = episode.title ?? `Episode ${episodeNumber}`
            const tooltip = formatted === null
              ? undefined
              : `S${episode.season ?? '–'}E${episodeNumber} · ${episodeTitle} · ${formatted}`
            const heightPercent = formatted === null ? null : Math.round(Number(formatted) * 10)
            return (
              <div className="season-rating-column" key={episode.videoId} title={tooltip}>
                <div className="season-rating-bar-area">
                  {formatted !== null && heightPercent !== null && (
                    <div className="season-rating-bar" style={{ height: `${heightPercent}%` }}>
                      <span className="season-rating-value">{formatted}</span>
                    </div>
                  )}
                </div>
                <span className="season-rating-label">{`E${episodeNumber}`}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
