import { useEffect, useState, type FormEvent } from 'react'
import {
  api,
  PasswordRequiredError,
  type CalendarEpisode,
  type CalendarResponse,
  type CalendarSeries,
} from '../api'
import {
  calendarCells,
  currentMonth,
  formatMonthLabel,
  formatNextEpisodeLabel,
  groupEpisodesByDate,
  shiftMonth,
} from '../calendar'
import { formatSeriesStatus } from '../dashboard'
import { EpisodeList } from '../components/EpisodeList'
import { HeaderSearch } from '../components/HeaderSearch'

interface CalendarProps {
  navigate: (path: string) => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface CalendarHeaderProps {
  publicDashboard: boolean
  onNavigate?: (path: string) => void
}

function CalendarHeader({ publicDashboard, onNavigate }: CalendarHeaderProps) {
  return (
    <header className="topbar dashboard-topbar">
      <a
        className="brand"
        href="/"
        onClick={(event) => {
          if (!onNavigate) return
          event.preventDefault()
          onNavigate('/')
        }}
      >
        <span className="brand-mark">t</span><span>traktio</span>
      </a>
      <div className="dashboard-actions">
        {publicDashboard && <span className="profile-chip">Public dashboard</span>}
        <HeaderSearch navigate={onNavigate} />
        <a
          className="dashboard-settings-link"
          href="/"
          onClick={(event) => {
            if (!onNavigate) return
            event.preventDefault()
            onNavigate('/')
          }}
        >
          Dashboard
        </a>
        <a
          className="dashboard-settings-link"
          href="/catalog"
          onClick={(event) => {
            if (!onNavigate) return
            event.preventDefault()
            onNavigate('/catalog')
          }}
        >
          Catalog
        </a>
        <a
          className="dashboard-settings-link"
          href="/configure"
          onClick={(event) => {
            if (!onNavigate) return
            event.preventDefault()
            onNavigate('/configure')
          }}
        >
          Settings
        </a>
      </div>
    </header>
  )
}

interface FollowingCardProps {
  series: CalendarSeries
  today: string
  onSelect?: (metaId: string) => void
}

function FollowingCard({ series, today, onSelect }: FollowingCardProps) {
  const status = formatSeriesStatus(series.status)
  const nextLabel = formatNextEpisodeLabel(series.nextEpisode, today)
  return (
    <button
      className="following-card"
      type="button"
      onClick={() => onSelect?.(series.metaId)}
      aria-label={`View details for ${series.name}`}
    >
      <span className="following-poster">
        <span className="following-poster-fallback">{series.name.slice(0, 1).toUpperCase()}</span>
        {series.poster && <img src={series.poster} alt="" loading="lazy" />}
      </span>
      <span className="following-copy">
        <strong>{series.name}</strong>
        <span className="following-meta">
          {status && <small>{status}</small>}
          <small>
            {series.watchedEpisodes} {series.watchedEpisodes === 1 ? 'episode' : 'episodes'} watched
          </small>
        </span>
        {nextLabel && <small className="following-next">{nextLabel}</small>}
      </span>
    </button>
  )
}

interface CalendarEpisodeEntryProps {
  episode: CalendarEpisode
  tooltipAlign?: 'start' | 'center' | 'end'
  onSelect?: (metaId: string) => void
}

function CalendarEpisodeEntry({
  episode,
  tooltipAlign = 'center',
  onSelect,
}: CalendarEpisodeEntryProps) {
  const artwork = episode.poster || episode.stillUrl
  const episodeLabel = `S${episode.season}E${episode.episode}`
  const tooltipLines = [
    `${episodeLabel}${episode.title ? ` · ${episode.title}` : ''}`,
    episode.date,
  ]
  return (
    <button
      className={`calendar-episode is-tooltip-${tooltipAlign}`}
      type="button"
      onClick={() => onSelect?.(episode.metaId)}
      aria-label={`View details for ${episode.seriesName} ${episodeLabel}`}
    >
      <span className="calendar-episode-art">
        {artwork
          ? <img src={artwork} alt="" loading="lazy" />
          : <span>{episode.seriesName.slice(0, 1).toUpperCase()}</span>}
      </span>
      <span className="calendar-episode-tooltip" role="tooltip">
        <strong>{episode.seriesName}</strong>
        {tooltipLines.map((line) => <span key={line}>{line}</span>)}
      </span>
    </button>
  )
}

export interface CalendarViewProps {
  data: CalendarResponse
  loading?: boolean
  refreshing?: boolean
  error?: string
  publicDashboard?: boolean
  onNavigate?: (path: string) => void
  onShiftMonth?: (delta: number) => void
  onToday?: () => void
  onSelectSeries?: (metaId: string) => void
}

export function CalendarView({
  data,
  loading = false,
  refreshing = false,
  error = '',
  publicDashboard = false,
  onNavigate,
  onShiftMonth,
  onToday,
  onSelectSeries,
}: CalendarViewProps) {
  const cells = calendarCells(data.month)
  const episodesByDate = groupEpisodesByDate(data.episodes)
  const viewingCurrentMonth = data.month === currentMonth(data.today)

  return (
    <main className="page-shell dashboard-page calendar-page">
      <CalendarHeader publicDashboard={publicDashboard} onNavigate={onNavigate} />

      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <section className="dashboard-section calendar-section">
        <div className="section-heading calendar-heading">
          <div>
            <span className="card-kicker">AIRING SCHEDULE</span>
            <h1>{formatMonthLabel(data.month)}</h1>
          </div>
          <div className="calendar-nav" aria-label="Calendar month navigation">
            <button
              className="calendar-nav-button"
              type="button"
              aria-label="Previous month"
              onClick={() => onShiftMonth?.(-1)}
              disabled={loading}
            >
              ‹
            </button>
            <button
              className="calendar-nav-button calendar-today"
              type="button"
              onClick={() => onToday?.()}
              disabled={loading || viewingCurrentMonth}
            >
              Today
            </button>
            <button
              className="calendar-nav-button"
              type="button"
              aria-label="Next month"
              onClick={() => onShiftMonth?.(1)}
              disabled={loading}
            >
              ›
            </button>
          </div>
        </div>

        {refreshing && <p className="calendar-updating" role="status">Loading schedule…</p>}

        <div className="calendar-scroll">
          <div className="calendar-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className="calendar-grid">
            {cells.map((date, index) => {
              const episodes = date ? episodesByDate[date] ?? [] : []
              const isToday = date === data.today
              const isPast = date !== null && date < data.today
              const className = [
                'calendar-day',
                date === null ? 'is-empty' : '',
                isToday ? 'is-today' : '',
                isPast ? 'is-past' : '',
              ].filter(Boolean).join(' ')
              return (
                <div
                  className={className}
                  key={date ?? `empty-${index}`}
                  aria-current={isToday ? 'date' : undefined}
                >
                  {date && <span className="calendar-day-number">{Number(date.slice(-2))}</span>}
                  {episodes.length > 0 && (
                    <div className="calendar-day-episodes">
                      {episodes.map((episode) => (
                        <CalendarEpisodeEntry
                          key={`${episode.metaId}:${episode.season}:${episode.episode}`}
                          episode={episode}
                          tooltipAlign={index % 7 <= 1 ? 'start' : index % 7 >= 5 ? 'end' : 'center'}
                          onSelect={onSelectSeries}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        {data.episodes.length === 0 && (
          <p className="calendar-empty-month">No episodes air in {formatMonthLabel(data.month)}.</p>
        )}
      </section>

      <section className="dashboard-section calendar-following">
        <div className="section-heading">
          <div>
            <span className="card-kicker">FOLLOWED SERIES</span>
            <h2>Following</h2>
          </div>
          <span className="section-count">{data.series.length} series</span>
        </div>

        {data.series.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">▷</span>
            <h3>No followed series yet</h3>
            <p>Watch a full episode of a series and it will appear here.</p>
          </div>
        ) : (
          <div className="following-grid">
            {data.series.map((series) => (
              <FollowingCard
                key={series.metaId}
                series={series}
                today={data.today}
                onSelect={onSelectSeries}
              />
            ))}
          </div>
        )}
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> airing calendar</span>
        <span>Followed series with at least one fully watched episode</span>
      </footer>
    </main>
  )
}

export function Calendar({ navigate }: CalendarProps) {
  const [data, setData] = useState<CalendarResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState('')
  const [selectedSeries, setSelectedSeries] = useState<string | null>(null)

  const [locked, setLocked] = useState(false)
  const [publicDashboard, setPublicDashboard] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const session = await api.getSession()
        if (!active) return
        if (session.passwordRequired && !session.unlocked) {
          setPublicDashboard(session.public)
          setLocked(true)
          setError('')
          return
        }
        setPublicDashboard(session.public)
        const calendar = await api.getCalendar()
        if (!active) return
        setData(calendar)
        setLocked(false)
        setError('')
      } catch (err) {
        if (!active) return
        if (err instanceof PasswordRequiredError) {
          setLocked(true)
          setError('')
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load calendar.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [])

  async function loadMonth(month: string) {
    if (switching) return
    setSwitching(true)
    setError('')
    try {
      const calendar = await api.getCalendar(month)
      setData(calendar)
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load calendar.')
      }
    } finally {
      setSwitching(false)
    }
  }

  function shift(delta: number) {
    if (!data) return
    void loadMonth(shiftMonth(data.month, delta))
  }

  function goToToday() {
    if (!data) return
    void loadMonth(currentMonth(data.today))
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

  if (locked) {
    return (
      <main className="page-shell centered-state dashboard-page locked-page">
        <span className="brand"><span className="brand-mark">t</span><span>traktio</span></span>
        <h1>Calendar locked</h1>
        <p>Enter your dashboard password to view your calendar.</p>
        <form className="stacked-form" onSubmit={unlock}>
          <label htmlFor="calendar-password">Password</label>
          <input
            id="calendar-password"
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

  if (loading || !data) {
    return (
      <main className="page-shell dashboard-page calendar-page">
        <CalendarHeader publicDashboard={publicDashboard} onNavigate={navigate} />
        {error
          ? <div className="dashboard-error" role="alert">{error}</div>
          : <div className="dashboard-loading"><div className="spinner" /><span>Loading calendar…</span></div>}
      </main>
    )
  }

  return (
    <>
      <CalendarView
        data={data}
        loading={switching}
        refreshing={switching}
        error={error}
        publicDashboard={publicDashboard}
        onNavigate={navigate}
        onShiftMonth={shift}
        onToday={goToToday}
        onSelectSeries={setSelectedSeries}
      />
      {selectedSeries && (
        <EpisodeList
          type="series"
          id={selectedSeries}
          onClose={() => setSelectedSeries(null)}
        />
      )}
    </>
  )
}
