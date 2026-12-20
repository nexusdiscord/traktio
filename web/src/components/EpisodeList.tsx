import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type ItemCastMember, type ItemPerson, type ItemProductionCompany, type ItemResponse } from '../api'
import { defaultSeasonKey, formatSeriesStatus, groupEpisodesBySeason, progressPercent } from '../dashboard'
import { CastDetail } from './CastDetail'
import { CompanyDetail } from './CompanyDetail'
import { ProgressBar } from './ProgressBar'
import { RatingBadge } from './RatingBadge'
import { ScoreList } from './ScoreList'
import { ScrollRail } from './ScrollRail'
import { SeasonRatingChart } from './SeasonRatingChart'

const CAST_PAGE_SIZE = 6

interface EpisodeListProps {
  type: 'movie' | 'series'
  id: string
  onClose: () => void
}

export type DialogView =
  | { kind: 'title'; type: 'movie' | 'series'; id: string }
  | { kind: 'person'; id: number; name: string }
  | { kind: 'company'; id: number; name: string }

export function pushView(views: DialogView[], view: DialogView): DialogView[] {
  return [...views, view]
}

export function popView(views: DialogView[]): DialogView[] {
  return views.slice(0, -1)
}

export function EpisodeRow({ episode }: { episode: ItemResponse['episodes'][number] }) {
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
      </div>
      <div className="episode-copy">
        <small className="episode-number">S{episode.season ?? '–'} · E{episode.episode ?? '–'}</small>
        <div className="episode-title-line">
          <strong>{episodeName}</strong>
          <RatingBadge rating={episode.rating} description="Average episode rating" />
        </div>
        {episode.overview && <p className="episode-overview">{episode.overview}</p>}
        <ProgressBar value={percent} label={`Progress for ${episode.title ?? episode.videoId}`} />
        <small>{episode.state === 'watched' ? 'Watched' : `${percent}% complete`}</small>
      </div>
    </article>
  )
}

export function SeasonEpisodesPanel({
  seasonLabel,
  labelledBy,
  episodes,
  panelId = 'season-episodes',
}: {
  seasonLabel: string
  labelledBy: string
  episodes: ItemResponse['episodes'][number][]
  panelId?: string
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
          <EpisodeRow episode={episode} key={episode.videoId} />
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

export function WatchlistButton({
  watchlisted,
  watched,
  busy = false,
  onToggle,
}: {
  watchlisted: boolean
  watched: boolean
  busy?: boolean
  onToggle?: () => void
}) {
  const label = watched ? 'Watched' : watchlisted ? 'In watchlist' : 'Add to watchlist'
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

export function TitleDetail({
  type,
  id,
  onBack,
  onSelectCast,
  onSelectCompany,
  idPrefix = 'root',
}: {
  type: 'movie' | 'series'
  id: string
  onBack?: () => void
  onSelectCast?: (tmdbId: number, name: string) => void
  onSelectCompany?: (tmdbId: number, name: string) => void
  idPrefix?: string
}) {
  const [data, setData] = useState<ItemResponse | null>(null)
  const [error, setError] = useState('')
  const [selectedSeason, setSelectedSeason] = useState<string | null>(null)
  const [visibleCastCount, setVisibleCastCount] = useState(CAST_PAGE_SIZE)
  const [watchlistBusy, setWatchlistBusy] = useState(false)
  const [watchlistError, setWatchlistError] = useState('')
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

  const details = data?.item.details ?? null
  const statusLabel = type === 'series' ? formatSeriesStatus(details?.status) : null
  const visibleCast = details?.cast.slice(0, visibleCastCount) ?? []
  const hasMoreCast = (details?.cast.length ?? 0) > visibleCastCount
  const seasons = groupEpisodesBySeason(data?.episodes ?? [])
  const activeSeason = seasons.find((group) => group.key === selectedSeason)
  const seasonTabsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = seasonTabsRef.current
    const activeTab = container?.querySelector<HTMLElement>('.season-tab.is-active')
    if (!container || !activeTab) return
    container.scrollLeft = activeTab.offsetLeft - container.clientWidth / 2 + activeTab.offsetWidth / 2
  }, [activeSeason?.key])
    ?? seasons.find((group) => group.key === defaultSeasonKey(seasons))
    ?? seasons[0]
    ?? null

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
              </div>
              <WatchlistButton
                watchlisted={data.item.watchlisted}
                watched={data.item.watched}
                busy={watchlistBusy}
                onToggle={() => void toggleWatchlist()}
              />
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
                      <dd><DirectorList directors={details.directors} onSelect={onSelectCast} /></dd>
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
                  </div>
                  {hasMoreCast && (
                    <button
                      className="load-more-button"
                      type="button"
                      onClick={() => setVisibleCastCount((count) => count + CAST_PAGE_SIZE)}
                    >
                      Load more
                    </button>
                  )}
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
        <div className="centered-state dialog-loading"><div className="spinner" /><p>Loading details…</p></div>
      )}
      </div>
    </div>
  )
}

