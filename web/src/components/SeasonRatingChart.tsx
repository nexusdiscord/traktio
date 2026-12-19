import type { ItemResponse } from '../api'
import { formatRating } from '../dashboard'

const CHART_HEIGHT = 132
const TOP = 18
const BOTTOM = 24
const LEFT = 26
const RIGHT = 8
const COLUMN_WIDTH = 34
const BAR_WIDTH = 16
const PLOT_HEIGHT = CHART_HEIGHT - TOP - BOTTOM
const AXIS_VALUES = [0, 5, 10]

interface SeasonRatingChartProps {
  seasonLabel: string
  episodes: ItemResponse['episodes'][number][]
}

export function SeasonRatingChart({ seasonLabel, episodes }: SeasonRatingChartProps) {
  const hasValidRating = episodes.some((episode) => formatRating(episode.rating) !== null)
  if (!hasValidRating) return null

  const width = LEFT + RIGHT + Math.max(episodes.length * COLUMN_WIDTH, 160)
  const yFor = (value: number) => TOP + PLOT_HEIGHT - (value / 10) * PLOT_HEIGHT
  const baseline = TOP + PLOT_HEIGHT

  return (
    <div className="season-rating-chart">
      <svg
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        width={width}
        height={CHART_HEIGHT}
        role="img"
        aria-label={`Episode ratings for ${seasonLabel}`}
      >
        {AXIS_VALUES.map((value) => (
          <g key={value}>
            <line
              className="season-rating-grid"
              x1={LEFT}
              x2={width - RIGHT}
              y1={yFor(value)}
              y2={yFor(value)}
            />
            <text
              className="season-rating-axis"
              x={LEFT - 6}
              y={yFor(value) + 3}
              textAnchor="end"
            >
              {value}
            </text>
          </g>
        ))}
        {episodes.map((episode, index) => {
          const center = LEFT + index * COLUMN_WIDTH + COLUMN_WIDTH / 2
          const episodeNumber = episode.episode ?? index + 1
          const formatted = formatRating(episode.rating)
          const value = formatted === null ? null : Math.max(0, Math.min(10, episode.rating!))
          const barY = value === null ? baseline : yFor(value)
          const episodeTitle = episode.title ?? `Episode ${episodeNumber}`
          return (
            <g key={episode.videoId}>
              {value !== null && formatted !== null && (
                <>
                  <title>
                    {`S${episode.season ?? '–'}E${episodeNumber} · ${episodeTitle} · ${formatted}`}
                  </title>
                  <rect
                    className="season-rating-bar"
                    x={center - BAR_WIDTH / 2}
                    y={barY}
                    width={BAR_WIDTH}
                    height={baseline - barY}
                    rx={2}
                  />
                  <text
                    className="season-rating-value"
                    x={center}
                    y={barY - 4}
                    textAnchor="middle"
                  >
                    {formatted}
                  </text>
                </>
              )}
              <text
                className="season-rating-label"
                x={center}
                y={CHART_HEIGHT - 8}
                textAnchor="middle"
              >
                {`E${episodeNumber}`}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
