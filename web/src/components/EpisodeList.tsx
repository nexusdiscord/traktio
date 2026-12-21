import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type ItemCastMember, type ItemPerson, type ItemProductionCompany, type ItemResponse, type SimilarTitle, type TitleTrailer } from '../api'
import { formatAirDate, formatSeriesStatus, groupEpisodesBySeason, progressPercent, resolveActiveSeason } from '../dashboard'
import { CreditCard } from './CastDetail'
import { AddToCatalog } from './CustomCatalogs'
import { ProgressBar } from './ProgressBar'
import { WatchedBadge } from './WatchedBadge'
import { LoadingState } from './LoadingState'
import { RatingBadge } from './RatingBadge'
import { ScoreList } from './ScoreList'
import { ScrollRail } from './ScrollRail'
import { SeasonRatingChart } from './SeasonRatingChart'
import { Toast } from './Toast'

const CAST_PAGE_SIZE = 6

export function WatchedButton({
  watched,
  busy = false,
  onToggle,
}: {
  watched: boolean
  busy?: boolean
  onToggle?: () => void
}) {
  return (
    <button
      className="load-more-button watched-button"
      type="button"
      disabled={busy}
      onClick={() => onToggle?.()}
    >
      {busy ? 'Saving…' : watched ? 'Mark unwatched' : 'Mark watched'}
    </button>
  )
}

export function FollowButton({
  following,
  busy = false,
  onToggle,
}: {
  following: boolean
  busy?: boolean
  onToggle?: () => void
}) {
  return (
    <button
      className="load-more-button follow-button"
      type="button"
      disabled={busy}
      onClick={() => onToggle?.()}
    >
      {busy ? 'Saving…' : following ? 'Unfollow' : 'Follow'}
    </button>
  )
}

