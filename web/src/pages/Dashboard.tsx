import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  api,
  PasswordRequiredError,
  type HistoryItem,
  type WatchlistItem,
} from '../api'
import { continueEmptyState, formatAirCountdown, formatDayLabel, groupHistoryByDay, historyArtwork, paginationPages, recentActivityArtwork } from '../dashboard'
import { EpisodeList } from '../components/EpisodeList'
import { MediaCard } from '../components/MediaCard'
import { ProgressBar } from '../components/ProgressBar'
import { WatchlistCard } from '../components/WatchlistCard'

interface DashboardProps {
  navigate: (path: string) => void
}

interface SelectedTitle {
  type: 'movie' | 'series'
  metaId: string
}

const RECENT_PAGE_SIZE = 20

export function Dashboard({ navigate }: DashboardProps) {
  const [continueItems, setContinueItems] = useState<HistoryItem[]>([])
  const [recentItems, setRecentItems] = useState<HistoryItem[]>([])
  const [watchlistItems, setWatchlistItems] = useState<WatchlistItem[]>([])
  const [watchlistRemoving, setWatchlistRemoving] = useState<string | null>(null)
  const [recentPage, setRecentPage] = useState(1)
  const [recentPageInput, setRecentPageInput] = useState('1')
  const [recentTotalPages, setRecentTotalPages] = useState(1)
  const [recentTotal, setRecentTotal] = useState(0)
  const [recentPaging, setRecentPaging] = useState(false)
  const [today, setToday] = useState('')
  const [selected, setSelected] = useState<SelectedTitle | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshRequest, setRefreshRequest] = useState(0)
  const [error, setError] = useState('')
  const recentSectionRef = useRef<HTMLElement>(null)

  // Gate + onboarding state, both resolved against the same dashboard page.
  const [locked, setLocked] = useState(false)
  const [publicDashboard, setPublicDashboard] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const load = async (initial = false) => {
      if (initial) setLoading(true)
      else setRefreshing(true)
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
        const [continuing, recent, watchlist] = await Promise.all([
          api.getHistory('continue'),
          api.getHistory('recent', 1, RECENT_PAGE_SIZE),
          api.getWatchlist(),
        ])
        if (!active) return
        setContinueItems(continuing.items)
        setRecentItems(recent.items)
        setWatchlistItems(watchlist.items)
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
          setRefreshing(false)
        }
      }
    }
    void load(refreshRequest === 0)
    return () => {
      active = false
    }
  }, [navigate, refreshRequest])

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

  async function refreshWatchlist() {
    try {
      const watchlist = await api.getWatchlist()
      setWatchlistItems(watchlist.items)
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load watchlist.')
      }
    }
  }

  function closeDetail() {
    setSelected(null)
    void refreshWatchlist()
  }

  async function removeWatchlistItem(item: WatchlistItem) {
    const key = `${item.type}:${item.metaId}`
    if (watchlistRemoving) return
    setWatchlistRemoving(key)
    setError('')
    try {
      await api.removeFromWatchlist(item.type, item.metaId)
      setWatchlistItems((current) => current.filter((entry) =>
        !(entry.type === item.type && entry.metaId === item.metaId)))
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setError(err instanceof Error ? err.message : 'Unable to update watchlist.')
      }
    } finally {
      setWatchlistRemoving(null)
    }
  }

  const recentGroups = groupHistoryByDay(recentItems)
  const continueState = continueEmptyState(loading, continueItems.length, recentItems.length)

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
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate('/') }}>
          <span className="brand-mark">t</span><span>traktio</span>
        </a>
        <div className="dashboard-actions">
          {publicDashboard && <span className="profile-chip">Public dashboard</span>}
          <a className="dashboard-settings-link" href="/calendar" onClick={(event) => { event.preventDefault(); navigate('/calendar') }}>
            Calendar
          </a>
          <a className="dashboard-settings-link" href="/configure" onClick={(event) => { event.preventDefault(); navigate('/configure') }}>
            Settings
          </a>
          <button
            className="text-button refresh-button"
            type="button"
            aria-label="Refresh all watch history"
            onClick={() => setRefreshRequest((request) => request + 1)}
            disabled={refreshing}
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <section className="dashboard-section watchlist-section">
        <div className="section-heading">
          <div>
            <span className="card-kicker">SAVED FOR LATER</span>
            <h2>Watchlist</h2>
          </div>
          <span className="section-count">{watchlistItems.length} {watchlistItems.length === 1 ? 'title' : 'titles'}</span>
        </div>

        {loading ? (
          <div className="dashboard-loading"><div className="spinner" /><span>Loading watchlist.</span></div>
        ) : watchlistItems.length === 0 ? (
          <div className="recent-empty">
            Your watchlist is empty. Add titles from a movie or series detail page.
          </div>
        ) : (
          <div className="watchlist-grid">
            {watchlistItems.map((item) => {
              const key = `${item.type}:${item.metaId}`
              return (
                <WatchlistCard
                  key={key}
                  item={item}
                  removing={watchlistRemoving === key}
                  onOpen={() => setSelected({ type: item.type, metaId: item.metaId })}
                  onRemove={() => void removeWatchlistItem(item)}
                />
              )
            })}
          </div>
        )}
      </section>

      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <span className="card-kicker">RECORDED PROGRESS</span>
            <h2>In progress</h2>
          </div>
          <span className="section-count">{continueItems.length} {continueItems.length === 1 ? 'title' : 'titles'}</span>
        </div>

        {continueState === 'loading' ? (
          <div className="dashboard-loading"><div className="spinner" /><span>Loading history…</span></div>
        ) : continueState === 'no-history' ? (
          <div className="empty-state">
            <span className="empty-icon">▷</span>
            <h3>No watch history yet</h3>
            <p>Install the Traktio add-on in Stremio and play a title there. Your progress will be tracked here.</p>
            <button className="button button-primary" onClick={() => navigate('/configure')}>How to install the add-on</button>
          </div>
        ) : continueState === 'nothing-to-continue' ? (
          <div className="empty-state">
            <span className="empty-icon">✓</span>
            <h3>No titles in progress</h3>
            <p>Playback progress appears here when Stremio reports activity. Completed titles remain in Watch history.</p>
            <button className="button button-secondary" onClick={() => navigate('/configure')}>Settings</button>
          </div>
        ) : (
          <div className="media-grid">
            {continueItems.map((item) => (
              <MediaCard
                key={`${item.type}-${item.metaId}`}
                item={item}
                today={today}
                onClick={() => setSelected({ type: item.type, metaId: item.metaId })}
              />
            ))}
          </div>
        )}
      </section>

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
                        onClick={() => setSelected({ type: item.type, metaId: item.metaId })}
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

      {selected && (
        <EpisodeList
          type={selected.type}
          id={selected.metaId}
          onClose={closeDetail}
        />
      )}
    </main>
  )
}
