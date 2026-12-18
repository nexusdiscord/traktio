import type { ItemScores } from '../api'
import { formatScores } from '../dashboard'

interface ScoreListProps {
  scores?: ItemScores | null
  fallbackRating?: number | null
}

export function ScoreList({ scores, fallbackRating }: ScoreListProps) {
  const entries = formatScores(scores, fallbackRating)
  if (entries.length === 0) return null
  return (
    <div className="dialog-scores-line" aria-label="Ratings">
      {entries.map((entry) => (
        <span className="dialog-score" key={entry.key} aria-label={entry.ariaLabel} title={entry.ariaLabel}>
          <img className="dialog-score-logo" src={entry.logo} alt="" aria-hidden="true" />
          <strong>{entry.value}</strong>
        </span>
      ))}
    </div>
  )
}
