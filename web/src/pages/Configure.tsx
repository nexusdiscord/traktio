import { useEffect, useState, type FormEvent } from 'react'
import { api, UnauthorizedError, type MeResponse } from '../api'
import { tokenRevealAction } from '../tokenVisibility'

interface ConfigureProps {
  navigate: (path: string) => void
}

export function Configure({ navigate }: ConfigureProps) {
  const [me, setMe] = useState<MeResponse | null>(null)
  const [tokenInput, setTokenInput] = useState('')
  const [revealedToken, setRevealedToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    api.getMe()
      .then((value) => { if (active) setMe(value) })
      .catch((err: unknown) => {
        if (active && !(err instanceof UnauthorizedError)) {
          setError(err instanceof Error ? err.message : 'Tidak dapat memuat konfigurasi.')
        }
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function createToken() {
    setBusy(true)
    setError('')
    try {
      await api.createToken()
      setMe(await api.getMe())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token tidak dapat dibuat.')
    } finally {
      setBusy(false)
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.loginWithToken(tokenInput.trim())
      setMe(await api.getMe())
      setTokenInput('')
    } catch (err) {
      setError(err instanceof UnauthorizedError ? 'Token tidak dikenali.' :
        err instanceof Error ? err.message : 'Tidak dapat masuk dengan token ini.')
    } finally {
      setBusy(false)
    }
  }

  async function reveal() {
    setBusy(true)
    setError('')
    try {
      setRevealedToken((await api.revealToken()).token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token tidak dapat ditampilkan.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleReveal() {
    if (tokenRevealAction(revealedToken) === 'hide') {
      setRevealedToken('')
      return
    }
    await reveal()
  }

  async function copyInstallUrl() {
    if (!me) return
    try {
      await navigator.clipboard.writeText(me.installUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('Tidak dapat menyalin otomatis. Pilih URL lalu salin.')
    }
  }

  if (loading) {
    return <main className="page-shell centered-state"><div className="spinner" /><p>Memuat konfigurasi…</p></main>
  }

  if (!me) {
    return (
      <main className="page-shell configure-page">
        <Header navigate={navigate} />
        <section className="configure-card">
          <div className="configure-icon">✦</div>
          <span className="card-kicker">MULAI DENGAN TRAKTIO</span>
          <h1>Siapkan addon-mu</h1>
          <p>Buat token pribadi untuk menghubungkan Stremio dengan dashboard ini.</p>
          <button className="button button-primary button-large full-width" onClick={createToken} disabled={busy}>
            {busy ? 'Menyiapkan…' : 'Buat token baru'}
            <span aria-hidden="true">↗</span>
          </button>
          <div className="divider"><span>atau gunakan token yang ada</span></div>
          <form className="stacked-form" onSubmit={login}>
            <label htmlFor="configure-token">Token Traktio</label>
            <input
              id="configure-token"
              type="password"
              autoComplete="off"
              placeholder="Tempel token di sini"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              required
            />
            <button className="button button-secondary full-width" disabled={busy || !tokenInput.trim()}>
              Masuk dengan token
            </button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
        </section>
        <footer className="site-footer"><span>Token ini hanya menghubungkan perangkatmu.</span></footer>
      </main>
    )
  }

  const stremioUrl = me.installUrl.replace(/^https?:\/\//, 'stremio://')
  const webStremioUrl = `https://web.stremio.com/#/addons?addon=${encodeURIComponent(me.installUrl)}`

  return (
    <main className="page-shell configure-page">
      <Header navigate={navigate} />
      <section className="configure-success">
        <div className="success-heading">
          <div>
            <span className="eyebrow"><span className="status-dot" /> TOKEN SIAP</span>
            <h1>Hubungkan ke Stremio</h1>
            <p>Pasang addon ini. Tontonan berikutnya akan mulai tercatat otomatis.</p>
          </div>
          <span className="success-check">✓</span>
        </div>

        <div className="install-panel">
          <label htmlFor="install-url">URL addon pribadimu</label>
          <div className="install-url-row">
            <input id="install-url" value={me.installUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
            <button className="button button-secondary" onClick={copyInstallUrl} aria-label="Salin URL addon">
              {copied ? 'Tersalin ✓' : 'Salin'}
            </button>
          </div>
          <div className="install-actions">
            <a className="button button-primary" href={stremioUrl}>Pasang di Stremio <span aria-hidden="true">↗</span></a>
            <a className="text-link" href={webStremioUrl} target="_blank" rel="noreferrer">Buka Stremio Web</a>
          </div>
        </div>

        <div className="steps-list">
          <div><span>1</span><p><strong>Pasang addon</strong><br />Klik tombol pasang, lalu konfirmasi di Stremio.</p></div>
          <div><span>2</span><p><strong>Tonton seperti biasa</strong><br />Progres tontonan baru akan tersimpan otomatis.</p></div>
          <div><span>3</span><p><strong>Lihat riwayatmu</strong><br />Buka dashboard kapan saja untuk lanjut menonton.</p></div>
        </div>

        <div className="configure-bottom">
          <button className="text-button" onClick={toggleReveal} disabled={busy}>
            {tokenRevealAction(revealedToken) === 'hide'
              ? 'Sembunyikan token'
              : 'Tampilkan token untuk perangkat lain'}
          </button>
          {revealedToken && <code className="revealed-token">{revealedToken}</code>}
          <button className="button button-secondary" onClick={() => navigate('/dashboard')}>Buka dashboard</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
      <footer className="site-footer"><span>Traktio tidak terhubung dengan Trakt.tv.</span><span>Token bersifat pribadi.</span></footer>
    </main>
  )
}

function Header({ navigate }: ConfigureProps) {
  return (
    <header className="topbar">
      <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate('/') }}>
        <span className="brand-mark">t</span>
        <span>traktio</span>
      </a>
      <a className="text-link" href="/" onClick={(event) => { event.preventDefault(); navigate('/') }}>Kembali</a>
    </header>
  )
}
