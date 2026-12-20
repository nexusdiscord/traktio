import type { WatchlistItem } from '../api'
import { WatchedBadge } from './WatchedBadge'

interface WatchlistCardProps {
  item: WatchlistItem
  onOpen?: () => void
  onRemove?: () => void
  removing?: boolean
}

export function WatchlistCard({ item, onOpen, onRemove, removing = false }: WatchlistCardProps) {
  const meta = `${item.type === 'series' ? 'Series' : 'Movie'}${item.releaseInfo ? ` \u00b7 ${item.releaseInfo}` : ''}`
  return (
    <article className="watchlist-card">
      <button
        className="watchlist-card-main"
        type="button"
        onClick={() => onOpen?.()}
        aria-label={`View details for ${item.name}`}
      >
        <span className="watchlist-poster">
          <span className="watchlist-poster-fallback" aria-hidden="true">
            {item.name.slice(0, 1).toUpperCase()}
          </span>
          {item.poster && (
            <img
              src={item.poster}
              alt={`${item.name} cover`}
              loading="lazy"
              onError={(event) => { event.currentTarget.hidden = true }}
            />
          )}
          {item.watched && <WatchedBadge />}
        </span>
        <span className="watchlist-card-copy">
          <strong className="watchlist-card-title">{item.name}</strong>
          <span className="watchlist-card-meta">{meta}</span>
        </span>
      </button>
      <button
        className="watchlist-remove"
        type="button"
        onClick={() => onRemove?.()}
        disabled={removing}
        aria-label={`Remove ${item.name} from watchlist`}
      >
        {removing ? 'Removing...' : 'Remove'}
      </button>
    </article>
  )
}
