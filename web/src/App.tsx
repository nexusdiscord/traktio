import { useCallback, useEffect, useState } from 'react'
import { Configure } from './pages/Configure'
import { Catalog } from './pages/Catalog'
import { Calendar } from './pages/Calendar'
import { CompanyPage } from './pages/CompanyPage'
import { Dashboard } from './pages/Dashboard'
import { PersonPage } from './pages/PersonPage'
import { Search } from './pages/Search'
import { Stats } from './pages/Stats'
import { TitlePage } from './pages/TitlePage'
import { parseRoute } from './routes'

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
      window.history.pushState(
        { from: `${window.location.pathname}${window.location.search}` },
        '',
        next,
      )
    }
    setLocation({ pathname: url.pathname, search: url.search })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const back = useCallback(() => {
    if (window.history.state?.from) window.history.back()
    else navigate('/')
  }, [navigate])

  useEffect(() => {
    const onPopState = () => setLocation(currentLocation())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const route = parseRoute(location.pathname)

  if (route.kind === 'configure') return <Configure navigate={navigate} />
  if (route.kind === 'calendar') return <Calendar navigate={navigate} />
  if (route.kind === 'stats') return <Stats navigate={navigate} />
  if (route.kind === 'catalog') return <Catalog navigate={navigate} />
  if (route.kind === 'search') return <Search navigate={navigate} search={location.search} />
  if (route.kind === 'title') {
    return <TitlePage type={route.type} id={route.id} navigate={navigate} back={back} />
  }
  if (route.kind === 'person') {
    return <PersonPage id={route.id} search={location.search} navigate={navigate} back={back} />
  }
  if (route.kind === 'company') return <CompanyPage id={route.id} navigate={navigate} back={back} />
  return <Dashboard navigate={navigate} />
}
