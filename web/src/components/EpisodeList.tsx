import { useEffect, useState } from 'react'
import { api, type ItemResponse } from '../api'
import { progressPercent } from '../dashboard'
import { ProgressBar } from './ProgressBar'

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
        if (active) setError(err instanceof Error ? err.message : 'Episode tidak dapat dimuat.')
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
      <section className="episode-dialog" role="dialog" aria-modal="true" aria-label="Detail progres tontonan">
        <button className="dialog-close" aria-label="Tutup" onClick={onClose}>×</button>
        {data ? (
          <>
            <span className="card-kicker">{type === 'series' ? 'PROGRES SERIAL' : 'PROGRES FILM'}</span>
            <h2>{data.item.name}</h2>
            {data.item.releaseInfo && <p className="dialog-subtitle">{data.item.releaseInfo}</p>}
            {type === 'series' && data.episodes.length > 0 ? (
              <div className="episode-list">
                {data.episodes.map((episode) => {
                  const percent = progressPercent(episode.positionMs, episode.durationMs)
                  return (
                    <article className="episode-row" key={episode.videoId}>
                      <div className="episode-number">
                        S{episode.season ?? '–'}<br /><strong>E{episode.episode ?? '–'}</strong>
                      </div>
                      <div className="episode-copy">
                        <strong>{episode.title ?? `Episode ${episode.episode ?? ''}`}</strong>
                        <ProgressBar value={percent} label={`Progres ${episode.title ?? episode.videoId}`} />
                        <small>{episode.state === 'watched' ? 'Selesai ditonton' : `${percent}% selesai`}</small>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : data.item.state ? (
              <p className="empty-inline">
                {data.item.state === 'watched'
                  ? 'Serial ini ditandai selesai. Progres episode akan dilengkapi saat metadata tersedia.'
                  : 'Serial ini ditandai belum ditonton.'}
              </p>
            ) : (
              <p className="empty-inline">Belum ada detail episode untuk judul ini.</p>
            )}
          </>
        ) : error ? (
          <p className="form-error" role="alert">{error}</p>
        ) : (
          <div className="centered-state dialog-loading"><div className="spinner" /><p>Memuat progres…</p></div>
        )}
      </section>
    </div>
  )
}
