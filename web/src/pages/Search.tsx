import { useEffect, useState, type FormEvent } from 'react'
import {
  api,
  PasswordRequiredError,
  type SearchPersonResult,
  type SearchResult,
} from '../api'
import { CreditCard } from '../components/CastDetail'
import { DetailDialog, type DialogView } from '../components/EpisodeList'
import { HeaderSearch } from '../components/HeaderSearch'

interface SearchProps {
  navigate: (path: string) => void
  search: string
}

export type SearchFilter = 'all' | 'movie' | 'series' | 'person'

const FILTER_OPTIONS: Array<{ key: SearchFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'movie', label: 'Movies' },
  { key: 'series', label: 'Series' },
  { key: 'person', label: 'Actors' },
]

function parseSearchQuery(search: string): string {
  return new URLSearchParams(search).get('q')?.trim() ?? ''
}

function matchesFilter(result: SearchResult, filter: SearchFilter): boolean {
  if (filter === 'all') return true
  if (result.kind === 'person') return filter === 'person'
  return result.type === filter
}

function filterLabel(filter: SearchFilter): string {
  if (filter === 'person') return 'actors'
  if (filter === 'movie') return 'movies'
  if (filter === 'series') return 'series'
  return 'results'
}

function SearchHeader({
  publicDashboard,
  query,
  onNavigate,
}: {
  publicDashboard: boolean
  query: string
  onNavigate?: (path: string) => void
}) {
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
        <HeaderSearch navigate={onNavigate} initialQuery={query} />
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
          href="/calendar"
          onClick={(event) => {
            if (!onNavigate) return
            event.preventDefault()
            onNavigate('/calendar')
          }}
        >
          Calendar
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

export function PersonSearchCard({
  person,
  onSelect,
  disabled = false,
}: {
  person: SearchPersonResult
  onSelect?: () => void
  disabled?: boolean
}) {
  const badge = person.department === 'Acting' ? 'Actor' : person.department ?? 'Person'
  return (
    <button
      className="cast-credit-card is-clickable search-person-card"
      type="button"
      aria-label={`View details for ${person.name}`}
      disabled={disabled}
      onClick={onSelect}
    >
      <div className="cast-credit-poster search-person-poster">
        <span aria-hidden="true">{person.name.slice(0, 1).toUpperCase()}</span>
        {person.profileUrl && (
          <img
            src={person.profileUrl}
            alt={`${person.name} portrait`}
            loading="lazy"
            onError={(event) => { event.currentTarget.hidden = true }}
          />
        )}
        <span className="cast-credit-type is-person">{badge}</span>
      </div>
      <div className="cast-credit-copy">
        <div className="cast-credit-title-line">
          <strong>{person.name}</strong>
        </div>
        {person.department && (
          <div className="cast-credit-meta">
            <span>{person.department}</span>
          </div>
        )}
      </div>
    </button>
  )
}

export interface SearchViewProps {
  query: string
  results: SearchResult[]
  page?: number
  totalPages?: number
  totalResults?: number
  loading?: boolean
  loadingMore?: boolean
  error?: string
  actionError?: string
  filter?: SearchFilter
  resolvingKey?: string | null
  publicDashboard?: boolean
  onNavigate?: (path: string) => void
  onFilterChange?: (filter: SearchFilter) => void
  onSelectResult?: (result: SearchResult) => void
  onLoadMore?: () => void
}

export function SearchView({
  query,
  results,
  page = 1,
  totalPages = 1,
  totalResults,
  loading = false,
  loadingMore = false,
  error = '',
  actionError = '',
  filter = 'all',
  resolvingKey = null,
  publicDashboard = false,
  onNavigate,
  onFilterChange,
  onSelectResult,
  onLoadMore,
}: SearchViewProps) {
  const resultCount = totalResults ?? results.length
  const filtered = results.filter((result) => matchesFilter(result, filter))
  const tmdbMissing = error === 'TMDB is not configured'

  return (
    <main className="page-shell dashboard-page search-page">
      <SearchHeader publicDashboard={publicDashboard} query={query} onNavigate={onNavigate} />

      <section className="dashboard-section search-section">
        <div className="section-heading search-heading">
          <div>
            <span className="card-kicker">TMDB SEARCH</span>
            <h1>Search</h1>
          </div>
          {query && !loading && (
            <span className="section-count">
              {resultCount} {resultCount === 1 ? 'result' : 'results'}
            </span>
          )}
        </div>
        <p className="search-intro">
          Search all movies, series, and actors across TMDB. Open any result for details,
          filmography, and watchlist.
        </p>

        {error && (
          <div className="dashboard-error search-error" role="alert">
            <span>
              {tmdbMissing
                ? 'Search requires a TMDB API key. Add it in Settings.'
                : error}
            </span>
            {tmdbMissing && onNavigate && (
              <button
                className="button button-secondary search-error-action"
                type="button"
                onClick={() => onNavigate('/configure')}
              >
                Open Settings
              </button>
            )}
          </div>
        )}

        {loading ? (
          <div className="dashboard-loading">
            <div className="spinner" />
            <span>Searching TMDB.</span>
          </div>
        ) : !query ? (
          <div className="empty-state search-prompt">
            <span className="empty-icon">?</span>
            <h3>Find something to watch</h3>
            <p>Type a title or name to search TMDB.</p>
          </div>
        ) : error ? null : results.length === 0 ? (
          <div className="empty-state search-empty">
            <span className="empty-icon">?</span>
            <h3>No results found</h3>
            <p>No results found for "{query}". Try another title or name.</p>
          </div>
        ) : (
          <>
            <div className="search-filters" role="group" aria-label="Filter search results">
              {FILTER_OPTIONS.map((option) => (
                <button
                  className={`search-filter${filter === option.key ? ' is-active' : ''}`}
                  key={option.key}
                  type="button"
                  aria-pressed={filter === option.key}
                  onClick={() => onFilterChange?.(option.key)}
                >
                  {option.label}
                  <span>{results.filter((result) => matchesFilter(result, option.key)).length}</span>
                </button>
              ))}
            </div>

            {actionError && (
              <p className="form-error search-action-error" role="alert">{actionError}</p>
            )}

            {filtered.length === 0 ? (
              <div className="recent-empty">
                No {filterLabel(filter)} on this page of results.
              </div>
            ) : (
              <div className="search-results-grid">
                {filtered.map((result) => result.kind === 'title' ? (
                  <CreditCard
                    key={`title:${result.type}:${result.tmdbId}`}
                    credit={{
                      tmdbId: result.tmdbId,
                      mediaType: result.type,
                      title: result.title,
                      year: result.year,
                      posterUrl: result.posterUrl,
                      rating: result.rating,
                    }}
                    onSelect={() => onSelectResult?.(result)}
                    disabled={resolvingKey === `${result.type}:${result.tmdbId}`}
                  />
                ) : (
                  <PersonSearchCard
                    key={`person:${result.tmdbId}`}
                    person={result}
                    onSelect={() => onSelectResult?.(result)}
                  />
                ))}
              </div>
            )}

            {page < totalPages && (
              <button
                className="load-more-button search-load-more"
                type="button"
                onClick={() => onLoadMore?.()}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            )}
          </>
        )}
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> TMDB search</span>
        <span>Movies, series, and actors</span>
      </footer>
    </main>
  )
}

export function Search({ navigate, search }: SearchProps) {
  const query = parseSearchQuery(search)
  const [results, setResults] = useState<SearchResult[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalResults, setTotalResults] = useState(0)
  const [loading, setLoading] = useState(() => parseSearchQuery(search) !== '')
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [filter, setFilter] = useState<SearchFilter>('all')
  const [resolvingKey, setResolvingKey] = useState<string | null>(null)
  const [selected, setSelected] = useState<DialogView | null>(null)

  const [sessionChecked, setSessionChecked] = useState(false)
  const [locked, setLocked] = useState(false)
  const [publicDashboard, setPublicDashboard] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    api.getSession()
      .then((session) => {
        if (!active) return
        setPublicDashboard(session.public)
        if (session.passwordRequired && !session.unlocked) {
          setLocked(true)
          setLoading(false)
          return
        }
        setSessionChecked(true)
      })
      .catch((err: unknown) => {
        if (!active) return
        if (err instanceof PasswordRequiredError) {
          setLocked(true)
          setLoading(false)
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load search.')
          setLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!sessionChecked) return
    let active = true
    setActionError('')
    setResolvingKey(null)
    setSelected(null)
    setFilter('all')
    setError('')

    if (!query) {
      setResults([])
      setPage(1)
      setTotalPages(1)
      setTotalResults(0)
      setLoading(false)
      return
    }

    setLoading(true)
    setResults([])
    setPage(1)
    setTotalPages(1)
    setTotalResults(0)
    api.search(query, 1)
      .then((response) => {
        if (!active) return
        setResults(response.results)
        setPage(response.page)
        setTotalPages(response.totalPages)
        setTotalResults(response.totalResults)
      })
      .catch((err: unknown) => {
        if (!active) return
        if (err instanceof PasswordRequiredError) {
          setLocked(true)
        } else {
          setError(err instanceof Error ? err.message : 'Unable to search TMDB.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [query, sessionChecked])

  async function loadMore() {
    if (!query || loadingMore || loading || page >= totalPages) return
    setLoadingMore(true)
    setActionError('')
    try {
      const next = await api.search(query, page + 1)
      setResults((current) => [...current, ...next.results])
      setPage(next.page)
      setTotalPages(next.totalPages)
      setTotalResults(next.totalResults)
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to load more results.')
      }
    } finally {
      setLoadingMore(false)
    }
  }

  async function selectResult(result: SearchResult) {
    if (result.kind === 'person') {
      setSelected({ kind: 'person', id: result.tmdbId, name: result.name })
      return
    }
    if (resolvingKey) return
    const key = `${result.type}:${result.tmdbId}`
    setResolvingKey(key)
    setActionError('')
    try {
      const resolved = await api.resolveCredit(result.type, result.tmdbId)
      setSelected({
        kind: 'title',
        type: resolved.title.type,
        id: resolved.title.id,
      })
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to open title details.')
      }
    } finally {
      setResolvingKey(null)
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

  if (locked) {
    return (
      <main className="page-shell centered-state dashboard-page locked-page">
        <span className="brand"><span className="brand-mark">t</span><span>traktio</span></span>
        <h1>Search locked</h1>
        <p>Enter your dashboard password to search movies, series, and actors.</p>
        <form className="stacked-form" onSubmit={unlock}>
          <label htmlFor="search-password">Password</label>
          <input
            id="search-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoFocus
          />
          <button className="button button-primary full-width" disabled={busy || !password}>
            {busy ? 'Checking.' : 'Unlock dashboard'}
          </button>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
      </main>
    )
  }

  return (
    <>
      <SearchView
        query={query}
        results={results}
        page={page}
        totalPages={totalPages}
        totalResults={totalResults}
        loading={loading}
        loadingMore={loadingMore}
        error={error}
        actionError={actionError}
        filter={filter}
        resolvingKey={resolvingKey}
        publicDashboard={publicDashboard}
        onNavigate={navigate}
        onFilterChange={setFilter}
        onSelectResult={(result) => void selectResult(result)}
        onLoadMore={() => void loadMore()}
      />
      {selected && (
        <DetailDialog
          initialView={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  )
}
