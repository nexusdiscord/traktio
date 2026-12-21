import { HeaderSearch } from './HeaderSearch'

export type MainNavKey = 'dashboard' | 'catalog' | 'calendar' | 'stats' | 'settings'

const MAIN_NAV_ITEMS: Array<{ key: MainNavKey; label: string; path: string }> = [
  { key: 'dashboard', label: 'Dashboard', path: '/' },
  { key: 'catalog', label: 'Catalogs', path: '/catalog' },
  { key: 'calendar', label: 'Calendar', path: '/calendar' },
  { key: 'stats', label: 'Stats', path: '/stats' },
]

interface MainNavProps {
  navigate?: (path: string) => void
  active?: MainNavKey
  searchQuery?: string
}

export function MainNav({ navigate, active, searchQuery }: MainNavProps) {
  const open = (event: { preventDefault: () => void }, path: string) => {
    if (!navigate) return
    event.preventDefault()
    navigate(path)
  }

  return (
    <nav className="main-nav" aria-label="Main navigation">
      <a
        className="brand main-nav-brand"
        href="/"
        onClick={(event) => open(event, '/')}
      >
        <span>traktio</span>
      </a>
      {MAIN_NAV_ITEMS.map((item) => (
        <a
          className="main-nav-link"
          key={item.key}
          href={item.path}
          aria-current={active === item.key ? 'page' : undefined}
          onClick={(event) => open(event, item.path)}
        >
          {item.label}
        </a>
      ))}
      <a
        className="main-nav-link"
        href="/configure"
        aria-current={active === 'settings' ? 'page' : undefined}
        onClick={(event) => open(event, '/configure')}
      >
        Settings
      </a>
      <HeaderSearch navigate={navigate} initialQuery={searchQuery} />
    </nav>
  )
}
