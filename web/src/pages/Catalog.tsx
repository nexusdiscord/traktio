import { useEffect, useState, type FormEvent } from 'react'
import { api, PasswordRequiredError, type WatchlistItem } from '../api'
import { MainNav } from '../components/MainNav'
import { CustomCatalogs } from '../components/CustomCatalogs'

interface CatalogProps {
  navigate: (path: string) => void
}

interface CatalogHeaderProps {
  onNavigate?: (path: string) => void
}

function CatalogHeader({ onNavigate }: CatalogHeaderProps) {
  return (
    <header className="topbar dashboard-topbar">
      <MainNav navigate={onNavigate} active="catalog" />
    </header>
  )
}

export interface CatalogViewProps {
  items: WatchlistItem[]
  loading?: boolean
  error?: string
  removingKey?: string | null
  onNavigate?: (path: string) => void
  onOpen?: (item: WatchlistItem) => void
  onRemove?: (item: WatchlistItem) => void
}

export function CatalogView({
  items,
  loading = false,
  error = '',
  removingKey = null,
  onNavigate,
  onRemove,
}: CatalogViewProps) {
  return (
    <main className="page-shell dashboard-page catalog-page">
      <CatalogHeader onNavigate={onNavigate} />

      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <section className="dashboard-section catalog-section">
        <div className="section-heading catalog-heading">
          <div>
            <span className="card-kicker">STREMIO CATALOGS</span>
            <h1>Catalogs</h1>
          </div>
          <span className="section-count">{items.length} watchlist titles</span>
        </div>
        <p className="catalog-intro">
          The built-in Watchlist plus your own Stremio catalogs. Drag to reorder what Stremio shows.
        </p>

        <CustomCatalogs
          onOpenTitle={(type, id) => onNavigate?.(`/title/${type}/${encodeURIComponent(id)}`)}
          watchlistItems={items}
          watchlistLoading={loading}
          watchlistRemovingKey={removingKey}
          onRemoveWatchlist={onRemove}
        />
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> catalogs</span>
        <span>Watchlist and custom Stremio catalogs</span>
      </footer>
    </main>
  )
}

export function Catalog({ navigate }: CatalogProps) {
  const [items, setItems] = useState<WatchlistItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [removingKey, setRemovingKey] = useState<string | null>(null)

  const [locked, setLocked] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const session = await api.getSession()
        if (!active) return
        if (session.passwordRequired && !session.unlocked) {
          setLocked(true)
          setError('')
          return
        }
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
        onNavigate={navigate}
        onOpen={(item) => navigate(`/title/${item.type}/${encodeURIComponent(item.metaId)}`)}
        onRemove={(item) => void removeItem(item)}
      />
    </>
  )
}
