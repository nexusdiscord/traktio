import { useEffect, useState } from 'react'
import { api, type CustomCatalog, type CustomCatalogItem, type WatchlistItem } from '../api'
import { LoadingState } from './LoadingState'
import { CatalogManager } from './CatalogManager'
import { Toast, type ToastVariant } from './Toast'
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
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editMetaId, setEditMetaId] = useState('')
  const [editImportUrl, setEditImportUrl] = useState('')
  const [editNotice, setEditNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [hideDisabled, setHideDisabled] = useState(false)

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
  const editing = catalogs.find((catalog) => catalog.id === editingId) ?? null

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

  function openEdit(catalog: CustomCatalog) {
    setEditingId(catalog.id)
    setEditName(catalog.name)
    setEditMetaId('')
    setEditImportUrl('')
    setEditNotice('')
    setActiveId(catalog.id)
    setError('')
  }

  function closeEdit() {
    setEditingId(null)
    setEditName('')
    setEditMetaId('')
    setEditImportUrl('')
    setEditNotice('')
  }

  async function refreshItems(catalogId: number) {
    setItems((await api.getCatalogItems(catalogId)).items)
    await reload(catalogId)
  }

  async function renameEditing() {
    const catalog = editing
    const name = editName.trim()
    if (!catalog || !name || busy) return
    setBusy(true)
    setError('')
    try {
      await api.renameCatalog(catalog.id, name)
      await reload(catalog.id)
      closeEdit()
    } catch (err) {
      setError(message(err, 'Unable to rename the catalog.'))
    } finally {
      setBusy(false)
    }
  }

  async function addEditingTitle() {
    const catalog = editing
    const metaId = editMetaId.trim()
    if (!catalog || !metaId || busy) return
    setBusy(true)
    setError('')
    try {
      await api.addCatalogItem(catalog.id, metaId)
      setEditMetaId('')
      await refreshItems(catalog.id)
      setEditNotice(`Added ${metaId}.`)
    } catch (err) {
      setError(message(err, 'Unable to add the title.'))
    } finally {
      setBusy(false)
    }
  }

  async function importEditing() {
    const catalog = editing
    const url = editImportUrl.trim()
    if (!catalog || !url || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api.importCatalog(catalog.id, url)
      setEditImportUrl('')
      await refreshItems(catalog.id)
      setEditNotice(`Imported ${result.imported} titles${result.skipped > 0 ? `, skipped ${result.skipped}` : ''}.`)
    } catch (err) {
      setError(message(err, 'Unable to import the playlist.'))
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

  return (
    <div className="catalogs-body">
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
      {editing && (
        <EditCatalogModal
          catalog={editing}
          name={editName}
          metaId={editMetaId}
          importUrl={editImportUrl}
          busy={busy}
          notice={editNotice}
          onNameChange={setEditName}
          onMetaIdChange={setEditMetaId}
          onImportUrlChange={setEditImportUrl}
          onRename={() => void renameEditing()}
          onAddTitle={() => void addEditingTitle()}
          onImport={() => void importEditing()}
          onClose={closeEdit}
        />
      )}

      <Toast message={error} variant="danger" onClose={() => setError('')} />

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
            onEdit={openEdit}
            onNew={() => setCreating(true)}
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
                <p className="recent-empty">No titles in the watchlist yet.</p>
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
                  <button className="text-button" type="button" onClick={() => void deleteCatalog(active)}>
                    Delete
                  </button>
                </div>
              </div>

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

export function EditCatalogModal({
  catalog,
  name,
  metaId,
  importUrl,
  busy = false,
  notice = '',
  onNameChange,
  onMetaIdChange,
  onImportUrlChange,
  onRename,
  onAddTitle,
  onImport,
  onClose,
}: {
  catalog: CustomCatalog
  name: string
  metaId: string
  importUrl: string
  busy?: boolean
  notice?: string
  onNameChange: (name: string) => void
  onMetaIdChange: (metaId: string) => void
  onImportUrlChange: (url: string) => void
  onRename: () => void
  onAddTitle: () => void
  onImport: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const typeLabel = catalog.type === 'movie' ? 'Movies' : 'Series'

  return (
    <div
      className="catalog-modal-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className="catalog-modal catalog-edit-modal" role="dialog" aria-modal="true" aria-label="Edit catalog">
        <div className="catalog-modal-head">
          <h3>Edit {catalog.name}</h3>
          <button type="button" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <form
          className="catalog-create-modal-form"
          onSubmit={(event) => {
            event.preventDefault()
            onRename()
          }}
        >
          <label className="catalog-create-field">
            <span>Catalog name</span>
            <input
              aria-label="Catalog name"
              placeholder="Catalog name"
              maxLength={60}
              autoFocus
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </label>
          <div className="catalog-edit-type">
            <span>Catalog type</span>
            <strong>{typeLabel}</strong>
          </div>
          <div className="catalog-create-actions">
            <button className="load-more-button" type="submit" disabled={busy || !name.trim()}>
              Save name
            </button>
          </div>
        </form>

        <form
          className="catalog-create-modal-form catalog-edit-section"
          onSubmit={(event) => {
            event.preventDefault()
            onAddTitle()
          }}
        >
          <label className="catalog-create-field">
            <span>Add a title</span>
            <input
              aria-label="IMDb id"
              placeholder="IMDb id, e.g. tt1234567"
              value={metaId}
              onChange={(event) => onMetaIdChange(event.target.value)}
            />
          </label>
          <div className="catalog-create-actions">
            <button className="load-more-button" type="submit" disabled={busy || !metaId.trim()}>
              Add title
            </button>
          </div>
        </form>

        <form
          className="catalog-create-modal-form catalog-edit-section"
          onSubmit={(event) => {
            event.preventDefault()
            onImport()
          }}
        >
          <label className="catalog-create-field">
            <span>Import an MDBList playlist</span>
            <input
              aria-label="MDBList URL"
              placeholder="MDBList list URL, e.g. https://mdblist.com/lists/user/list"
              value={importUrl}
              onChange={(event) => onImportUrlChange(event.target.value)}
            />
          </label>
          <div className="catalog-create-actions">
            <button className="load-more-button" type="submit" disabled={busy || !importUrl.trim()}>
              Import MDBList
            </button>
          </div>
        </form>

        {notice && <p className="catalog-edit-notice" role="status">{notice}</p>}

        <div className="catalog-create-actions catalog-edit-footer">
          <button className="load-more-button" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

export function CatalogPickerModal({
  catalogs,
  busyId = null,
  includeWatchlist = false,
  watchlisted = false,
  onSelect,
  onSelectWatchlist,
  onClose,
}: {
  catalogs: CustomCatalog[]
  busyId?: number | null
  includeWatchlist?: boolean
  watchlisted?: boolean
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

  const firstAvailableId = catalogs.find((catalog) => !catalog.contains)?.id ?? null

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
              autoFocus={!watchlisted}
              disabled={busyId !== null || watchlisted}
              onClick={() => onSelectWatchlist?.()}
            >
              <span>Watchlist</span>
              <small>
                {watchlisted ? 'Already in watchlist · remove on Catalogs page' : 'Built-in · removed when watched'}
              </small>
            </button>
          )}
          {catalogs.map((catalog) => {
            const alreadyAdded = Boolean(catalog.contains)
            return (
              <button
                className="catalog-modal-option"
                key={catalog.id}
                type="button"
                autoFocus={(!includeWatchlist || watchlisted) && catalog.id === firstAvailableId}
                disabled={busyId !== null || alreadyAdded}
                onClick={() => onSelect(catalog)}
              >
                <span>{catalog.name}</span>
                <small>
                  {alreadyAdded
                    ? 'Already in catalog · remove on Catalogs page'
                    : `${catalog.type === 'movie' ? 'Movies' : 'Series'} · ${catalog.itemCount} titles`}
                </small>
              </button>
            )
          })}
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
  const [watchlisted, setWatchlisted] = useState(false)
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [toast, setToast] = useState<{ message: string; variant: ToastVariant } | null>(null)

  useEffect(() => {
    let mounted = true
    api.getCatalogs(type, metaId)
      .then((result) => {
        if (!mounted) return
        setCatalogs(result.catalogs)
        setWatchlisted(Boolean(result.watchlisted))
      })
      .catch(() => undefined)
    return () => { mounted = false }
  }, [type, metaId])

  async function openPicker() {
    setOpen(true)
    try {
      const result = await api.getCatalogs(type, metaId)
      setCatalogs(result.catalogs)
      setWatchlisted(Boolean(result.watchlisted))
    } catch {
      // Keep the previously loaded choices when refreshing membership fails.
    }
  }

  async function addToWatchlist() {
    if (busyId !== null) return
    setBusyId(-1)
    try {
      await api.addToWatchlist(type, metaId)
      setOpen(false)
      setToast({ message: 'Added to watchlist.', variant: 'normal' })
    } catch (err) {
      setToast({ message: message(err, 'Unable to add to the watchlist.'), variant: 'danger' })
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
      setToast({ message: `Added to ${catalog.name}.`, variant: 'normal' })
    } catch (err) {
      setToast({ message: message(err, 'Unable to add to the catalog.'), variant: 'danger' })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <button className="load-more-button" type="button" onClick={() => void openPicker()}>
        Add to catalog
      </button>
      {open && (
        <CatalogPickerModal
          catalogs={catalogs}
          busyId={busyId}
          includeWatchlist
          watchlisted={watchlisted}
          onSelect={(catalog) => void add(catalog)}
          onSelectWatchlist={() => void addToWatchlist()}
          onClose={() => setOpen(false)}
        />
      )}
      <Toast
        message={toast?.message}
        variant={toast?.variant}
        onClose={() => setToast(null)}
      />
    </>
  )
}
