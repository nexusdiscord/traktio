import { useCallback, useEffect, useState } from 'react'
import { Configure } from './pages/Configure'
import { Landing } from './pages/Landing'

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname)

  const navigate = useCallback((path: string) => {
    if (path !== window.location.pathname) {
      window.history.pushState({}, '', path)
    }
    setPathname(path)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  if (pathname === '/configure') {
    return <Configure navigate={navigate} />
  }
  if (pathname === '/dashboard') {
    return (
      <main className="page-shell centered-state">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate('/') }}>
          <span className="brand-mark">t</span>
          <span>traktio</span>
        </a>
        <div className="configure-icon">✦</div>
        <h1>Dashboard segera hadir</h1>
        <p>Hubungkan addon dan mulai menonton. Riwayatmu akan muncul di sini.</p>
        <button className="button button-primary" onClick={() => navigate('/configure')}>Ke halaman pemasangan</button>
      </main>
    )
  }
  return <Landing navigate={navigate} />
}
