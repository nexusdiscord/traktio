import type { CustomCatalog } from '../api'

export interface CatalogManagerProps {
  catalogs: CustomCatalog[]
  activeId: number | null
  selectedIds: number[]
  hideDisabled: boolean
  busy?: boolean
  lockedIds?: number[]
  onToggleSelected: (id: number) => void
  onToggleAll: () => void
  onToggleHideDisabled: () => void
  onBulk: (action: 'enable' | 'disable' | 'delete') => void
  onSetEnabled: (catalog: CustomCatalog, enabled: boolean) => void
  onEdit: (catalog: CustomCatalog) => void
  onNew: () => void
  onOpen: (catalog: CustomCatalog) => void
  onDelete: (catalog: CustomCatalog) => void
  onMove: (id: number, direction: -1 | 1) => void
  onDrop: (draggedId: number, targetId: number) => void
}

export function CatalogManager({
  catalogs,
  activeId,
  selectedIds,
  hideDisabled,
  busy = false,
  lockedIds = [],
  onToggleSelected,
  onToggleAll,
  onToggleHideDisabled,
  onBulk,
  onSetEnabled,
  onEdit,
  onNew,
  onOpen,
  onDelete,
  onMove,
  onDrop,
}: CatalogManagerProps) {
  const visible = hideDisabled ? catalogs.filter((catalog) => catalog.enabled) : catalogs
  const selectable = catalogs.filter((catalog) => !lockedIds.includes(catalog.id))
  const allSelected = selectable.length > 0 && selectedIds.length === selectable.length
  const nothingSelected = selectedIds.length === 0

  return (
    <div className="catalog-manager-wrap">
      <div className="catalog-toolbar">
        <label className="catalog-check">
          <input type="checkbox" checked={allSelected} onChange={onToggleAll} />
          Select all ({selectable.length})
        </label>
        <button className="load-more-button" type="button" disabled={busy || nothingSelected} onClick={() => onBulk('enable')}>
          Enable
        </button>
        <button className="load-more-button" type="button" disabled={busy || nothingSelected} onClick={() => onBulk('disable')}>
          Disable
        </button>
        <button className="load-more-button" type="button" disabled={busy || nothingSelected} onClick={() => onBulk('delete')}>
          Delete
        </button>
        <label className="catalog-check">
          <input type="checkbox" checked={hideDisabled} onChange={onToggleHideDisabled} />
          Hide disabled
        </label>
        <button className="load-more-button catalog-new-button" type="button" onClick={onNew}>
          New catalog
        </button>
      </div>

      <ul className="catalog-manager">
        {visible.map((catalog) => {
          const fullIndex = catalogs.findIndex((entry) => entry.id === catalog.id)
          const locked = lockedIds.includes(catalog.id)
          const typeLabel = catalog.id === 0
            ? 'Movies & series'
            : catalog.type === 'movie' ? 'Movies' : 'Series'
          return (
            <li
              className={`catalog-manager-row${catalog.enabled ? '' : ' is-disabled'}${catalog.id === activeId ? ' is-active' : ''}`}
              key={catalog.id}
              draggable
              onDragStart={(event) => event.dataTransfer.setData('text/plain', String(catalog.id))}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                const dragged = Number(event.dataTransfer.getData('text/plain'))
                if (Number.isInteger(dragged) && dragged !== catalog.id) onDrop(dragged, catalog.id)
              }}
            >
              <span className="catalog-drag" aria-hidden="true">⠿</span>
              {!locked && (
                <input
                  type="checkbox"
                  aria-label={`Select ${catalog.name}`}
                  checked={selectedIds.includes(catalog.id)}
                  onChange={() => onToggleSelected(catalog.id)}
                />
              )}
              <button className="catalog-manager-copy" type="button" onClick={() => onOpen(catalog)}>
                <strong>{catalog.name}</strong>
                <small>{typeLabel} · {catalog.itemCount} titles</small>
              </button>
              <span className="catalog-manager-actions">
                <button
                  type="button"
                  aria-pressed={catalog.enabled}
                  title={catalog.enabled ? 'Disable in Stremio' : 'Enable in Stremio'}
                  onClick={() => onSetEnabled(catalog, !catalog.enabled)}
                >
                  {catalog.enabled ? 'On' : 'Off'}
                </button>
                <button type="button" disabled={fullIndex <= 0} aria-label={`Move ${catalog.name} up`} onClick={() => onMove(catalog.id, -1)}>
                  ↑
                </button>
                <button type="button" disabled={fullIndex === catalogs.length - 1} aria-label={`Move ${catalog.name} down`} onClick={() => onMove(catalog.id, 1)}>
                  ↓
                </button>
                {!locked && (
                  <>
                    <button type="button" aria-label={`Edit ${catalog.name}`} onClick={() => onEdit(catalog)}>Edit</button>
                    <button type="button" onClick={() => onDelete(catalog)}>Delete</button>
                  </>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