export function EpisodeRow({
  episode,
  onToggleWatched,
  watchedBusy = false,
}: {  episode: ItemResponse['episodes'][number]
  onToggleWatched?: (episode: ItemResponse['episodes'][number]) => void
  watchedBusy?: boolean
}) {
  const percent = episode.progress !== undefined
    ? Math.round(episode.progress * 100)
    : progressPercent(episode.positionMs, episode.durationMs)
  const episodeName = episode.title ?? `Episode ${episode.episode ?? ''}`
  return (
    <article className="episode-row">
      <div className="episode-still">
        {episode.stillUrl
          ? <img
              src={episode.stillUrl}
              alt={`${episodeName} episode still`}
              loading="lazy"
              onError={(event) => { event.currentTarget.hidden = true }}
            />
          : <span aria-hidden="true">S{episode.season ?? '–'} E{episode.episode ?? '–'}</span>}
        {episode.state === 'watched' && <WatchedBadge />}
      </div>
      <div className="episode-copy">
        <small className="episode-number">
          S{episode.season ?? '–'} · E{episode.episode ?? '–'}
          {formatAirDate(episode.airDate) ? ` · ${formatAirDate(episode.airDate)}` : ''}
        </small>
        <div className="episode-title-line">
          <strong>{episodeName}</strong>
          <RatingBadge rating={episode.rating} description="Average episode rating" />
        </div>
        {episode.overview && <p className="episode-overview">{episode.overview}</p>}
        <ProgressBar value={percent} label={`Progress for ${episode.title ?? episode.videoId}`} />
        <div className="episode-status-line">
          <small>{episode.state === 'watched' ? 'Watched' : `${percent}% complete`}</small>
          {onToggleWatched && (
            <button
              className="episode-watched-button"
              type="button"
              disabled={watchedBusy}
              onClick={() => onToggleWatched(episode)}
            >
              {watchedBusy ? 'Saving…' : episode.state === 'watched' ? 'Mark unwatched' : 'Mark watched'}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export function SeasonEpisodesPanel({
  seasonLabel,
  labelledBy,
  episodes,
  panelId = 'season-episodes',
  onToggleWatched,
  watchedBusyVideoId = null,
}: {
  seasonLabel: string
  labelledBy: string
  episodes: ItemResponse['episodes'][number][]
  panelId?: string
  onToggleWatched?: (episode: ItemResponse['episodes'][number]) => void
  watchedBusyVideoId?: string | null
}) {
  return (
    <div
      className="season-panel"
      id={panelId}
      role="tabpanel"
      aria-labelledby={labelledBy}
    >
      <SeasonRatingChart seasonLabel={seasonLabel} episodes={episodes} />
      <div className="episode-list">
        {episodes.map((episode) => (
          <EpisodeRow
            episode={episode}
            key={episode.videoId}
            onToggleWatched={onToggleWatched}
            watchedBusy={watchedBusyVideoId === episode.videoId}
          />
        ))}
      </div>
    </div>
  )
}

export function CastMemberCard({ member, onSelect }: {
  member: ItemCastMember
  onSelect?: (tmdbId: number, name: string) => void
}) {
  const content = (
    <>
      <div className="detail-cast-photo">
        <span aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</span>
        {member.profileUrl && (
          <img
            src={member.profileUrl}
            alt=""
            loading="lazy"
            onError={(event) => { event.currentTarget.hidden = true }}
          />
        )}
      </div>
      <strong>{member.name}</strong>
      {member.character && <small>{member.character}</small>}
    </>
  )

  const tmdbId = member.tmdbId
  if (typeof tmdbId === 'number' && Number.isSafeInteger(tmdbId) && tmdbId > 0) {
    return (
      <button
        className="detail-cast-member is-clickable"
        type="button"
        aria-label={`View cast detail for ${member.name}`}
        onClick={() => onSelect?.(tmdbId, member.name)}
      >
        {content}
      </button>
    )
  }

  return <article className="detail-cast-member">{content}</article>
}

export function DirectorList({
  directors,
  onSelect,
}: {
  directors: Array<ItemPerson | string>
  onSelect?: (tmdbId: number, name: string) => void
}) {
  return (
    <div className="detail-directors">
      {directors.map((director, index) => {
        const person: ItemPerson = typeof director === 'string'
          ? { tmdbId: null, name: director, profileUrl: null }
          : director
        const tmdbId = person.tmdbId
        const content = (
          <>
            <span className="detail-director-photo" aria-hidden="true">
              <span>{person.name.slice(0, 1).toUpperCase()}</span>
              {person.profileUrl && (
                <img
                  src={person.profileUrl}
                  alt=""
                  loading="lazy"
                  onError={(event) => { event.currentTarget.hidden = true }}
                />
              )}
            </span>
            <span className="detail-director-name">{person.name}</span>
          </>
        )
        const key = `${person.name}-${index}`
        if (typeof tmdbId === 'number' && Number.isSafeInteger(tmdbId) && tmdbId > 0) {
          return (
            <button
              className="detail-director is-clickable"
              type="button"
              key={key}
              aria-label={`View cast detail for ${person.name}`}
              onClick={() => onSelect?.(tmdbId, person.name)}
            >
              {content}
            </button>
          )
        }
        return <span className="detail-director" key={key}>{content}</span>
      })}
    </div>
  )
}

export function ProductionCompanyCard({
  company,
  onSelect,
}: {
  company: ItemProductionCompany
  onSelect?: (tmdbId: number, name: string) => void
}) {
  const tmdbId = company.tmdbId
  const content = company.logoUrl
    ? <img src={company.logoUrl} alt={company.name} loading="lazy" />
    : <span className="detail-company-name">{company.name}</span>

  if (typeof tmdbId === 'number' && Number.isSafeInteger(tmdbId) && tmdbId > 0) {
    return (
      <button
        className="detail-company is-clickable"
        type="button"
        title={company.name}
        aria-label={`View studio details for ${company.name}`}
        onClick={() => onSelect?.(tmdbId, company.name)}
      >
        {content}
      </button>
    )
  }

  return (
    <span className="detail-company" title={company.name} aria-label={company.name}>
      {content}
    </span>
  )
}

export function DetailArtwork({ url }: { url: string }) {
  return (
    <div className="title-detail-art" aria-hidden="true">
      <img src={url} alt="" loading="lazy" />
    </div>
  )
}

interface WatchlistButtonProps {
  watchlisted: boolean
  watched: boolean
  busy?: boolean
  disabled?: boolean
  onToggle?: () => void
}

export function WatchlistButton({
  watchlisted,
  watched,
  busy = false,
  disabled = false,
  onToggle,
}: WatchlistButtonProps) {
  const label = watched ? 'In watchlist' : watchlisted ? 'In watchlist' : 'Add to watchlist'
  const title = watched
    ? 'This title is already watched'
    : watchlisted ? 'Remove from watchlist' : 'Add to watchlist'
  return (
    <button
      className={`watchlist-button${watchlisted ? ' is-added' : ''}${watched ? ' is-watched' : ''}`}
      type="button"
      title={title}
      aria-pressed={watchlisted}
      aria-busy={busy ? true : undefined}
      disabled={watched || busy}
      onClick={() => onToggle?.()}
    >
      {label}
    </button>
  )
}

const SIMILAR_PAGE_SIZE = 6

export function SimilarTitles({
  titles,
  onSelect,
  resolvingKey = null,
  error = '',
  onDismissError,
}: {
  titles: SimilarTitle[]
  onSelect?: (title: SimilarTitle) => void
  resolvingKey?: string | null
  error?: string
  onDismissError?: () => void
}) {
  const [visibleCount, setVisibleCount] = useState(SIMILAR_PAGE_SIZE)
  useEffect(() => {
    setVisibleCount(SIMILAR_PAGE_SIZE)
  }, [titles])

  if (titles.length === 0 && !error) return null
  const visible = titles.slice(0, visibleCount)
  const hasMore = titles.length > visibleCount
  return (
    <section className="detail-section similar-section">
      <h3>More like this</h3>
      {titles.length > 0 && (
        <div className="cast-credit-grid similar-grid">
          {visible.map((title) => {
            const key = `${title.mediaType}:${title.tmdbId}`
            return (
              <CreditCard
                credit={title}
                key={key}
                onSelect={onSelect ? () => onSelect(title) : undefined}
                disabled={resolvingKey === key}
              />
            )
          })}
          {hasMore && (
            <button
              className="load-more-button load-more-credit"
              type="button"
              onClick={() => setVisibleCount((count) => count + SIMILAR_PAGE_SIZE)}
            >
              Load more
            </button>
          )}
        </div>
      )}
      <Toast message={error} onClose={onDismissError} />
    </section>
  )
}

export function TrailerThumbnails({ trailers }: { trailers: TitleTrailer[] }) {
  if (trailers.length === 0) return null
  return (
    <div className="trailer-thumbs" aria-label="Trailers">
      {trailers.map((trailer) => (
        <a
          className="trailer-thumb"
          key={trailer.key}
          href={`https://www.youtube.com/watch?v=${trailer.key}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Watch ${trailer.name} on YouTube`}
          title={trailer.name}
        >
          <img
            src={`https://img.youtube.com/vi/${trailer.key}/mqdefault.jpg`}
            alt=""
            loading="lazy"
            onError={(event) => { event.currentTarget.hidden = true }}
          />
          <span className="trailer-thumb-play" aria-hidden="true">▶</span>
        </a>
      ))}
    </div>
  )
}

export function TitleDetail({
  type,
  id,
  onBack,
  onSelectCast,
  onSelectDirector,
  onSelectCreator,
  onSelectCompany,
  onOpenTitle,
  idPrefix = 'root',
}: {
  type: 'movie' | 'series'
  id: string
  onBack?: () => void
  onSelectCast?: (tmdbId: number, name: string) => void
  onSelectDirector?: (tmdbId: number, name: string) => void
  onSelectCreator?: (tmdbId: number, name: string) => void
  onSelectCompany?: (tmdbId: number, name: string) => void
  onOpenTitle?: (type: 'movie' | 'series', id: string) => void
  idPrefix?: string
}) {
  const [data, setData] = useState<ItemResponse | null>(null)
  const [error, setError] = useState('')
  const [selectedSeason, setSelectedSeason] = useState<string | null>(null)
  const [similar, setSimilar] = useState<SimilarTitle[]>([])
  const [similarError, setSimilarError] = useState('')
  const [resolvingSimilarKey, setResolvingSimilarKey] = useState<string | null>(null)
  const [trailers, setTrailers] = useState<TitleTrailer[]>([])
  const [visibleCastCount, setVisibleCastCount] = useState(CAST_PAGE_SIZE)
  const [watchlistBusy, setWatchlistBusy] = useState(false)
  const [watchlistError, setWatchlistError] = useState('')
  const [markBusy, setMarkBusy] = useState<string | null>(null)
  const [markError, setMarkError] = useState('')
  const [followBusy, setFollowBusy] = useState(false)
  const tabId = (key: string) => `season-tab-${idPrefix}-${key}`
  const panelId = `season-episodes-${idPrefix}`

  useEffect(() => {
    let active = true
    api.getItem(type, id)
      .then((result) => { if (active) setData(result) })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load details.')
      })
    return () => { active = false }
  }, [type, id])

  useEffect(() => {
    setVisibleCastCount(CAST_PAGE_SIZE)
  }, [type, id])

  useEffect(() => {
    let active = true
    setSimilar([])
    setSimilarError('')
    api.getSimilar(type, id)
      .then((result) => { if (active) setSimilar(result.results) })
      .catch(() => { if (active) setSimilar([]) })
    return () => { active = false }
  }, [type, id])

  useEffect(() => {
    let active = true
    setTrailers([])
    api.getTrailers(type, id)
      .then((result) => { if (active) setTrailers(result.trailers) })
      .catch(() => { if (active) setTrailers([]) })
    return () => { active = false }
  }, [type, id])

  async function toggleWatchlist() {
    if (!data || data.item.watched || watchlistBusy) return
    setWatchlistBusy(true)
    setWatchlistError('')
    try {
      if (data.item.watchlisted) {
        await api.removeFromWatchlist(type, id)
        setData((current) => current
          ? { ...current, item: { ...current.item, watchlisted: false } }
          : current)
      } else {
        await api.addToWatchlist(type, id)
        setData((current) => current
          ? { ...current, item: { ...current.item, watchlisted: true } }
          : current)
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setData((current) => current
          ? { ...current, item: { ...current.item, watchlisted: false, watched: true } }
          : current)
      } else {
        setWatchlistError(err instanceof Error ? err.message : 'Unable to update watchlist.')
      }
    } finally {
      setWatchlistBusy(false)
    }
  }

  async function toggleFollow() {
    if (!data || followBusy) return
    setFollowBusy(true)
    setMarkError('')
    try {
      const result = await api.setSeriesFollow(id, !data.item.following)
      setData((current) => current
        ? { ...current, item: { ...current.item, following: result.following } }
        : current)
    } catch (err) {
      setMarkError(err instanceof Error ? err.message : 'Unable to update follow state.')
    } finally {
      setFollowBusy(false)
    }
  }

  async function toggleWatched(watched: boolean, videoIds?: string[]) {
    if (markBusy) return
    const key = videoIds && videoIds.length > 0 ? videoIds.join(',') : 'title'
    setMarkBusy(key)
    setMarkError('')
    try {
      await api.markWatched(type, id, watched, videoIds)
      setData(await api.getItem(type, id))
    } catch (err) {
      setMarkError(err instanceof Error ? err.message : 'Unable to update watched state.')
    } finally {
      setMarkBusy(null)
    }
  }

  async function openSimilar(title: SimilarTitle) {
    if (!onOpenTitle || resolvingSimilarKey) return
    const key = `${title.mediaType}:${title.tmdbId}`
    setResolvingSimilarKey(key)
    setSimilarError('')
    try {
      const resolved = await api.resolveCredit(title.mediaType, title.tmdbId)
      onOpenTitle(resolved.title.type, resolved.title.id)
    } catch (err) {
      setSimilarError(err instanceof Error ? err.message : 'Unable to open title details.')
    } finally {
      setResolvingSimilarKey(null)
    }
  }

  const details = data?.item.details ?? null
  const statusLabel = type === 'series' ? formatSeriesStatus(details?.status) : null
  const visibleCast = details?.cast.slice(0, visibleCastCount) ?? []
  const hasMoreCast = (details?.cast.length ?? 0) > visibleCastCount
  const seasons = groupEpisodesBySeason(data?.episodes ?? [])
  const activeSeason = resolveActiveSeason(seasons, selectedSeason)
  const seasonTabsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = seasonTabsRef.current
    const activeTab = container?.querySelector<HTMLElement>('.season-tab.is-active')
    if (!container || !activeTab) return
    container.scrollLeft = activeTab.offsetLeft - container.clientWidth / 2 + activeTab.offsetWidth / 2
  }, [activeSeason?.key])

  return (
    <div className="title-detail">
      {data?.item.background && <DetailArtwork url={data.item.background} />}
      <div className="title-detail-body">
        {onBack && (
          <button className="detail-back" type="button" onClick={onBack}>
            ← Back
          </button>
        )}
        {data ? (
        <>
          <div className="detail-hero">
            <div className="detail-poster-column">
              <div className="detail-poster">
                <span aria-hidden="true">{data.item.name.slice(0, 1).toUpperCase()}</span>
                {data.item.poster && (
                  <img
                    src={data.item.poster}
                    alt={`${data.item.name} cover`}
                    onError={(event) => { event.currentTarget.hidden = true }}
                  />
                )}
                {data.item.completed && <WatchedBadge />}
              </div>
              {!data.item.watchlisted && !(data.item.completed ?? data.item.watched) && (
                <WatchlistButton
                  watchlisted={false}
                  watched={false}
                  busy={watchlistBusy}
                  onToggle={() => void toggleWatchlist()}
                />
              )}
              <div className="detail-secondary-actions">
                <WatchedButton
                  watched={data.item.completed ?? data.item.watched}
                  busy={markBusy === 'title'}
                  onToggle={() => void toggleWatched(!(data.item.completed ?? data.item.watched))}
                />
                {type === 'series' && (
                  <FollowButton
                    following={data.item.following ?? false}
                    busy={followBusy}
                    onToggle={() => void toggleFollow()}
                  />
                )}
                <AddToCatalog metaId={id} type={type} />
              </div>
              {watchlistError && (
                <p className="watchlist-error" role="alert">{watchlistError}</p>
              )}
            </div>
            <div className="detail-head">
              <span className="card-kicker">{type === 'series' ? 'SERIES DETAILS' : 'MOVIE DETAILS'}</span>
              <div className="dialog-title-line">
                <h2>{data.item.name}</h2>
                {data.item.releaseInfo && <span className="dialog-year">{data.item.releaseInfo}</span>}
              </div>
              {type === 'series' && details?.status && statusLabel && (
                <div className="dialog-status-line">
                  <span className={`series-status-badge is-${details.status}`}>{statusLabel}</span>
                </div>
              )}
              <ScoreList scores={data.item.scores} fallbackRating={data.item.rating} />
              {details?.overview && <p className="detail-overview">{details.overview}</p>}
              <TrailerThumbnails trailers={trailers} />
              {details && (details.genres.length > 0 || details.runtime !== null || details.releaseDate !== null || details.directors.length > 0) && (
                <dl className="detail-facts">
                  {details.genres.length > 0 && (
                    <div>
                      <dt>Genres</dt>
                      <dd>{details.genres.join(', ')}</dd>
                    </div>
                  )}
                  {details.runtime !== null && (
                    <div>
                      <dt>Runtime</dt>
                      <dd>{details.runtime} min</dd>
                    </div>
                  )}
                  {details.releaseDate !== null && (
                    <div>
                      <dt>Released</dt>
                      <dd>{details.releaseDate}</dd>
                    </div>
                  )}
                  {details.directors.length > 0 && (
                    <div>
                      <dt>{type === 'series' ? 'Created by' : 'Directed by'}</dt>
                      <dd>
                        <DirectorList
                          directors={details.directors}
                          onSelect={type === 'series' ? onSelectCreator ?? onSelectCast : onSelectDirector ?? onSelectCast}
                        />
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </div>
          {details && (
            <>
              {details.cast.length > 0 && (
                <section className="detail-section">
                  <h3>Cast</h3>
                  <div className="detail-cast">
                    {visibleCast.map((member, index) => (
                      <CastMemberCard
                        key={`${member.name}-${index}`}
                        member={member}
                        onSelect={(personId, name) => onSelectCast?.(personId, name)}
                      />
                    ))}
                    {hasMoreCast && (
                      <button
                        className="load-more-button load-more-cast"
                        type="button"
                        onClick={() => setVisibleCastCount((count) => count + CAST_PAGE_SIZE)}
                      >
                        Load more
                      </button>
                    )}
                  </div>
                </section>
              )}
              {(details.productionCompanies.length > 0 || details.productionCountries.length > 0) && (
                <section className="detail-section">
                  <h3>Studio &amp; production</h3>
                  {details.productionCompanies.length > 0 && (
                    <div className="detail-production-group">
                      <span className="detail-label">Production companies</span>
                      <ScrollRail className="detail-companies" label="Production companies">
                        {details.productionCompanies.map((company, index) => (
                          <ProductionCompanyCard
                            key={`${company.name}-${index}`}
                            company={company}
                            onSelect={onSelectCompany}
                          />
                        ))}
                      </ScrollRail>
                    </div>
                  )}
                  {details.productionCountries.length > 0 && (
                    <div className="detail-production-group">
                      <span className="detail-label">Production countries</span>
                      <p>{details.productionCountries.join(', ')}</p>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
          <SimilarTitles
            titles={similar}
            onSelect={onOpenTitle ? (title) => void openSimilar(title) : undefined}
            resolvingKey={resolvingSimilarKey}
            error={similarError}
            onDismissError={() => setSimilarError('')}
          />
          <Toast message={markError} onClose={() => setMarkError('')} />
          {type === 'series' && seasons.length > 0 && activeSeason ? (
            <section className="detail-section detail-episodes">
              <h3>Episodes</h3>
              <div className="season-tabs" role="tablist" aria-label="Seasons" ref={seasonTabsRef}>
                {seasons.map((group, index) => {
                  const active = group.key === activeSeason.key
                  return (
                    <button
                      className={`season-tab${active ? ' is-active' : ''}`}
                      id={tabId(group.key)}
                      key={group.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls={panelId}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setSelectedSeason(group.key)}
                      onKeyDown={(event) => {
                        const offset = event.key === 'ArrowRight'
                          ? 1
                          : event.key === 'ArrowLeft' ? -1 : 0
                        if (offset === 0) return
                        event.preventDefault()
                        const next = seasons[(index + offset + seasons.length) % seasons.length]
                        setSelectedSeason(next.key)
                        document.getElementById(tabId(next.key))?.focus()
                      }}
                    >
                      {group.label}
                    </button>
                  )
                })}
              </div>
              <SeasonEpisodesPanel
                seasonLabel={activeSeason.label}
                labelledBy={tabId(activeSeason.key)}
                panelId={panelId}
                episodes={activeSeason.episodes}
                onToggleWatched={(episode) => void toggleWatched(episode.state !== 'watched', [episode.videoId])}
                watchedBusyVideoId={markBusy}
              />
            </section>
          ) : type === 'series' ? (
            <p className="empty-inline">
              {data.item.state
                ? data.item.state === 'watched'
                  ? 'This series is marked as watched. Episode progress will appear when metadata is available.'
                  : 'This series is marked as unwatched.'
                : 'No episode details are available for this title.'}
            </p>
          ) : !details ? (
            <p className="empty-inline">No additional details are available for this title.</p>
          ) : null}
        </>
      ) : error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : (
        <LoadingState label="Loading details…" />
      )}
      </div>
    </div>
  )
}

