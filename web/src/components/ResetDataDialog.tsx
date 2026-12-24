import { useEffect, type FormEvent } from 'react'

export const RESET_CONFIRM_PHRASE = 'RESET ALL DATA'

export function canConfirmReset(phrase: string): boolean {
  return phrase === RESET_CONFIRM_PHRASE
}

export function DangerZoneCard({ onReset }: { onReset: () => void }) {
  return (
    <section className="settings-card danger-zone" aria-labelledby="danger-zone-heading">
      <h2 id="danger-zone-heading">Danger zone</h2>
      <p>
        Reset Traktio to a fresh install. This permanently deletes all watch history, progress, library,
        watchlist, followed series, custom catalogs, stored API keys, and the Trakt connection. Old add-on
        links stop working. Environment settings are kept.
      </p>
      <div className="trakt-actions">
        <button className="button button-danger" type="button" onClick={onReset}>
          Reset all data
        </button>
      </div>
    </section>
  )
}

export interface ResetDataDialogProps {
  phrase: string
  busy?: boolean
  error?: string
  onPhraseChange: (value: string) => void
  onConfirm: () => void
  onClose: () => void
}

export function ResetDataDialog({
  phrase,
  busy = false,
  error = '',
  onPhraseChange,
  onConfirm,
  onClose,
}: ResetDataDialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const matches = canConfirmReset(phrase)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && matches) onConfirm()
  }

  return (
    <div
      className="catalog-modal-backdrop confirm-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div className="catalog-modal confirm-dialog" role="dialog" aria-modal="true" aria-label="Reset all data?">
        <div className="catalog-modal-head">
          <h3>Reset all data?</h3>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose}>×</button>
        </div>
        <p className="confirm-dialog-message">
          This permanently deletes all watch history, progress, library, watchlist, followed series, custom
          catalogs, stored API keys, and the Trakt connection. Old add-on links stop working. This cannot be
          undone.
        </p>
        <form className="reset-dialog-form" onSubmit={handleSubmit}>
          <label htmlFor="reset-confirmation">{`Type ${RESET_CONFIRM_PHRASE} to confirm`}</label>
          <input
            id="reset-confirmation"
            type="text"
            value={phrase}
            onChange={(event) => onPhraseChange(event.target.value)}
            disabled={busy}
            autoComplete="off"
            autoFocus
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="catalog-create-actions confirm-dialog-actions">
            <button className="load-more-button" type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              className="load-more-button confirm-dialog-danger"
              type="submit"
              disabled={busy || !matches}
            >
              {busy ? 'Resetting…' : 'Reset all data'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
