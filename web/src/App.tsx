import { useCallback, useEffect, useState } from 'react'
import { Configure } from './pages/Configure'
import { Catalog } from './pages/Catalog'
import { Calendar } from './pages/Calendar'
import { Dashboard } from './pages/Dashboard'
import { Search } from './pages/Search'

const CONFIGURE_PATH = '/configure'
const CALENDAR_PATH = '/calendar'
const CATALOG_PATH = '/catalog'
const SEARCH_PATH = '/search'

function currentLocation() {
  return {
    pathname: window.location.pathname,
    search: window.location.search,
  }
}

export default function App() {
  const [location, setLocation] = useState(currentLocation)

  const navigate = useCallback((path: string) => {
    const url = new URL(path, window.location.origin)
    const next = `${url.pathname}${url.search}`
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState({}, '', next)
    }
    setLocation({ pathname: url.pathname, search: url.search })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const onPopState = () => setLocation(currentLocation())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // The dashboard is the home page; /configure stays for addon setup.
  if (location.pathname === CONFIGURE_PATH) {
    return <Configure navigate={navigate} />
  }
  if (location.pathname === CALENDAR_PATH) {
    return <Calendar navigate={navigate} />
  }
  if (location.pathname === CATALOG_PATH) {
    return <Catalog navigate={navigate} />
  }
  if (location.pathname === SEARCH_PATH) {
    return <Search navigate={navigate} search={location.search} />
  }
  return <Dashboard navigate={navigate} />
}
