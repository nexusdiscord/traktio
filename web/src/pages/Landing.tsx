import { useState, type FormEvent } from 'react'
import { api } from '../api'

interface LandingProps {
  navigate: (path: string) => void
}

export function Landing({ navigate }: LandingProps) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function createAccount() {
    setBusy(true)
    setError('')
    try {
      await api.createToken()
      navigate('/configure')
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
      await api.loginWithToken(token.trim())
      navigate('/configure')
    } catch (err) {
      setError(err instanceof Error && err.message.includes('401')
        ? 'Token tidak dikenali.'
        : err instanceof Error && err.name === 'UnauthorizedError'
          ? 'Token tidak dikenali.'
          : err instanceof Error
            ? err.message
            : 'Tidak dapat masuk dengan token ini.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page-shell landing-page">
      <header className="topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate('/') }}>
          <span className="brand-mark">t</span>
          <span>traktio</span>
        </a>
        <span className="topbar-note">Riwayat tontonanmu, tersimpan rapi.</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="status-dot" /> TEMAN NONTON STREMIO</span>
          <h1>Ingat lagi,<br /><em>terakhir nonton apa.</em></h1>
          <p>
            Lacak progres tontonan Stremio dan lanjutkan serial dari episode
            terakhir — dalam satu dashboard pribadi.
          </p>
          <button className="button button-primary button-large" onClick={createAccount} disabled={busy}>
            {busy ? 'Menyiapkan…' : 'Buat token gratis'}
            <span aria-hidden="true">↗</span>
          </button>
          <p className="privacy-note">Tanpa akun Trakt.tv. Riwayatmu tetap milikmu.</p>
        </div>

        <div className="preview-card" aria-label="Contoh progres tontonan">
          <div className="preview-heading">
            <div>
              <span className="card-kicker">LANJUT TONTON</span>
              <h2>Di mana kamu berhenti</h2>
            </div>
            <span className="live-pill">LIVE</span>
          </div>
          <div className="preview-item">
            <div className="poster poster-one"><span>SEVERANCE</span></div>
            <div className="preview-info">
              <span className="item-type">SERIAL · S02 E04</span>
              <strong>Severance</strong>
              <div className="progress-track"><span style={{ width: '64%' }} /></div>
              <span className="item-meta">64% selesai <span>·</span> 12 menit lalu</span>
            </div>
            <span className="play-mark" aria-hidden="true">▶</span>
          </div>
          <div className="preview-item">
            <div className="poster poster-two"><span>THE BEAR</span></div>
            <div className="preview-info">
              <span className="item-type">SERIAL · S03 E02</span>
              <strong>The Bear</strong>
              <div className="progress-track"><span style={{ width: '31%' }} /></div>
              <span className="item-meta">31% selesai <span>·</span> 1 jam lalu</span>
            </div>
            <span className="play-mark" aria-hidden="true">▶</span>
          </div>
          <div className="preview-footer"><span>●</span> Tersinkron dari Stremio</div>
        </div>
      </section>

      <section className="onboarding-row">
        <div className="onboarding-step"><span>01</span><div><strong>Buat token</strong><small>Satu klik, tanpa kata sandi.</small></div></div>
        <div className="step-connector" />
        <div className="onboarding-step"><span>02</span><div><strong>Pasang addon</strong><small>Tambahkan ke Stremio.</small></div></div>
        <div className="step-connector" />
        <div className="onboarding-step"><span>03</span><div><strong>Mulai menonton</strong><small>Progres tercatat otomatis.</small></div></div>
      </section>

      <section className="token-login">
        <div>
          <span className="card-kicker">SUDAH PUNYA TOKEN?</span>
          <h2>Masuk ke riwayatmu</h2>
          <p>Tempel token Traktio untuk membuka dashboard di perangkat ini.</p>
        </div>
        <form className="token-form" onSubmit={login}>
          <label className="sr-only" htmlFor="landing-token">Token Traktio</label>
          <input
            id="landing-token"
            type="password"
            autoComplete="off"
            placeholder="Tempel token di sini"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            required
          />
          <button className="button button-secondary" disabled={busy || !token.trim()}>
            {busy ? 'Memeriksa…' : 'Masuk'}
          </button>
        </form>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> dibuat untuk para penonton</span>
        <span>Data tontonan disimpan pribadi.</span>
      </footer>
    </main>
  )
}
