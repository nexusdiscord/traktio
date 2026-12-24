import { useEffect, useState, type FormEvent } from 'react'
import { api, UnauthorizedError, type MdblistSettingsResponse, type TmdbSettingsResponse, type TraktStatusResponse } from '../api'
import { MainNav } from '../components/MainNav'
import { LoadingState } from '../components/LoadingState'
import { TraktAutoSyncToggle } from '../components/TraktAutoSyncToggle'
import { DangerZoneCard, ResetDataDialog, canConfirmReset } from '../components/ResetDataDialog'

interface ConfigureProps {
  navigate: (path: string) => void
}

export function Configure({ navigate }: ConfigureProps) {
  const [addonConfigured, setAddonConfigured] = useState(false)
  const [ownerPassword, setOwnerPassword] = useState('')
  const [installUrl, setInstallUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [traktStatus, setTraktStatus] = useState<TraktStatusResponse | null>(null)
  const [traktUnlocked, setTraktUnlocked] = useState(false)
  const [traktBusy, setTraktBusy] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [traktMessage, setTraktMessage] = useState('')
  const [traktError, setTraktError] = useState('')
  const [autoSyncBusy, setAutoSyncBusy] = useState(false)
  const [tmdbStatus, setTmdbStatus] = useState<TmdbSettingsResponse | null>(null)
  const [tmdbKey, setTmdbKey] = useState('')
  const [tmdbBusy, setTmdbBusy] = useState(false)
  const [tmdbMessage, setTmdbMessage] = useState('')
  const [tmdbError, setTmdbError] = useState('')
  const [mdblistStatus, setMdblistStatus] = useState<MdblistSettingsResponse | null>(null)
  const [mdblistKey, setMdblistKey] = useState('')
  const [mdblistBusy, setMdblistBusy] = useState(false)
  const [mdblistMessage, setMdblistMessage] = useState('')
  const [mdblistError, setMdblistError] = useState('')
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [resetPhrase, setResetPhrase] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [resetError, setResetError] = useState('')

  useEffect(() => {
    let active = true
    const callbackResult = new URLSearchParams(window.location.search).get('trakt')
    if (callbackResult === 'connected') setTraktMessage('Trakt account connected.')
    else if (callbackResult === 'denied') setTraktError('Trakt authorization was cancelled.')
    else if (callbackResult === 'state-error') setTraktError('The Trakt authorization session expired. Please connect again.')
    else if (callbackResult === 'error') setTraktError('Could not connect your Trakt account. Please try again.')
    if (callbackResult) window.history.replaceState({}, '', '/configure')

    api.getSession()
      .then(async (session) => {
        if (!active) return
        setAddonConfigured(session.addonConfigured)
        const unlocked = session.ownerUnlocked
        setTraktUnlocked(unlocked)
        if (unlocked) {
          const [trakt, tmdb, mdblist, install] = await Promise.all([
            api.getTraktStatus(),
            api.getTmdbSettings(),
            api.getMdblistSettings(),
            api.getInstallUrl(),
          ])
          if (!active) return
          setTraktStatus(trakt)
          setTmdbStatus(tmdb)
          setMdblistStatus(mdblist)
          if (install.installUrl) setInstallUrl(install.installUrl)
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load add-on setup.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function generateInstallUrl() {
    setBusy(true)
    setError('')
    try {
      const result = await api.generateInstallUrl()
      setInstallUrl(result.installUrl)
      setAddonConfigured(true)
      setTraktUnlocked(true)
      const [trakt, tmdb, mdblist] = await Promise.all([
        api.getTraktStatus(),
        api.getTmdbSettings(),
        api.getMdblistSettings(),
      ])
      setTraktStatus(trakt)
      setTmdbStatus(tmdb)
      setMdblistStatus(mdblist)
    } catch (err) {
      setError(err instanceof UnauthorizedError
        ? 'Incorrect owner password.'
        : err instanceof Error ? err.message : 'Unable to generate the install link.')
    } finally {
      setBusy(false)
    }
  }

  async function unlockSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTraktBusy(true)
    setTraktError('')
    try {
      await api.unlock(ownerPassword)
      setOwnerPassword('')
      setTraktUnlocked(true)
      const [trakt, tmdb, mdblist, install] = await Promise.all([
        api.getTraktStatus(),
        api.getTmdbSettings(),
        api.getMdblistSettings(),
        api.getInstallUrl(),
      ])
      setTraktStatus(trakt)
      setTmdbStatus(tmdb)
      setMdblistStatus(mdblist)
      if (install.installUrl) setInstallUrl(install.installUrl)
    } catch (err) {
      setTraktError(err instanceof Error && err.message.toLowerCase().includes('invalid')
        ? 'Incorrect owner password.'
        : err instanceof Error ? err.message : 'Unable to unlock settings.')
    } finally {
      setTraktBusy(false)
    }
  }

  async function logout() {
    setLoggingOut(true)
    try {
      await api.logout()
      window.location.assign('/')
    } catch {
      setLoggingOut(false)
    }
  }

  async function syncTrakt() {
    setTraktBusy(true)
    setTraktError('')
    setTraktMessage('')
    try {
      const { result } = await api.syncTrakt()
      setTraktMessage(`Sync complete: ${result.imported} imported, ${result.updated} updated, ${result.unchanged} unchanged, ${result.skipped} skipped.`)
      setTraktStatus(await api.getTraktStatus())
    } catch (err) {
      setTraktError(err instanceof Error ? err.message : 'Trakt sync failed.')
    } finally {
      setTraktBusy(false)
    }
  }

  async function setAutoSync(enabled: boolean) {
    setAutoSyncBusy(true)
    setTraktError('')
    setTraktMessage('')
    try {
      const result = await api.setTraktAutoSync(enabled)
      setTraktStatus((status) => status ? { ...status, autoSyncEnabled: result.autoSyncEnabled } : status)
      setTraktMessage(result.autoSyncEnabled
        ? 'Auto sync enabled. Trakt will sync automatically every 6 hours.'
        : 'Auto sync disabled. Use Sync now to sync manually.')
    } catch (err) {
      setTraktError(err instanceof Error ? err.message : 'Unable to update auto sync.')
    } finally {
      setAutoSyncBusy(false)
    }
  }

  async function disconnectTrakt() {
    setTraktBusy(true)
    setTraktError('')
    setTraktMessage('')
    try {
      await api.disconnectTrakt()
      setTraktStatus((status) => status ? { ...status, connected: false, username: null } : status)
      setTraktMessage('Trakt account disconnected.')
    } catch (err) {
      setTraktError(err instanceof Error ? err.message : 'Unable to disconnect Trakt.')
    } finally {
      setTraktBusy(false)
    }
  }

  async function saveTmdbKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTmdbBusy(true)
    setTmdbError('')
    setTmdbMessage('')
    try {
      const status = await api.saveTmdbKey(tmdbKey)
      setTmdbStatus(status)
      setTmdbKey('')
      setTmdbMessage('TMDB API key saved. Ratings will refresh as metadata loads.')
    } catch (err) {
      setTmdbError(err instanceof Error ? err.message : 'Unable to save the TMDB API key.')
    } finally {
      setTmdbBusy(false)
    }
  }

  async function removeTmdbKey() {
    setTmdbBusy(true)
    setTmdbError('')
    setTmdbMessage('')
    try {
      const status = await api.removeTmdbKey()
      setTmdbStatus(status)
      setTmdbMessage('Stored TMDB API key removed.')
    } catch (err) {
      setTmdbError(err instanceof Error ? err.message : 'Unable to remove the TMDB API key.')
    } finally {
      setTmdbBusy(false)
    }
  }

  async function saveMdblistKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMdblistBusy(true)
    setMdblistError('')
    setMdblistMessage('')
    try {
      const status = await api.saveMdblistKey(mdblistKey)
      setMdblistStatus(status)
      setMdblistKey('')
      setMdblistMessage('MDBList API key saved. Scores will refresh as metadata loads.')
    } catch (err) {
      setMdblistError(err instanceof Error ? err.message : 'Unable to save the MDBList API key.')
    } finally {
      setMdblistBusy(false)
    }
  }

  async function removeMdblistKey() {
    setMdblistBusy(true)
    setMdblistError('')
    setMdblistMessage('')
    try {
      const status = await api.removeMdblistKey()
      setMdblistStatus(status)
      setMdblistMessage('Stored MDBList API key removed.')
    } catch (err) {
      setMdblistError(err instanceof Error ? err.message : 'Unable to remove the MDBList API key.')
    } finally {
      setMdblistBusy(false)
    }
  }

  function openResetDialog() {
    setResetPhrase('')
    setResetError('')
    setResetDialogOpen(true)
  }

  function closeResetDialog() {
    if (!resetBusy) setResetDialogOpen(false)
  }

  async function resetAllData() {
    if (resetBusy || !canConfirmReset(resetPhrase)) return
    setResetBusy(true)
    setResetError('')
    try {
      await api.resetAllData(resetPhrase)
      window.location.assign('/configure')
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to reset Traktio.')
      setResetBusy(false)
    }
  }

  async function copyInstallUrl() {
    if (!installUrl) return
    try {
      await navigator.clipboard.writeText(installUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('Could not copy the URL. Select it and copy it manually.')
    }
  }

  if (loading) {
    return (
      <main className="page-shell dashboard-page configure-page">
        <header className="topbar dashboard-topbar">
          <MainNav navigate={navigate} active="settings" />
        </header>
        <LoadingState label="Loading setup…" />
      </main>
    )
  }

  const stremioUrl = installUrl.replace(/^https?:\/\//, 'stremio://')
  const webStremioUrl = `https://web.stremio.com/#/addons?addon=${encodeURIComponent(installUrl)}`

  return (
    <main className="page-shell dashboard-page configure-page">
      <header className="topbar dashboard-topbar">
        <MainNav navigate={navigate} active="settings" />
      </header>
      <section className="configure-success">
        <div className="success-heading">
          <h1>Settings</h1>
          <p>Enter your owner password once to unlock the add-on, sync, and rating settings.</p>
        </div>

        {!traktUnlocked && (
          <section className="settings-card" aria-labelledby="access-heading">
            <h2 id="access-heading">Owner access</h2>
            <form className="stacked-form" onSubmit={unlockSettings}>
              <label htmlFor="owner-password">Owner password</label>
              <input
                id="owner-password"
                type="password"
                autoComplete="current-password"
                value={ownerPassword}
                onChange={(event) => setOwnerPassword(event.target.value)}
                required
              />
              <button className="button button-primary" disabled={traktBusy || !ownerPassword}>
                {traktBusy ? 'Checking…' : 'Unlock settings'}
              </button>
            </form>
            {traktError && <p className="form-error" role="alert">{traktError}</p>}
          </section>
        )}

        {traktUnlocked && (<>
        <section className="settings-card" aria-labelledby="stremio-heading">
          <h2 id="stremio-heading">Stremio add-on</h2>

          {addonConfigured && !installUrl && (
            <p className="form-error" role="status">
              Regenerating the token disables the previous link. Reinstall the add-on on every device after rotation.
            </p>
          )}

          <div className="trakt-actions">
            <button
              className="button button-primary"
              type="button"
              onClick={() => void generateInstallUrl()}
              disabled={busy}
            >
              {busy ? 'Generating link…' : installUrl ? 'Regenerate add-on link' : 'Generate add-on link'}
              <span aria-hidden="true">↗</span>
            </button>
          </div>

          {installUrl && (
            <div className="install-panel">
              <label htmlFor="install-url">Private add-on install URL</label>
              <div className="install-url-row">
                <input
                  id="install-url"
                  value={installUrl}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                  aria-label="Private add-on install URL"
                />
                <button className="button button-secondary" onClick={copyInstallUrl} aria-label="Copy add-on URL">
                  {copied ? 'Copied ✓' : 'Copy'}
                </button>
              </div>
              <div className="install-actions">
                <a className="button button-primary" href={stremioUrl}>Install in Stremio <span aria-hidden="true">↗</span></a>
                <a className="text-link" href={webStremioUrl} target="_blank" rel="noreferrer">Open Stremio Web</a>
              </div>
              <p className="muted">Keep this URL private. Anyone with it can add activity to your tracking history.</p>
            </div>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}
        </section>

        <section className="settings-card" aria-labelledby="trakt-heading">
          <h2 id="trakt-heading">Trakt.tv sync</h2>

          {traktStatus && !traktStatus.available ? (
            <div className="trakt-setup-help">
              <p>Set <code>TRAKT_CLIENT_ID</code> in your <code>.env</code> file, then restart Traktio.</p>
              <p><a className="text-link" href="https://developer.trakt.tv/docs/create-an-app" target="_blank" rel="noreferrer">Create a Trakt API app</a></p>
              <label htmlFor="trakt-callback-url">Register this callback URL in your Trakt API app</label>
              <input id="trakt-callback-url" value={traktStatus.callbackUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
            </div>
          ) : traktStatus ? (
            <div className="trakt-account-status">
              <p className="trakt-connection-line">
                <span className={`status-dot${traktStatus.connected ? '' : ' status-dot-off'}`} />
                {traktStatus.connected ? `Connected as ${traktStatus.username}` : 'Trakt is not connected'}
              </p>
              {traktStatus.connected && traktStatus.lastSyncedAt && (
                <p className="muted">Last synced {new Date(traktStatus.lastSyncedAt).toLocaleString('en-US')}</p>
              )}
              {traktStatus.connected && !traktStatus.lastSyncedAt && (
                <p className="muted">The first sync is running in the background.</p>
              )}
              {!traktStatus.connected && (
                <div className="trakt-setup-help">
                  <p>Register this callback URL in your Trakt API app before connecting.</p>
                  <p><a className="text-link" href="https://developer.trakt.tv/docs/create-an-app" target="_blank" rel="noreferrer">Create a Trakt API app</a></p>
                  <input aria-label="Trakt OAuth callback URL" value={traktStatus.callbackUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
                </div>
              )}
              {traktStatus.connected && (
                <TraktAutoSyncToggle
                  enabled={traktStatus.autoSyncEnabled}
                  disabled={autoSyncBusy || traktBusy}
                  onChange={setAutoSync}
                />
              )}
              {traktStatus.lastError && <p className="form-error" role="status">Last sync failed: {traktStatus.lastError}</p>}
              <div className="trakt-actions">
                <a className="button button-primary" href="/api/trakt/connect">
                  {traktStatus.connected ? 'Reconnect Trakt account' : 'Connect Trakt account'}
                </a>
                {traktStatus.connected && (
                  <>
                    <button className="button button-secondary" type="button" onClick={syncTrakt} disabled={traktBusy}>
                      {traktBusy ? 'Syncing…' : 'Sync now'}
                    </button>
                    <button className="text-button trakt-disconnect" type="button" onClick={disconnectTrakt} disabled={traktBusy}>
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : <p className="muted">Loading Trakt status…</p>}
          {traktMessage && <p className="trakt-message" role="status">{traktMessage}</p>}
          {traktError && <p className="form-error" role="alert">{traktError}</p>}
        </section>

        <section className="settings-card" aria-labelledby="ratings-heading">
          <h2 id="ratings-heading">Ratings</h2>

          <div className="settings-subsection">
            {tmdbStatus ? (
            <div className="tmdb-account-status">
              <p className="trakt-connection-line">
                <span className={`status-dot${tmdbStatus.configured ? '' : ' status-dot-off'}`} />
                {tmdbStatus.source === 'settings' && 'TMDB API key saved'}
                {tmdbStatus.source === 'environment' && 'Using TMDB_API_KEY from environment'}
                {!tmdbStatus.configured && 'TMDB is not configured'}
              </p>
              <p className="muted">
                {tmdbStatus.configured
                  ? 'Ratings appear for titles and episodes as metadata is refreshed.'
                  : 'Create a TMDB API key and paste it below to enable ratings.'}
              </p>
              <form className="stacked-form tmdb-key-form" onSubmit={saveTmdbKey}>
                <label htmlFor="tmdb-api-key">TMDB API key (v3)</label>
                <input
                  id="tmdb-api-key"
                  type="password"
                  autoComplete="off"
                  value={tmdbKey}
                  onChange={(event) => setTmdbKey(event.target.value)}
                  placeholder={tmdbStatus.source === 'settings' ? 'Enter a replacement key' : 'Enter your TMDB API key'}
                />
                <div className="trakt-actions">
                  <button className="button button-primary" disabled={tmdbBusy || !tmdbKey.trim()}>
                    {tmdbBusy ? 'Saving…' : tmdbStatus.source === 'settings' ? 'Replace key' : 'Save key'}
                  </button>
                  {tmdbStatus.source === 'settings' && (
                    <button className="text-button trakt-disconnect" type="button" onClick={removeTmdbKey} disabled={tmdbBusy}>
                      Remove saved key
                    </button>
                  )}
                  <a className="text-link" href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">
                    Get a TMDB API key
                  </a>
                </div>
              </form>
            </div>
          ) : <p className="muted">Loading TMDB settings…</p>}
          {tmdbMessage && <p className="trakt-message" role="status">{tmdbMessage}</p>}
          {tmdbError && <p className="form-error" role="alert">{tmdbError}</p>}
          </div>

          <div className="settings-subsection">
            {mdblistStatus ? (
            <div className="tmdb-account-status">
              <p className="trakt-connection-line">
                <span className={`status-dot${mdblistStatus.configured ? '' : ' status-dot-off'}`} />
                {mdblistStatus.source === 'settings' && 'MDBList API key saved'}
                {mdblistStatus.source === 'environment' && 'Using MDBLIST_API_KEY from environment'}
                {!mdblistStatus.configured && 'MDBList is not configured'}
              </p>
              <p className="muted">
                {mdblistStatus.configured
                  ? 'Aggregated scores appear in title details as metadata is refreshed.'
                  : 'Create an MDBList API key and paste it below to enable aggregated scores.'}
              </p>
              <form className="stacked-form tmdb-key-form" onSubmit={saveMdblistKey}>
                <label htmlFor="mdblist-api-key">MDBList API key</label>
                <input
                  id="mdblist-api-key"
                  type="password"
                  autoComplete="off"
                  value={mdblistKey}
                  onChange={(event) => setMdblistKey(event.target.value)}
                  placeholder={mdblistStatus.source === 'settings' ? 'Enter a replacement key' : 'Enter your MDBList API key'}
                />
                <div className="trakt-actions">
                  <button className="button button-primary" disabled={mdblistBusy || !mdblistKey.trim()}>
                    {mdblistBusy ? 'Saving…' : mdblistStatus.source === 'settings' ? 'Replace key' : 'Save key'}
                  </button>
                  {mdblistStatus.source === 'settings' && (
                    <button className="text-button trakt-disconnect" type="button" onClick={removeMdblistKey} disabled={mdblistBusy}>
                      Remove saved key
                    </button>
                  )}
                  <a className="text-link" href="https://mdblist.com/preferences/#api" target="_blank" rel="noreferrer">
                    Get an MDBList API key
                  </a>
                </div>
              </form>
            </div>
          ) : <p className="muted">Loading MDBList settings…</p>}
          {mdblistMessage && <p className="trakt-message" role="status">{mdblistMessage}</p>}
          {mdblistError && <p className="form-error" role="alert">{mdblistError}</p>}
          </div>
        </section>

        <DangerZoneCard onReset={openResetDialog} />
        </>)}
        {traktUnlocked && (
          <div className="configure-account-actions">
            <button className="text-button configure-logout" type="button" onClick={() => void logout()} disabled={loggingOut}>
              {loggingOut ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        )}
      </section>
      {resetDialogOpen && (
        <ResetDataDialog
          phrase={resetPhrase}
          busy={resetBusy}
          error={resetError}
          onPhraseChange={setResetPhrase}
          onConfirm={() => void resetAllData()}
          onClose={closeResetDialog}
        />
      )}
      <footer className="site-footer"><span>Traktio tracking settings</span><span>Keep your owner password private.</span></footer>
    </main>
  )
}
