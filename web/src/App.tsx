import { useCallback, useEffect, useState } from 'react'
import { ToastHost } from './components/ToastHost'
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

  let page
  if (route.kind === 'configure') page = <Configure navigate={navigate} />
  else if (route.kind === 'calendar') page = <Calendar navigate={navigate} />
  else if (route.kind === 'stats') page = <Stats navigate={navigate} />
  else if (route.kind === 'catalog') page = <Catalog navigate={navigate} />
  else if (route.kind === 'search') page = <Search navigate={navigate} search={location.search} />
  else if (route.kind === 'title') {
    page = <TitlePage type={route.type} id={route.id} navigate={navigate} back={back} />
  } else if (route.kind === 'person') {
    page = <PersonPage id={route.id} search={location.search} navigate={navigate} back={back} />
  } else if (route.kind === 'company') page = <CompanyPage id={route.id} navigate={navigate} back={back} />
  else page = <Dashboard navigate={navigate} />

  return (
    <>
      {page}
      <ToastHost />
    </>
  )
}
