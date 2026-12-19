export interface TraktAutoSyncToggleProps {
  enabled: boolean
  disabled?: boolean
  onChange?: (enabled: boolean) => void
}

export function TraktAutoSyncToggle({
  enabled,
  disabled = false,
  onChange,
}: TraktAutoSyncToggleProps) {
  return (
    <label className="trakt-auto-sync">
      <input
        type="checkbox"
        role="switch"
        checked={enabled}
        disabled={disabled}
        aria-describedby="trakt-auto-sync-hint"
        onChange={(event) => onChange?.(event.currentTarget.checked)}
      />
      <span className="trakt-auto-sync-copy">
        <strong>Auto sync</strong>
        <small id="trakt-auto-sync-hint">
          {enabled
            ? 'Syncs your Trakt history automatically every 6 hours.'
            : 'Automatic sync is off. Use Sync now to sync manually.'}
        </small>
      </span>
    </label>
  )
}
