import { useEffect, useState, type FormEvent } from 'react'
import { api, type CustomCatalog, type CustomCatalogItem } from '../api'
import { LoadingState } from './LoadingState'
import { Toast } from './Toast'
import { WatchlistCard } from './WatchlistCard'

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function CustomCatalogs({
  onOpenTitle,
}: {
  onOpenTitle?: (type: 'movie' | 'series', id: string) => void
}) {
  const [catalogs, setCatalogs] = useState<CustomCatalog[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [items, setItems] = useState<CustomCatalogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [itemsLoading, setItemsLoading] = useState(false)
  const [error, setError] = useState('')
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'movie' | 'series'>('movie')
  const [metaInput, setMetaInput] = useState('')
  const [renameValue, setRenameValue] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const active = catalogs.find((catalog) => catalog.id === activeId) ?? null

  async function reload(selectId?: number) {
    const result = await api.getCatalogs()
    setCatalogs(result.catalogs)
    setActiveId(selectId ?? (result.catalogs.some((catalog) => catalog.id === activeId)
      ? activeId
      : result.catalogs[0]?.id ?? null))
  }

  useEffect(() => {
    let mounted = true
    api.getCatalogs()
      .then((result) => {
        if (!mounted) return
        setCatalogs(result.catalogs)
        setActiveId(result.catalogs[0]?.id ?? null)
      })
      .catch((err: unknown) => { if (mounted) setError(message(err, 'Unable to load catalogs.')) })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (activeId === null) {
      setItems([])
      return
    }
    let mounted = true
    setItemsLoading(true)
    api.getCatalogItems(activeId)
      .then((result) => { if (mounted) setItems(result.items) })
      .catch((err: unknown) => { if (mounted) setError(message(err, 'Unable to load titles.')) })
      .finally(() => { if (mounted) setItemsLoading(false) })
    return () => { mounted = false }
  }, [activeId])

  async function createCatalog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newName.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api.createCatalog(name, newType)
      setNewName('')
      await reload(result.catalog.id)
    } catch (err) {
      setError(message(err, 'Unable to create the catalog.'))
    } finally {
      setBusy(false)
    }
  }

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const metaId = metaInput.trim()
    if (!active || !metaId || busy) return
    setBusy(true)
    setError('')
    try {
      await api.addCatalogItem(active.id, metaId)
      setMetaInput('')
      setItems((await api.getCatalogItems(active.id)).items)
      await reload(active.id)
    } catch (err) {
      setError(message(err, 'Unable to add the title.'))
    } finally {
      setBusy(false)
    }
  }

  async function removeItem(metaId: string) {
    if (!active) return
    setError('')
    try {
      await api.removeCatalogItem(active.id, metaId)
      setItems((current) => current.filter((item) => item.metaId !== metaId))
      await reload(active.id)
    } catch (err) {
      setError(message(err, 'Unable to remove the title.'))
    }
  }

  async function saveRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!active || renameValue === null) return
    const name = renameValue.trim()
    if (!name) return
    setError('')
    try {
      await api.renameCatalog(active.id, name)
      setRenameValue(null)
      await reload(active.id)
    } catch (err) {
      setError(message(err, 'Unable to rename the catalog.'))
    }
  }

  async function deleteCatalog() {
    if (!active) return
    setError('')
    try {
      await api.deleteCatalog(active.id)
      setActiveId(null)
      await reload()
    } catch (err) {
      setError(message(err, 'Unable to delete the catalog.'))
    }
  }

  return (
    <section className="dashboard-section custom-catalogs-section">
      <div className="section-heading">
        <div>
          <span className="card-kicker">YOUR LISTS</span>
          <h2>Custom catalogs</h2>
        </div>
        <span className="section-count">{catalogs.length} lists</span>
      </div>
      <p className="catalog-intro">
        Create your own Stremio catalog, then add titles by IMDb id.
      </p>

      <form className="catalog-create-form" onSubmit={createCatalog}>
        <input
          aria-label="New catalog name"
          placeholder="New catalog name"
          maxLength={60}
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <select
          aria-label="Catalog type"
          value={newType}
          onChange={(event) => setNewType(event.target.value === 'series' ? 'series' : 'movie')}
        >
          <option value="movie">Movies</option>
          <option value="series">Series</option>
        </select>
        <button className="load-more-button" type="submit" disabled={busy || !newName.trim()}>
          Create catalog
        </button>
      </form>

      <Toast message={error} onClose={() => setError('')} />

      {loading ? (
        <LoadingState label="Loading catalogs." />
      ) : catalogs.length === 0 ? (
        <div className="empty-state">
          <h3>No custom catalogs yet</h3>
          <p>Create one above, then add titles by IMDb id.</p>
        </div>
      ) : (
        <>
          <div className="person-tabs catalog-tabs" role="tablist" aria-label="Custom catalogs">
            {catalogs.map((catalog) => (
              <button
                className="person-tab"
                key={catalog.id}
                type="button"
                role="tab"
                aria-selected={catalog.id === activeId}
                onClick={() => setActiveId(catalog.id)}
              >
                {catalog.name} <span>{catalog.itemCount}</span>
              </button>
            ))}
          </div>
          {active && (
            <div className="catalog-panel">
              <div className="catalog-panel-head">
                <h3>
                  {active.name}{' '}
                  <small>{active.type === 'movie' ? 'Movies' : 'Series'} · Stremio catalog</small>
                </h3>
                <div className="catalog-panel-actions">
                  {renameValue === null ? (
                    <button className="text-button" type="button" onClick={() => setRenameValue(active.name)}>
                      Rename
                    </button>
                  ) : (
                    <form className="catalog-rename" onSubmit={saveRename}>
                      <input
                        aria-label="Catalog name"
                        maxLength={60}
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                      />
                      <button className="text-button" type="submit">Save</button>
                      <button className="text-button" type="button" onClick={() => setRenameValue(null)}>Cancel</button>
                    </form>
                  )}
                  <button className="text-button" type="button" onClick={() => void deleteCatalog()}>
                    Delete
                  </button>
                </div>
              </div>

              <form className="catalog-add-form" onSubmit={addItem}>
                <input
                  aria-label="IMDb id"
                  placeholder="IMDb id, e.g. tt1234567"
                  value={metaInput}
                  onChange={(event) => setMetaInput(event.target.value)}
                />
                <button className="load-more-button" type="submit" disabled={busy || !metaInput.trim()}>
                  Add title
                </button>
              </form>

              {itemsLoading ? (
                <LoadingState label="Loading titles." />
              ) : items.length === 0 ? (
                <p className="recent-empty">No titles in this catalog yet.</p>
              ) : (
                <div className="watchlist-grid">
                  {items.map((item) => (
                    <WatchlistCard
                      key={item.metaId}
                      item={{
                        metaId: item.metaId,
                        type: item.type,
                        name: item.name,
                        poster: item.poster,
                        background: null,
                        releaseInfo: item.releaseInfo,
                        addedAt: '',
                      }}
                      onOpen={onOpenTitle ? () => onOpenTitle(item.type, item.metaId) : undefined}
                      onRemove={() => void removeItem(item.metaId)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function AddToCatalog({
  metaId,
  type,
}: {
  metaId: string
  type: 'movie' | 'series'
}) {
  const [catalogs, setCatalogs] = useState<CustomCatalog[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let mounted = true
    api.getCatalogs(type)
      .then((result) => {
        if (!mounted) return
        setCatalogs(result.catalogs)
        setSelectedId(result.catalogs[0] ? String(result.catalogs[0].id) : '')
      })
      .catch(() => undefined)
    return () => { mounted = false }
  }, [type])

  if (catalogs.length === 0) return null

  async function add() {
    if (!selectedId || busy) return
    setBusy(true)
    try {
      await api.addCatalogItem(Number(selectedId), metaId)
      setToast('Added to catalog.')
    } catch (err) {
      setToast(message(err, 'Unable to add to the catalog.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="add-to-catalog">
      <select
        aria-label="Catalog"
        value={selectedId}
        onChange={(event) => setSelectedId(event.target.value)}
      >
        {catalogs.map((catalog) => (
          <option key={catalog.id} value={catalog.id}>{catalog.name}</option>
        ))}
      </select>
      <button className="load-more-button" type="button" disabled={busy} onClick={() => void add()}>
        Add to catalog
      </button>
      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
