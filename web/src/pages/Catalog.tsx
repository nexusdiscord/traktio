import { useEffect, useState, type FormEvent } from 'react'
import { api, PasswordRequiredError, type WatchlistItem } from '../api'
import { EpisodeList } from '../components/EpisodeList'
import { HeaderSearch } from '../components/HeaderSearch'
import { WatchlistCard } from '../components/WatchlistCard'

interface CatalogProps {
  navigate: (path: string) => void
}

interface CatalogHeaderProps {
  publicDashboard: boolean
  onNavigate?: (path: string) => void
}

function CatalogHeader({ publicDashboard, onNavigate }: CatalogHeaderProps) {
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

export interface CatalogViewProps {
  items: WatchlistItem[]
  loading?: boolean
  error?: string
  removingKey?: string | null
  publicDashboard?: boolean
  onNavigate?: (path: string) => void
  onOpen?: (item: WatchlistItem) => void
  onRemove?: (item: WatchlistItem) => void
}

export function CatalogView({
  items,
  loading = false,
  error = '',
  removingKey = null,
  publicDashboard = false,
  onNavigate,
  onOpen,
  onRemove,
}: CatalogViewProps) {
  return (
    <main className="page-shell dashboard-page catalog-page">
      <CatalogHeader publicDashboard={publicDashboard} onNavigate={onNavigate} />

      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <section className="dashboard-section catalog-section">
        <div className="section-heading catalog-heading">
          <div>
            <span className="card-kicker">STREMIO CATALOG</span>
            <h1>Catalog</h1>
          </div>
          <span className="section-count">{items.length} {items.length === 1 ? 'title' : 'titles'}</span>
        </div>
        <p className="catalog-intro">
          Titles saved to your watchlist also appear in the Stremio Watchlist catalog for movies and series.
        </p>

        {loading ? (
          <div className="dashboard-loading"><div className="spinner" /><span>Loading watchlist.</span></div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">?</span>
            <h3>Watchlist is empty</h3>
            <p>
              Open a movie or series detail page and choose Add to watchlist.
              Saved titles appear here and in Stremio.
            </p>
          </div>
        ) : (
          <div className="watchlist-grid">
            {items.map((item) => {
              const key = `${item.type}:${item.metaId}`
              return (
                <WatchlistCard
                  key={key}
                  item={item}
                  removing={removingKey === key}
                  onOpen={() => onOpen?.(item)}
                  onRemove={() => onRemove?.(item)}
                />
              )
            })}
          </div>
        )}
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> watchlist catalog</span>
        <span>Saved titles appear in the Stremio Watchlist catalog</span>
      </footer>
    </main>
  )
}

interface SelectedTitle {
  type: 'movie' | 'series'
  metaId: string
}

export function Catalog({ navigate }: CatalogProps) {
  const [items, setItems] = useState<WatchlistItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [removingKey, setRemovingKey] = useState<string | null>(null)
  const [selected, setSelected] = useState<SelectedTitle | null>(null)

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
        const watchlist = await api.getWatchlist()
        if (!active) return
        setItems(watchlist.items)
        setLocked(false)
        setError('')
      } catch (err) {
        if (!active) return
        if (err instanceof PasswordRequiredError) {
          setLocked(true)
          setError('')
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load watchlist.')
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

  async function refreshWatchlist() {
    try {
      const watchlist = await api.getWatchlist()
      setItems(watchlist.items)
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

  async function removeItem(item: WatchlistItem) {
    const key = `${item.type}:${item.metaId}`
    if (removingKey) return
    setRemovingKey(key)
    setError('')
    try {
      await api.removeFromWatchlist(item.type, item.metaId)
      setItems((current) => current.filter((entry) =>
        !(entry.type === item.type && entry.metaId === item.metaId)))
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setLocked(true)
      } else {
        setError(err instanceof Error ? err.message : 'Unable to update watchlist.')
      }
    } finally {
      setRemovingKey(null)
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
        <h1>Catalog locked</h1>
        <p>Enter your dashboard password to view your catalog.</p>
        <form className="stacked-form" onSubmit={unlock}>
          <label htmlFor="catalog-password">Password</label>
          <input
            id="catalog-password"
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
      <CatalogView
        items={items}
        loading={loading}
        error={error}
        removingKey={removingKey}
        publicDashboard={publicDashboard}
        onNavigate={navigate}
        onOpen={(item) => setSelected({ type: item.type, metaId: item.metaId })}
        onRemove={(item) => void removeItem(item)}
      />
      {selected && (
        <EpisodeList
          type={selected.type}
          id={selected.metaId}
          onClose={closeDetail}
        />
      )}
    </>
  )
}
