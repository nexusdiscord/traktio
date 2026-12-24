import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  api,
  PasswordRequiredError,
  type CalendarSeries,
  type HistoryItem,
} from '../api'
import { formatReleasedDate, upNextNewEpisodes } from '../calendar'
import { continueEmptyState, formatAirCountdown, formatDayLabel, groupHistoryByDay, historyArtwork, paginationPages, recentActivityArtwork } from '../dashboard'
import { MainNav } from '../components/MainNav'
import { MediaCard } from '../components/MediaCard'
import { WatchedBadge } from '../components/WatchedBadge'
import { ProgressBar } from '../components/ProgressBar'

interface DashboardProps {
  navigate: (path: string) => void
}

interface UpNextSectionProps {
  continueItems: HistoryItem[]
  followedSeries: CalendarSeries[]
  today: string
  loading: boolean
  recentCount: number
  onNavigate?: (path: string) => void
  onSelectTitle?: (item: HistoryItem) => void
  onSelectSeries?: (metaId: string) => void
  onDismissContinue?: (metaId: string) => void
}

function nextEpisodeArtwork(series: CalendarSeries): string | null {
  return series.nextEpisode?.stillUrl || series.background || series.poster
}

function nextEpisodePoster(series: CalendarSeries): string | null {
  return series.poster && series.poster !== nextEpisodeArtwork(series) ? series.poster : null
}

function NewEpisodeCard({
  series,
  today,
  onSelect,
}: {
  series: CalendarSeries
  today: string
  onSelect?: (metaId: string) => void
}) {
  const next = series.nextEpisode
  if (!next) return null
  const artwork = nextEpisodeArtwork(series)
  const poster = nextEpisodePoster(series)
  const releasedDate = formatReleasedDate(next.airDate, today)
  return (
    <div className="media-card-shell">
      <button
        className="media-card up-next-episode"
        type="button"
        onClick={() => onSelect?.(series.metaId)}
        aria-label={`Show details for ${series.name}`}
      >
        <div className="media-art">
          {artwork
            ? <img className="media-art-image" src={artwork} alt="" loading="lazy" />
            : <span className="media-art-fallback">{series.name.slice(0, 1).toUpperCase()}</span>}
          <span className="media-art-shade" aria-hidden="true" />
          <div className="media-art-overlay">
            {poster && <img className="media-art-poster" src={poster} alt="" loading="lazy" />}
            <div className="media-art-info">
              <div className="media-art-labels">
                <span className="media-card-type">SERIES</span>
                <span className="media-card-new">NEW</span>
              </div>
              <div className="media-title-line">
                <h3>{series.name}</h3>
              </div>
              <div className="media-episode-line">
                <p className="media-episode">
                  {`S${next.season} E${next.episode}${next.title ? ` · ${next.title}` : ''}`}
                </p>
              </div>
              {releasedDate && (
                <span className="media-card-meta up-next-released">{releasedDate}</span>
              )}
            </div>
          </div>
        </div>
      </button>
    </div>
  )
}

export function UpNextSection({
  continueItems,
  followedSeries,
  today,
  loading,
  recentCount,
  onNavigate,
  onSelectTitle,
  onSelectSeries,
  onDismissContinue,
}: UpNextSectionProps) {
  const newEpisodes = upNextNewEpisodes(followedSeries, continueItems, today)
  const total = newEpisodes.length + continueItems.length
  const state = continueEmptyState(loading, total, recentCount)

  return (
    <section className="dashboard-section">
      <div className="section-heading">
        <div>
          <span className="card-kicker">READY TO WATCH</span>
          <h2>Up next</h2>
        </div>
        <span className="section-count">{total} {total === 1 ? 'title' : 'titles'}</span>
      </div>

      {state === 'loading' ? (
        <div className="dashboard-loading"><div className="spinner" /><span>Loading history…</span></div>
      ) : state === 'no-history' ? (
        <div className="empty-state">
          <span className="empty-icon">▷</span>
          <h3>No watch history yet</h3>
          <p>Install the Traktio add-on in Stremio and play a title there. Your progress will be tracked here.</p>
          <button className="button button-primary" onClick={() => onNavigate?.('/configure')}>How to install the add-on</button>
        </div>
      ) : state === 'nothing-to-continue' ? (
        <div className="empty-state">
          <span className="empty-icon">✓</span>
          <h3>Nothing up next</h3>
          <p>Partially watched titles and newly aired episodes from followed series will appear here.</p>
          <button className="button button-secondary" onClick={() => onNavigate?.('/configure')}>Settings</button>
        </div>
      ) : (
        <div className="media-grid">
          {newEpisodes.map((series) => (
            <NewEpisodeCard
              key={series.metaId}
              series={series}
              today={today}
              onSelect={onSelectSeries}
            />
          ))}
          {continueItems.map((item) => (
            <MediaCard
              key={`${item.type}-${item.metaId}`}
              item={item}
              today={today}
              onClick={onSelectTitle ? () => onSelectTitle(item) : undefined}
              onDismiss={onDismissContinue ? () => onDismissContinue(item.metaId) : undefined}
            />
          ))}
        </div>
      )}
    </section>
  )
}

