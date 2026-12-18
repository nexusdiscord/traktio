import { formatRating } from '../dashboard'

interface RatingBadgeProps {
  rating: number | null | undefined
  description?: string
}

export function RatingBadge({ rating, description = 'TMDB rating' }: RatingBadgeProps) {
  const formatted = formatRating(rating)
  if (!formatted) return null
  const label = `${description} ${formatted} out of 10`
  return (
    <span className="rating-badge" aria-label={label} title={label}>
      <span aria-hidden="true">★</span> {formatted}
    </span>
  )
}
