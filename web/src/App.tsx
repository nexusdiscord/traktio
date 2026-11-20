import { useCallback, useEffect, useState } from 'react'
import { Configure } from './pages/Configure'
import { Dashboard } from './pages/Dashboard'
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
    return <Dashboard navigate={navigate} />
  }
  return <Landing navigate={navigate} />
}
