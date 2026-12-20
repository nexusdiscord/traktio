import type { HistoryItem } from '../api'
import { formatAirCountdown, formatTimeAgo, historyArtwork, historyPoster } from '../dashboard'
import { ProgressBar } from './ProgressBar'
import { WatchedBadge } from './WatchedBadge'

interface MediaCardProps {
  item: HistoryItem
  today: string
  onClick?: () => void
  onDismiss?: () => void
}

export function MediaCard({ item, today, onClick, onDismiss }: MediaCardProps) {
  const artwork = historyArtwork(item)
  const poster = historyPoster(item)
  const airing = item.nextEpisode
    ? formatAirCountdown(item.nextEpisode.airDate, today)
    : null
  const contents = (
    <>
      <div className="media-art">
        {artwork
          ? <img className="media-art-image" src={artwork} alt="" loading="lazy" />
          : <span className="media-art-fallback">{item.name.slice(0, 1).toUpperCase()}</span>}
        <span className="media-art-shade" aria-hidden="true" />
        {item.completed && <WatchedBadge />}
        <div className="media-art-overlay">
          {poster && <img className="media-art-poster" src={poster} alt="" loading="lazy" />}
          <div className="media-art-info">
            <div className="media-art-labels">
              <span className="media-card-type">{item.type === 'series' ? 'SERIES' : 'MOVIE'}</span>
            </div>
            <div className="media-title-line">
              <h3>{item.name}</h3>
            </div>
            <div className="media-episode-line">
              <p className="media-episode">
                {item.type === 'series' && item.season !== null && item.episode !== null
                  ? `S${item.season} E${item.episode}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                  : item.state === 'watched' ? 'Watched' : 'Movie'}
              </p>
            </div>
            <ProgressBar value={Math.round(item.progress * 100)} label={`Progress for ${item.name}`} />
            <span className="media-card-meta">
              {item.state === 'watched' ? 'Watched' :
                `${Math.round(item.progress * 100)}% complete`}
              <span>·</span>{formatTimeAgo(item.updatedAt)}
            </span>
          </div>
        </div>
      </div>
      {airing && item.nextEpisode && (
        <div className="media-card-copy">
          <p className="media-next-air">
            <strong>{airing}</strong>
            <span> · Next S{item.nextEpisode.season} E{item.nextEpisode.episode}
              {item.nextEpisode.title ? ` · ${item.nextEpisode.title}` : ''}</span>
          </p>
        </div>
      )}
    </>
  )

  if (onClick) {
    return (
      <div className="media-card-shell">
        <button className="media-card" type="button" onClick={onClick} aria-label={`Show details for ${item.name}`}>{contents}</button>
        {onDismiss && (
          <button
            className="media-card-dismiss"
            type="button"
            aria-label={`Remove ${item.name} from continue watching`}
            onClick={onDismiss}
          >
            ×
          </button>
        )}
      </div>
    )
  }
  return <article className="media-card media-card-static">{contents}</article>
}
