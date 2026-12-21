import { useEffect, useState, type FormEvent } from 'react'
import { api, type CustomCatalog, type CustomCatalogItem, type WatchlistItem } from '../api'
import { LoadingState } from './LoadingState'
import { CatalogManager } from './CatalogManager'
import { Toast } from './Toast'
import { WatchlistCard } from './WatchlistCard'

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function CustomCatalogs({
  onOpenTitle,
  watchlistItems = [],
  watchlistLoading = false,
  watchlistRemovingKey = null,
  onRemoveWatchlist,
}: {
  onOpenTitle?: (type: 'movie' | 'series', id: string) => void
  watchlistItems?: WatchlistItem[]
  watchlistLoading?: boolean
  watchlistRemovingKey?: string | null
  onRemoveWatchlist?: (item: WatchlistItem) => void
}) {
  const [catalogs, setCatalogs] = useState<CustomCatalog[]>([])
  const [activeId, setActiveId] = useState<number | null>(0)
  const [watchlistPosition, setWatchlistPosition] = useState(0)
  const [watchlistEnabled, setWatchlistEnabled] = useState(true)
  const [items, setItems] = useState<CustomCatalogItem[]>([])
  const [itemsLoading, setItemsLoading] = useState(false)
  const [error, setError] = useState('')
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'movie' | 'series'>('movie')
  const [creating, setCreating] = useState(false)
  const [metaInput, setMetaInput] = useState('')
  const [renameValue, setRenameValue] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [hideDisabled, setHideDisabled] = useState(false)
  const [importUrl, setImportUrl] = useState('')

  const entries: CustomCatalog[] = [
    {
      id: 0,
      tokenId: 0,
      name: 'Watchlist',
      type: 'movie' as const,
      enabled: watchlistEnabled,
      position: watchlistPosition,
      createdAt: '',
      updatedAt: '',
      itemCount: watchlistItems.length,
    },
    ...catalogs,
  ].sort((a, b) => a.position - b.position || a.id - b.id)

  const active = catalogs.find((catalog) => catalog.id === activeId) ?? null

  async function reload(selectId?: number) {
    const result = await api.getCatalogs()
    setCatalogs(result.catalogs)
    setWatchlistPosition(result.watchlistPosition)
    setWatchlistEnabled(result.watchlistEnabled)
    setActiveId((current) => selectId ?? (current === 0 || result.catalogs.some((catalog) => catalog.id === current)
      ? current
      : result.catalogs[0]?.id ?? 0))
  }

  useEffect(() => {
    let mounted = true
    api.getCatalogs()
      .then((result) => {
        if (!mounted) return
        setCatalogs(result.catalogs)
        setWatchlistPosition(result.watchlistPosition)
        setWatchlistEnabled(result.watchlistEnabled)
      })
      .catch((err: unknown) => { if (mounted) setError(message(err, 'Unable to load catalogs.')) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (activeId === null || activeId === 0) {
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

  async function createCatalog() {
    const name = newName.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api.createCatalog(name, newType)
      setNewName('')
      setCreating(false)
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

  async function deleteCatalog(catalog: CustomCatalog) {
    setError('')
    try {
      await api.deleteCatalog(catalog.id)
      if (catalog.id === activeId) setActiveId(0)
      await reload()
    } catch (err) {
      setError(message(err, 'Unable to delete the catalog.'))
    }
  }

  function toggleSelected(id: number) {
    setSelectedIds((ids) => ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id])
  }

  function toggleAll() {
    setSelectedIds((ids) => ids.length === catalogs.length ? [] : catalogs.map((catalog) => catalog.id))
  }

  async function bulk(action: 'enable' | 'disable' | 'delete') {
    if (selectedIds.length === 0 || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api.bulkCatalogs(selectedIds, action)
      setCatalogs(result.catalogs)
      setSelectedIds([])
      if (activeId !== 0 && !result.catalogs.some((catalog) => catalog.id === activeId)) {
        setActiveId(result.catalogs[0]?.id ?? 0)
      }
    } catch (err) {
      setError(message(err, 'Unable to update the catalogs.'))
    } finally {
      setBusy(false)
    }
  }

  async function setEnabled(catalog: CustomCatalog, enabled: boolean) {
    setError('')
    try {
      if (catalog.id === 0) {
        const result = await api.setWatchlistEnabled(enabled)
        setWatchlistEnabled(result.enabled)
        return
      }
      const result = await api.updateCatalog(catalog.id, { enabled })
      setCatalogs((current) => current.map((entry) => entry.id === catalog.id ? result.catalog : entry))
    } catch (err) {
      setError(message(err, 'Unable to update the catalog.'))
    }
  }

  async function reorder(ids: number[]) {
    setError('')
    try {
      const result = await api.reorderCatalogs(ids)
      setCatalogs(result.catalogs)
      setWatchlistPosition(result.watchlistPosition)
      setWatchlistEnabled(result.watchlistEnabled)
    } catch (err) {
      setError(message(err, 'Unable to reorder the catalogs.'))
    }
  }

  function move(id: number, direction: -1 | 1) {
    const ids = entries.map((catalog) => catalog.id)
    const index = ids.indexOf(id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= ids.length) return
    const next = [...ids]
    const swap = next[index]!
    next[index] = next[target]!
    next[target] = swap
    void reorder(next)
  }

  function drop(draggedId: number, targetId: number) {
    const ids = entries.map((catalog) => catalog.id).filter((id) => id !== draggedId)
    const targetIndex = ids.indexOf(targetId)
    if (targetIndex < 0) return
    ids.splice(targetIndex, 0, draggedId)
    void reorder(ids)
  }

  async function importPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!active || !importUrl.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await api.importCatalog(active.id, importUrl.trim())
      setImportUrl('')
      setItems((await api.getCatalogItems(active.id)).items)
      await reload(active.id)
    } catch (err) {
      setError(message(err, 'Unable to import the playlist.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="catalogs-body">
      <button className="load-more-button" type="button" onClick={() => setCreating(true)}>
        New catalog
      </button>
      {creating && (
        <CreateCatalogModal
          name={newName}
          type={newType}
          busy={busy}
          onNameChange={setNewName}
          onTypeChange={setNewType}
          onSubmit={() => void createCatalog()}
          onClose={() => setCreating(false)}
        />
      )}

      <Toast message={error} onClose={() => setError('')} />

      <>
          <CatalogManager
            catalogs={entries}
            lockedIds={[0]}
            activeId={activeId}
            selectedIds={selectedIds}
            hideDisabled={hideDisabled}
            busy={busy}
            onToggleSelected={toggleSelected}
            onToggleAll={toggleAll}
            onToggleHideDisabled={() => setHideDisabled((value) => !value)}
            onBulk={(action) => void bulk(action)}
            onSetEnabled={(catalog, enabled) => void setEnabled(catalog, enabled)}
            onOpen={(catalog) => setActiveId(catalog.id)}
            onDelete={(catalog) => void deleteCatalog(catalog)}
            onMove={move}
            onDrop={drop}
          />
          {activeId === 0 ? (
            <div className="catalog-panel">
              <div className="catalog-panel-head">
                <h3>Watchlist <small>Built-in · removed when watched</small></h3>
              </div>
              {watchlistLoading ? (
                <LoadingState label="Loading watchlist." />
              ) : watchlistItems.length === 0 ? (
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
                  {watchlistItems.map((item) => {
                    const key = `${item.type}:${item.metaId}`
                    return (
                      <WatchlistCard
                        key={key}
                        item={item}
                        removing={watchlistRemovingKey === key}
                        onOpen={onOpenTitle ? () => onOpenTitle(item.type, item.metaId) : undefined}
                        onRemove={onRemoveWatchlist ? () => onRemoveWatchlist(item) : undefined}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          ) : active && (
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
                  <button className="text-button" type="button" onClick={() => void deleteCatalog(active)}>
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

              <form className="catalog-import-form" onSubmit={importPlaylist}>
                <input
                  aria-label="MDBList URL"
                  placeholder="MDBList list URL, e.g. https://mdblist.com/lists/user/list"
                  value={importUrl}
                  onChange={(event) => setImportUrl(event.target.value)}
                />
                <button className="load-more-button" type="submit" disabled={busy || !importUrl.trim()}>
                  Import MDBList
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
    </div>
  )
}

export function CreateCatalogModal({
  name,
  type,
  busy = false,
  onNameChange,
  onTypeChange,
  onSubmit,
  onClose,
}: {
  name: string
  type: 'movie' | 'series'
  busy?: boolean
  onNameChange: (name: string) => void
  onTypeChange: (type: 'movie' | 'series') => void
  onSubmit: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="catalog-modal-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className="catalog-modal" role="dialog" aria-modal="true" aria-label="Create catalog">
        <div className="catalog-modal-head">
          <h3>New catalog</h3>
          <button type="button" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form
          className="catalog-create-modal-form"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          <label className="catalog-create-field">
            <span>New catalog name</span>
            <input
              aria-label="New catalog name"
              placeholder="New catalog name"
              maxLength={60}
              autoFocus
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </label>
          <label className="catalog-create-field">
            <span>Catalog type</span>
            <select
              aria-label="Catalog type"
              value={type}
              onChange={(event) => onTypeChange(event.target.value === 'series' ? 'series' : 'movie')}
            >
              <option value="movie">Movies</option>
              <option value="series">Series</option>
            </select>
          </label>
          <div className="catalog-create-actions">
            <button className="load-more-button" type="submit" disabled={busy || !name.trim()}>
              Create catalog
            </button>
            <button className="load-more-button" type="button" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function CatalogPickerModal({
  catalogs,
  busyId = null,
  includeWatchlist = false,
  onSelect,
  onSelectWatchlist,
  onClose,
}: {
  catalogs: CustomCatalog[]
  busyId?: number | null
  includeWatchlist?: boolean
  onSelect: (catalog: CustomCatalog) => void
  onSelectWatchlist?: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="catalog-modal-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className="catalog-modal" role="dialog" aria-modal="true" aria-label="Choose a catalog">
        <div className="catalog-modal-head">
          <h3>Add to catalog</h3>
          <button type="button" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="catalog-modal-list">
          {includeWatchlist && (
            <button
              className="catalog-modal-option"
              type="button"
              autoFocus
              disabled={busyId !== null}
              onClick={() => onSelectWatchlist?.()}
            >
              <span>Watchlist</span>
              <small>Built-in · removed when watched</small>
            </button>
          )}
          {catalogs.map((catalog, index) => (
            <button
              className="catalog-modal-option"
              key={catalog.id}
              type="button"
              autoFocus={!includeWatchlist && index === 0}
              disabled={busyId !== null}
              onClick={() => onSelect(catalog)}
            >
              <span>{catalog.name}</span>
              <small>
                {catalog.type === 'movie' ? 'Movies' : 'Series'} · {catalog.itemCount} titles
              </small>
            </button>
          ))}
        </div>
      </div>
    </div>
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
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let mounted = true
    api.getCatalogs(type)
      .then((result) => {
        if (!mounted) return
        setCatalogs(result.catalogs)
      })
      .catch(() => undefined)
    return () => { mounted = false }
  }, [type])

  async function addToWatchlist() {
    if (busyId !== null) return
    setBusyId(-1)
    try {
      await api.addToWatchlist(type, metaId)
      setOpen(false)
      setToast('Added to watchlist.')
    } catch (err) {
      setToast(message(err, 'Unable to add to the watchlist.'))
    } finally {
      setBusyId(null)
    }
  }

  async function add(catalog: CustomCatalog) {
    if (busyId !== null) return
    setBusyId(catalog.id)
    try {
      await api.addCatalogItem(catalog.id, metaId)
      setOpen(false)
      setToast(`Added to ${catalog.name}.`)
    } catch (err) {
      setToast(message(err, 'Unable to add to the catalog.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <button className="load-more-button" type="button" onClick={() => setOpen(true)}>
        Add to catalog
      </button>
      {open && (
        <CatalogPickerModal
          catalogs={catalogs}
          busyId={busyId}
          includeWatchlist
          onSelect={(catalog) => void add(catalog)}
          onSelectWatchlist={() => void addToWatchlist()}
          onClose={() => setOpen(false)}
        />
      )}
      <Toast message={toast} onClose={() => setToast('')} />
    </>
  )
}