const RECENT_PAGE_SIZE = 20

export function Dashboard({ navigate }: DashboardProps) {
  const [continueItems, setContinueItems] = useState<HistoryItem[]>([])
  const [followedSeries, setFollowedSeries] = useState<CalendarSeries[]>([])
  const [recentItems, setRecentItems] = useState<HistoryItem[]>([])
  const [recentPage, setRecentPage] = useState(1)
  const [recentPageInput, setRecentPageInput] = useState('1')
  const [recentTotalPages, setRecentTotalPages] = useState(1)
  const [recentTotal, setRecentTotal] = useState(0)
  const [recentPaging, setRecentPaging] = useState(false)
  const [today, setToday] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const recentSectionRef = useRef<HTMLElement>(null)

  // Gate + onboarding state, both resolved against the same dashboard page.
  const [locked, setLocked] = useState(false)
  const [publicDashboard, setPublicDashboard] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        const session = await api.getSession()
        if (session.passwordRequired && !session.unlocked) {
          if (!active) return
          setPublicDashboard(session.public)
          setLocked(true)
          setError('')
          return
        }
        if (active) setPublicDashboard(session.public)
        const calendarPromise = api.getCalendar().catch((err) => {
          if (err instanceof PasswordRequiredError) throw err
          return null
        })
        const [continuing, recent, calendar] = await Promise.all([
          api.getHistory('continue'),
          api.getHistory('recent', 1, RECENT_PAGE_SIZE),
          calendarPromise,
        ])
        if (!active) return
        setContinueItems(continuing.items)
        setFollowedSeries(calendar?.series ?? [])
        setRecentItems(recent.items)
        setRecentPage(recent.page)
        setRecentPageInput(String(recent.page))
        setRecentTotalPages(recent.totalPages)
        setRecentTotal(recent.total)
        setToday(continuing.today)
        setLocked(false)
        setError('')
      } catch (err) {
        if (!active) return
        if (err instanceof PasswordRequiredError) {
          setLocked(true)
          setError('')
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load watch history.')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [navigate])

  async function dismissContinue(metaId: string) {
    try {
      await api.dismissContinue(metaId)
      setContinueItems((items) => items.filter((entry) => entry.metaId !== metaId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update continue watching.')
    }
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.unlock(password)
      setPassword('')
      setLocked(false)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error && err.message.includes('invalid')
        ? 'Incorrect password.'
        : err instanceof Error ? err.message : 'Unable to verify your password.')
    } finally {
      setBusy(false)
    }
  }

  async function goToRecentPage(page: number) {
    if (recentPaging || page < 1 || page > recentTotalPages) return
    setRecentPaging(true)
    setError('')
    try {
      const recent = await api.getHistory('recent', page, RECENT_PAGE_SIZE)
      setRecentItems(recent.items)
      setRecentPage(recent.page)
      setRecentPageInput(String(recent.page))
      setRecentTotalPages(recent.totalPages)
      setRecentTotal(recent.total)
      recentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (err) {
      setRecentPageInput(String(recentPage))
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load watch history.')
      }
    } finally {
      setRecentPaging(false)
    }
  }

  function jumpToRecentPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const page = Number(recentPageInput)
    if (!Number.isInteger(page) || page < 1 || page > recentTotalPages) {
      setRecentPageInput(String(recentPage))
      return
    }
    void goToRecentPage(page)
  }

  const recentGroups = groupHistoryByDay(recentItems)

  if (locked) {
    return (
      <main className="page-shell centered-state dashboard-page locked-page">
        <span className="brand"><span className="brand-mark">t</span><span>traktio</span></span>
        <h1>Dashboard locked</h1>
        <p>Enter your dashboard password to view your watch history.</p>
        <form className="stacked-form" onSubmit={unlock}>
          <label htmlFor="dashboard-password">Password</label>
          <input
            id="dashboard-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoFocus
          />
          <button className="button button-primary full-width" disabled={busy || !password}>
            {busy ? 'Checking…' : 'Unlock dashboard'}
          </button>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
      </main>
    )
  }

  return (
    <main className="page-shell dashboard-page">
      <header className="topbar dashboard-topbar">
        <MainNav navigate={navigate} active="dashboard" />
      </header>

      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <UpNextSection
        continueItems={continueItems}
        followedSeries={followedSeries}
        today={today}
        loading={loading}
        recentCount={recentItems.length}
        onNavigate={navigate}
        onSelectTitle={(item) => navigate(`/title/${item.type}/${encodeURIComponent(item.metaId)}`)}
        onSelectSeries={(metaId) => navigate(`/title/series/${encodeURIComponent(metaId)}`)}
        onDismissContinue={(metaId) => void dismissContinue(metaId)}
      />

      <section className="dashboard-section recent-section" ref={recentSectionRef}>
        <div className="section-heading">
          <div>
            <span className="card-kicker">WATCH HISTORY</span>
            <h2>Watch history</h2>
          </div>
          <span className="section-count">{recentTotal} {recentTotal === 1 ? 'title' : 'titles'}</span>
        </div>

        {!loading && recentGroups.length === 0 ? (
          <div className="recent-empty">No watch activity yet.</div>
        ) : (
          <div className="recent-groups">
            {recentGroups.map((group) => (
              <section className="recent-group" key={group.day}>
                <h3>{formatDayLabel(group.day, today)}</h3>
                <div className="recent-list">
                  {group.items.map((item) => {
                    const airing = item.nextEpisode
                      ? formatAirCountdown(item.nextEpisode.airDate, today)
                      : null
                    return (
                      <button
                        className="recent-row"
                        key={`${item.type}-${item.metaId}`}
                        onClick={() => navigate(`/title/${item.type}/${encodeURIComponent(item.metaId)}`)}
                      >
                        <span className="recent-poster">
                          <span className="recent-poster-fallback">{item.name.slice(0, 1)}</span>
                          {recentActivityArtwork(item)
                            ? (
                              <img
                                src={recentActivityArtwork(item) || ''}
                                alt=""
                                loading="lazy"
                                onError={(event) => {
                                  const image = event.currentTarget
                                  if (item.poster && item.background && image.src !== item.background) {
                                    image.src = item.background
                                  } else {
                                    image.style.display = 'none'
                                  }
                                }}
                              />
                            )
                            : null}
                          {item.completed && <WatchedBadge />}
                        </span>
                        <span className="recent-copy">
                          <span className="recent-title-line">
                            <strong>{item.name}</strong>
                          </span>
                          <span className="recent-episode-line">
                            <small>
                              {item.type === 'series' && item.season !== null && item.episode !== null
                                ? `S${item.season} E${item.episode}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                                : 'Movie'}
                            </small>
                          </span>
                          {airing && item.nextEpisode && (
                            <small className="recent-airing">
                              {airing} · Next S{item.nextEpisode.season} E{item.nextEpisode.episode}
                              {item.nextEpisode.title ? ` · ${item.nextEpisode.title}` : ''}
                            </small>
                          )}
                          {item.state === 'in_progress' && item.durationMs > 0 && (
                            <ProgressBar
                              value={Math.round(item.progress * 100)}
                              label={`Progress for ${item.name}`}
                            />
                          )}
                        </span>
                        <span className="recent-status">{item.state === 'watched' ? 'Watched' : 'In progress'}</span>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {recentTotalPages > 1 && (
          <nav className="recent-pagination" aria-label="Watch history pages">
            <span className="recent-page-summary">Page {recentPage} of {recentTotalPages}</span>
            <div className="recent-page-actions">
              <button
                className="recent-page-button"
                type="button"
                onClick={() => goToRecentPage(recentPage - 1)}
                disabled={recentPaging || recentPage <= 1}
              >
                Previous
              </button>
              {paginationPages(recentPage, recentTotalPages).map((page, index) => page === null ? (
                <span className="recent-page-ellipsis" key={`ellipsis-${index}`} aria-hidden="true">…</span>
              ) : page === recentPage ? (
                <span className="recent-page-number is-current" key={page} aria-current="page">{page}</span>
              ) : (
                <button
                  className="recent-page-number"
                  type="button"
                  key={page}
                  onClick={() => goToRecentPage(page)}
                  disabled={recentPaging}
                  aria-label={`Go to page ${page}`}
                >
                  {page}
                </button>
              ))}
              <button
                className="recent-page-button"
                type="button"
                onClick={() => goToRecentPage(recentPage + 1)}
                disabled={recentPaging || recentPage >= recentTotalPages}
              >
                Next
              </button>
            </div>
            <form className="recent-page-jump" onSubmit={jumpToRecentPage}>
              <label htmlFor="recent-page-input">Go to page</label>
              <input
                id="recent-page-input"
                type="number"
                min={1}
                max={recentTotalPages}
                value={recentPageInput}
                onChange={(event) => setRecentPageInput(event.target.value)}
                disabled={recentPaging}
              />
              <button className="recent-page-button" type="submit" disabled={recentPaging}>Go</button>
            </form>
          </nav>
        )}
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> {publicDashboard ? 'public watch history' : 'private watch history'}</span>
        <span>Stremio tracking with optional Trakt import</span>
      </footer>
    </main>
  )
}
