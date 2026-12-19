import { useCallback, useEffect, useState } from 'react'
import { Configure } from './pages/Configure'
import { Catalog } from './pages/Catalog'
import { Calendar } from './pages/Calendar'
import { Dashboard } from './pages/Dashboard'

const CONFIGURE_PATH = '/configure'
const CALENDAR_PATH = '/calendar'
const CATALOG_PATH = '/catalog'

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

  // The dashboard is the home page; /configure stays for addon setup.
  if (pathname === CONFIGURE_PATH) {
    return <Configure navigate={navigate} />
  }
  if (pathname === CALENDAR_PATH) {
    return <Calendar navigate={navigate} />
  }
  if (pathname === CATALOG_PATH) {
    return <Catalog navigate={navigate} />
  }
  return <Dashboard navigate={navigate} />
}
