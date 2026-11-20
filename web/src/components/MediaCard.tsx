import type { HistoryItem } from '../api'
import { formatTimeAgo, progressPercent } from '../dashboard'
import { ProgressBar } from './ProgressBar'

interface MediaCardProps {
  item: HistoryItem
  onClick?: () => void
}

export function MediaCard({ item, onClick }: MediaCardProps) {
  const contents = (
    <>
      <div className="media-poster">
        {item.poster
          ? <img src={item.poster} alt="" loading="lazy" />
          : <span>{item.name.slice(0, 1).toUpperCase()}</span>}
        {item.state === 'watched' && <span className="watched-badge" aria-label="Sudah ditonton">✓</span>}
      </div>
      <div className="media-card-copy">
        <span className="media-card-type">
          {item.type === 'series' ? 'SERIAL' : 'FILM'}
          {item.type === 'series' && item.season !== null && item.episode !== null &&
            ` · S${item.season} E${item.episode}`}
        </span>
        <h3>{item.name}</h3>
        {item.episodeTitle && <p className="media-episode">{item.episodeTitle}</p>}
        <ProgressBar value={progressPercent(item.positionMs, item.durationMs)} label={`Progres ${item.name}`} />
        <span className="media-card-meta">
          {item.state === 'watched' ? 'Selesai ditonton' :
            `${progressPercent(item.positionMs, item.durationMs)}% selesai`}
          <span>·</span>{formatTimeAgo(item.updatedAt)}
        </span>
      </div>
      {onClick && <span className="media-card-arrow" aria-hidden="true">↗</span>}
    </>
  )

  if (onClick) {
    return <button className="media-card" onClick={onClick}>{contents}</button>
  }
  return <article className="media-card media-card-static">{contents}</article>
}
