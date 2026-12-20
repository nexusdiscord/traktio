import { Check } from 'lucide-react'

export function WatchedBadge() {
  return (
    <span className="watched-badge" aria-label="Watched" title="Watched">
      <Check size={11} strokeWidth={3} aria-hidden="true" />
    </span>
  )
}
