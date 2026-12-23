import { HeaderSearch } from './HeaderSearch'

export type MainNavKey = 'dashboard' | 'catalog' | 'calendar' | 'stats' | 'settings'

const MAIN_NAV_ITEMS: Array<{ key: MainNavKey; label: string; path: string }> = [
  { key: 'dashboard', label: 'Dashboard', path: '/' },
  { key: 'catalog', label: 'Catalogs', path: '/catalog' },
  { key: 'calendar', label: 'Calendar', path: '/calendar' },
  { key: 'stats', label: 'Stats', path: '/stats' },
]

function SearchIcon() {
  return (
    <svg className="main-nav-icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.4 10.4 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function SettingsIcon() {
  return (
    <svg className="main-nav-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

interface MainNavProps {
  navigate?: (path: string) => void
  active?: MainNavKey
  searchQuery?: string
  searchOpen?: boolean
}

export function MainNav({ navigate, active, searchQuery, searchOpen }: MainNavProps) {
  const open = (event: { preventDefault: () => void }, path: string) => {
    if (!navigate) return
    event.preventDefault()
    navigate(path)
  }
  const searchExpanded = searchOpen ?? (searchQuery ? true : undefined)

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
        className="main-nav-link main-nav-icon-link"
        href="/configure"
        aria-label="Settings"
        title="Settings"
        aria-current={active === 'settings' ? 'page' : undefined}
        onClick={(event) => open(event, '/configure')}
      >
        <SettingsIcon />
      </a>
      <HeaderSearch navigate={navigate} initialQuery={searchQuery} expanded={searchExpanded} />
    </nav>
  )
}
