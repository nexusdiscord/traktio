import { useEffect, useState } from 'react'
import { api, type ItemResponse } from '../api'
import { progressPercent } from '../dashboard'
import { ProgressBar } from './ProgressBar'
import { RatingBadge } from './RatingBadge'

interface EpisodeListProps {
  type: 'movie' | 'series'
  id: string
  onClose: () => void
}

export function EpisodeList({ type, id, onClose }: EpisodeListProps) {
  const [data, setData] = useState<ItemResponse | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.getItem(type, id)
      .then((result) => { if (active) setData(result) })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load episode details.')
      })
    return () => { active = false }
  }, [type, id])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="episode-dialog" role="dialog" aria-modal="true" aria-label="Watch progress details">
        <button className="dialog-close" aria-label="Close" onClick={onClose}>×</button>
        {data ? (
          <>
            <span className="card-kicker">{type === 'series' ? 'SERIES PROGRESS' : 'MOVIE PROGRESS'}</span>
            <div className="dialog-title-line">
              <h2>{data.item.name}</h2>
              <RatingBadge rating={data.item.rating} />
            </div>
            {data.item.releaseInfo && <p className="dialog-subtitle">{data.item.releaseInfo}</p>}
            {type === 'series' && data.episodes.length > 0 ? (
              <div className="episode-list">
                {data.episodes.map((episode) => {
                  const percent = episode.progress !== undefined
                    ? Math.round(episode.progress * 100)
                    : progressPercent(episode.positionMs, episode.durationMs)
                  const episodeName = episode.title ?? `Episode ${episode.episode ?? ''}`
                  return (
                    <article className="episode-row" key={episode.videoId}>
                      <div className="episode-still">
                        {episode.stillUrl
                          ? <img
                              src={episode.stillUrl}
                              alt={`${episodeName} episode still`}
                              loading="lazy"
                              onError={(event) => { event.currentTarget.hidden = true }}
                            />
                          : <span aria-hidden="true">S{episode.season ?? '–'} E{episode.episode ?? '–'}</span>}
                      </div>
                      <div className="episode-copy">
                        <small className="episode-number">S{episode.season ?? '–'} · E{episode.episode ?? '–'}</small>
                        <div className="episode-title-line">
                          <strong>{episodeName}</strong>
                          <RatingBadge rating={episode.rating} />
                        </div>
                        <ProgressBar value={percent} label={`Progress for ${episode.title ?? episode.videoId}`} />
                        <small>{episode.state === 'watched' ? 'Watched' : `${percent}% complete`}</small>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : data.item.state ? (
              <p className="empty-inline">
                {data.item.state === 'watched'
                  ? 'This series is marked as watched. Episode progress will appear when metadata is available.'
                  : 'This series is marked as unwatched.'}
              </p>
            ) : (
              <p className="empty-inline">No episode details are available for this title.</p>
            )}
          </>
        ) : error ? (
          <p className="form-error" role="alert">{error}</p>
        ) : (
          <div className="centered-state dialog-loading"><div className="spinner" /><p>Loading progress…</p></div>
        )}
      </section>
    </div>
  )
}
