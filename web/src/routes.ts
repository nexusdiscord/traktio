export type Route =
  | { kind: 'dashboard' }
  | { kind: 'catalog' }
  | { kind: 'calendar' }
  | { kind: 'stats' }
  | { kind: 'search' }
  | { kind: 'configure' }
  | { kind: 'title'; type: 'movie' | 'series'; id: string }
  | { kind: 'person'; id: number }
  | { kind: 'company'; id: number }

const MAIN_ROUTES: Record<string, Route> = {
  '/': { kind: 'dashboard' },
  '/dashboard': { kind: 'dashboard' },
  '/catalog': { kind: 'catalog' },
  '/calendar': { kind: 'calendar' },
  '/stats': { kind: 'stats' },
  '/search': { kind: 'search' },
  '/configure': { kind: 'configure' },
}

function positiveId(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

export type PersonTab = 'directed' | 'created' | 'filmography'

export function parsePersonTab(search: string): PersonTab | null {
  const tab = new URLSearchParams(search).get('tab')
  return tab === 'directed' || tab === 'created' || tab === 'filmography' ? tab : null
}

export function parseRoute(pathname: string): Route {
  const main = MAIN_ROUTES[pathname]
  if (main) return main

  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] === 'title' && parts.length === 3 && (parts[1] === 'movie' || parts[1] === 'series')) {
    try {
      const id = decodeURIComponent(parts[2] ?? '')
      if (id) return { kind: 'title', type: parts[1], id }
    } catch {
      return { kind: 'dashboard' }
    }
  }
  if (parts[0] === 'person' && parts.length === 2) {
    const id = positiveId(parts[1])
    if (id !== null) return { kind: 'person', id }
  }
  if (parts[0] === 'company' && parts.length === 2) {
    const id = positiveId(parts[1])
    if (id !== null) return { kind: 'company', id }
  }
  return { kind: 'dashboard' }
}