export function DetailDialog({
  initialView,
  onClose,
}: {
  initialView: DialogView
  onClose: () => void
}) {
  const sourceKey = initialView.kind === 'title'
    ? `title:${initialView.type}:${initialView.id}`
    : `${initialView.kind}:${initialView.id}`
  const [stackState, setStackState] = useState<{ sourceKey: string; views: DialogView[] }>({
    sourceKey,
    views: [],
  })
  const views = stackState.sourceKey === sourceKey ? stackState.views : []

  const updateViews = (update: (current: DialogView[]) => DialogView[]) => {
    setStackState((state) => {
      const current = state.sourceKey === sourceKey ? state.views : []
      return { sourceKey, views: update(current) }
    })
  }

  useEffect(() => {
    setStackState({ sourceKey, views: [] })
  }, [sourceKey])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (views.length > 0) updateViews(popView)
      else onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, views.length])

  const stack: DialogView[] = [initialView, ...views]
  const currentIndex = stack.length - 1

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="episode-dialog" role="dialog" aria-modal="true" aria-label="Title details">
        <button className="dialog-close" aria-label="Close" onClick={onClose}>×</button>
        {stack.map((view, index) => {
          const key = view.kind === 'title'
            ? `title:${view.type}:${view.id}:${index}`
            : `${view.kind}:${view.id}:${index}`
          return (
            <div className="dialog-view" hidden={index !== currentIndex} key={key}>
              {view.kind === 'company' ? (
                <CompanyDetail
                  companyId={view.id}
                  fallbackName={view.name}
                  onBack={() => updateViews(popView)}
                  onOpenTitle={(nextType, nextId) =>
                    updateViews((current) => pushView(current, { kind: 'title', type: nextType, id: nextId }))}
                />
              ) : view.kind === 'person' ? (
                <CastDetail
                  personId={view.id}
                  fallbackName={view.name}
                  onBack={index > 0 ? () => updateViews(popView) : onClose}
                  onOpenTitle={(nextType, nextId) =>
                    updateViews((current) => pushView(current, { kind: 'title', type: nextType, id: nextId }))}
                />
              ) : (
                <TitleDetail
                  type={view.type}
                  id={view.id}
                  idPrefix={`view-${index}`}
                  onBack={index > 0 ? () => updateViews(popView) : undefined}
                  onSelectCast={(tmdbId, name) =>
                    updateViews((current) => pushView(current, { kind: 'person', id: tmdbId, name }))}
                  onSelectCompany={(tmdbId, name) =>
                    updateViews((current) => pushView(current, { kind: 'company', id: tmdbId, name }))}
                />
              )}
            </div>
          )
        })}
      </section>
    </div>
  )
}

export function EpisodeList({ type, id, onClose }: EpisodeListProps) {
  return (
    <DetailDialog
      initialView={{ kind: 'title', type, id }}
      onClose={onClose}
    />
  )
}
