import { useEffect } from 'react'

export interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  busy?: boolean
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  busy = false,
  danger = true,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  return (
    <div
      className="catalog-modal-backdrop confirm-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div className="catalog-modal confirm-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="catalog-modal-head">
          <h3>{title}</h3>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose}>×</button>
        </div>
        <p className="confirm-dialog-message">{message}</p>
        <div className="catalog-create-actions confirm-dialog-actions">
          <button className="load-more-button" type="button" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </button>
          <button
            className={`load-more-button${danger ? ' confirm-dialog-danger' : ''}`}
            type="button"
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
