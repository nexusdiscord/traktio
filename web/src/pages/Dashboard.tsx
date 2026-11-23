import { useEffect, useState } from 'react'
import { api, UnauthorizedError, type HistoryItem, type MeResponse } from '../api'
import { continueEmptyState, formatDayLabel, groupHistoryByDay } from '../dashboard'
import { EpisodeList } from '../components/EpisodeList'
import { MediaCard } from '../components/MediaCard'

interface DashboardProps {
  navigate: (path: string) => void
}

export function Dashboard({ navigate }: DashboardProps) {
  const [continueItems, setContinueItems] = useState<HistoryItem[]>([])
  const [recentItems, setRecentItems] = useState<HistoryItem[]>([])
  const [today, setToday] = useState('')
  const [me, setMe] = useState<MeResponse | null>(null)
  const [selected, setSelected] = useState<HistoryItem | null>(null)
  const [revealedToken, setRevealedToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = async (initial = false) => {
      if (initial) setLoading(true)
      else setRefreshing(true)
      try {
        const [continuing, recent, profile] = await Promise.all([
          api.getHistory('continue'),
          api.getHistory('recent'),
          api.getMe(),
        ])
        if (!active) return
        setContinueItems(continuing.items)
        setRecentItems(recent.items)
        setToday(continuing.today)
        setMe(profile)
        setError('')
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          navigate('/configure')
        } else if (active) {
          setError(err instanceof Error ? err.message : 'Riwayat tidak dapat dimuat.')
        }
      } finally {
        if (active) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }
    void load(true)
    const interval = window.setInterval(() => { void load() }, 15_000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [navigate])

  async function revealToken() {
    try {
      setRevealedToken((await api.revealToken()).token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token tidak dapat ditampilkan.')
    }
  }

  async function logout() {
    try {
      await api.logout()
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tidak dapat keluar.')
    }
  }

  const recentGroups = groupHistoryByDay(recentItems)
  const continueState = continueEmptyState(loading, continueItems.length, recentItems.length)

  return (
    <main className="page-shell dashboard-page">
      <header className="topbar dashboard-topbar">
        <a className="brand" href="/dashboard" onClick={(event) => { event.preventDefault(); navigate('/dashboard') }}>
          <span className="brand-mark">t</span><span>traktio</span>
        </a>
        <div className="dashboard-actions">
          <span className="profile-chip"><span className="status-dot" /> {me?.tokenPreview ?? 'Sesi aktif'}</span>
          <button className="text-button" onClick={revealToken}>Tampilkan token</button>
          <button className="text-button text-button-muted" onClick={logout}>Keluar</button>
        </div>
      </header>

      {revealedToken && (
        <div className="token-reveal-banner">
          <div><strong>Token Traktio</strong><code>{revealedToken}</code></div>
          <button className="text-button" onClick={() => setRevealedToken('')}>Sembunyikan</button>
        </div>
      )}
      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <section className="dashboard-heading">
        <div>
          <span className="eyebrow"><span className="status-dot" /> RUANG TONTON PRIBADI</span>
          <h1>Riwayat tontonan</h1>
          <p>Semua progresmu, kembali tepat di tempat kamu berhenti.</p>
        </div>
        <a className="button button-secondary" href="/configure" onClick={(event) => { event.preventDefault(); navigate('/configure') }}>
          Pengaturan addon
        </a>
      </section>

      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <span className="card-kicker">LANJUTKAN CERITANYA</span>
            <h2>Lanjut Tonton</h2>
          </div>
          <span className="section-count">{continueItems.length} judul</span>
        </div>

        {continueState === 'loading' ? (
          <div className="dashboard-loading"><div className="spinner" /><span>Memuat riwayat…</span></div>
        ) : continueState === 'no-history' ? (
          <div className="empty-state">
            <span className="empty-icon">▷</span>
            <h3>Belum ada tontonan tercatat</h3>
            <p>Pasang addon di Stremio lalu putar sesuatu. Progresmu akan muncul di sini.</p>
            <button className="button button-primary" onClick={() => navigate('/configure')}>Cara memasang addon</button>
          </div>
        ) : continueState === 'nothing-to-continue' ? (
          <div className="empty-state">
            <span className="empty-icon">✓</span>
            <h3>Tidak ada yang perlu dilanjutkan</h3>
            <p>Semua tontonanmu sudah selesai atau belum melewati batas lanjut tonton.</p>
            <button className="button button-secondary" onClick={() => navigate('/configure')}>Pengaturan addon</button>
          </div>
        ) : (
          <div className="media-grid">
            {continueItems.map((item) => (
              <MediaCard
                key={`${item.type}-${item.metaId}`}
                item={item}
                onClick={item.type === 'series' ? () => setSelected(item) : undefined}
              />
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-section recent-section">
        <div className="section-heading">
          <div>
            <span className="card-kicker">JEJAK TERAKHIR</span>
            <h2>Terakhir Ditonton</h2>
          </div>
          <span className="refresh-state">{refreshing ? 'Memperbarui…' : 'Pembaruan otomatis · 15 dtk'}</span>
        </div>

        {!loading && recentGroups.length === 0 ? (
          <div className="recent-empty">Belum ada aktivitas menonton.</div>
        ) : (
          <div className="recent-groups">
            {recentGroups.map((group) => (
              <section className="recent-group" key={group.day}>
                <h3>{formatDayLabel(group.day, today)}</h3>
                <div className="recent-list">
                  {group.items.map((item) => (
                    <button
                      className="recent-row"
                      key={`${item.type}-${item.metaId}`}
                      onClick={item.type === 'series' ? () => setSelected(item) : undefined}
                      disabled={item.type !== 'series'}
                    >
                      <span className="recent-poster">
                        {item.poster ? <img src={item.poster} alt="" loading="lazy" /> : item.name.slice(0, 1)}
                      </span>
                      <span className="recent-copy">
                        <strong>{item.name}</strong>
                        <small>
                          {item.type === 'series' && item.season !== null && item.episode !== null
                            ? `S${item.season} E${item.episode}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                            : 'Film'}
                        </small>
                      </span>
                      <span className="recent-status">{item.state === 'watched' ? 'Selesai' : 'Berjalan'}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> riwayat tontonan pribadi</span>
        <span>{me ? `Token ${me.tokenPreview}` : 'Tersinkron dari Stremio'}</span>
      </footer>

      {selected && (
        <EpisodeList
          type={selected.type}
          id={selected.metaId}
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  )
}
