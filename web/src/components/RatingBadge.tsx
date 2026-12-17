import { formatRating } from '../dashboard'

interface RatingBadgeProps {
  rating: number | null | undefined
}

export function RatingBadge({ rating }: RatingBadgeProps) {
  const formatted = formatRating(rating)
  if (!formatted) return null
  const label = `TMDB rating ${formatted} out of 10`
  return (
    <span className="rating-badge" aria-label={label} title={label}>
      <span aria-hidden="true">★</span> {formatted}
    </span>
  )
}
