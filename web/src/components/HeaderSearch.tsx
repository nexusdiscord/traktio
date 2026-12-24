import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, type ResolveTitleResponse, type SearchResult } from '../api'

interface HeaderSearchProps {
  navigate?: (path: string) => void
  initialQuery?: string
  expanded?: boolean
}

const MAX_SUGGESTIONS = 6
const MIN_QUERY_LENGTH = 2
const SUGGESTION_DELAY_MS = 250
const SUGGESTIONS_ID = 'header-search-suggestions'
const SEARCH_FORM_ID = 'header-search-form'

// Search stays open across dashboard page navigations, which remount MainNav.
let sharedSearchOpen = false

export function resetSharedSearchOpen() {
  sharedSearchOpen = false
}

function SearchGlyph() {
  return (
    <svg className="main-nav-icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.4 10.4 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function searchPath(query: string): string {
  const trimmed = query.trim()
  return trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search'
}

export function suggestionLabel(result: SearchResult): string {
  return result.kind === 'title' ? result.title : result.name
}

export function suggestionMeta(result: SearchResult): string {
  if (result.kind === 'person') return result.department ?? 'Person'
  return [result.type === 'series' ? 'Series' : 'Movie', result.year].filter(Boolean).join(' · ')
}

export function visibleSuggestions(results: SearchResult[]): SearchResult[] {
  return results.slice(0, MAX_SUGGESTIONS)
}

type ResolveCredit = (type: 'movie' | 'series', tmdbId: number) => Promise<ResolveTitleResponse>

export async function selectSuggestion(
  result: SearchResult,
  resolveCredit: ResolveCredit,
  handlers: {
    openSearch: (query: string) => void
    openTitle: (type: 'movie' | 'series', id: string) => void
    openPerson: (tmdbId: number) => void
  },
): Promise<void> {
  if (result.kind === 'person') {
    handlers.openPerson(result.tmdbId)
    return
  }
  try {
    const resolved = await resolveCredit(result.type, result.tmdbId)
    handlers.openTitle(resolved.title.type, resolved.title.id)
  } catch {
    handlers.openSearch(result.title)
  }
}

export function HeaderSearch({ navigate, initialQuery = '', expanded }: HeaderSearchProps) {
  const [query, setQuery] = useState(initialQuery)
  const [suggestions, setSuggestions] = useState<SearchResult[]>([])
  const [focused, setFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [resolving, setResolving] = useState(false)
  const [openState, setOpenState] = useState(() => Boolean(expanded) || initialQuery.length > 0 || sharedSearchOpen)
  const containerRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const isOpen = openState

  useEffect(() => {
    if (!expanded) return
    sharedSearchOpen = true
    setOpenState(true)
  }, [expanded])

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: Event) => {
      const target = event.target as Element | null
      if (containerRef.current?.contains(target as Node)) return
      if (target?.closest?.('.main-nav')) return
      collapse()
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [isOpen])

  useEffect(() => {
    setQuery(initialQuery)
  }, [initialQuery])

  const trimmed = query.trim()

  useEffect(() => {
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setSuggestions([])
      setActiveIndex(-1)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api.search(trimmed, 1, controller.signal)
        .then((response) => {
          if (controller.signal.aborted) return
          setSuggestions(visibleSuggestions(response.results))
          setActiveIndex(-1)
        })
        .catch(() => {
          if (controller.signal.aborted) return
          setSuggestions([])
          setActiveIndex(-1)
        })
    }, SUGGESTION_DELAY_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed])

  function open(path: string) {
    if (navigate) navigate(path)
    else window.location.assign(path)
  }

  function closeSuggestions() {
    setSuggestions([])
    setActiveIndex(-1)
  }

  function collapse() {
    closeSuggestions()
    setFocused(false)
    inputRef.current?.blur()
    sharedSearchOpen = false
    setOpenState(false)
  }

  function expand() {
    sharedSearchOpen = true
    setOpenState(true)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const active = suggestions[activeIndex]
    if (active) {
      void choose(active)
      return
    }
    if (!trimmed) return
    closeSuggestions()
    sharedSearchOpen = true
    open(searchPath(trimmed))
  }

  async function choose(result: SearchResult) {
    if (resolving) return
    setResolving(true)
    setQuery(suggestionLabel(result))
    inputRef.current?.blur()
    closeSuggestions()
    try {
      await selectSuggestion(result, api.resolveCredit, {
        openSearch: (query) => open(searchPath(query)),
        openTitle: (type, id) => open(`/title/${type}/${encodeURIComponent(id)}`),
        openPerson: (tmdbId) => open(`/person/${tmdbId}`),
      })
    } finally {
      setResolving(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault()
      setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1))
    } else if (event.key === 'Escape') {
      if (showSuggestions) closeSuggestions()
      else collapse()
    }
  }

  const showSuggestions = focused && suggestions.length > 0
  const canSubmit = isOpen && trimmed.length > 0

  return (
    <div ref={containerRef} className={`header-search${isOpen ? ' is-open' : ''}`}>
      <form
        id={SEARCH_FORM_ID}
        className="header-search-form"
        role={isOpen ? 'search' : undefined}
        action="/search"
        method="get"
        onSubmit={submit}
      >
        <input
          ref={inputRef}
          className="header-search-input"
          type="search"
          name="q"
          role="combobox"
          aria-label="Search movies, series, and actors"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls={SUGGESTIONS_ID}
          aria-haspopup="listbox"
          aria-hidden={!isOpen}
          aria-activedescendant={showSuggestions && activeIndex >= 0 ? `${SUGGESTIONS_ID}-${activeIndex}` : undefined}
          placeholder="Search titles or actors"
          autoComplete="off"
          tabIndex={isOpen ? undefined : -1}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(-1)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
        />
        <button
          ref={toggleRef}
          className={`main-nav-link main-nav-icon-link header-search-button${isOpen ? ' is-active' : ''}${canSubmit ? ' is-submit' : ''}`}
          type={canSubmit ? 'submit' : 'button'}
          aria-label="Search"
          title="Search"
          aria-expanded={isOpen}
          aria-controls={isOpen ? SEARCH_FORM_ID : undefined}
          onClick={canSubmit ? undefined : isOpen ? collapse : expand}
          onKeyDown={canSubmit ? undefined : (event) => {
            if (!isOpen || (event.key !== 'Enter' && event.key !== ' ')) return
            event.preventDefault()
            collapse()
          }}
        >
          <SearchGlyph />
        </button>
      </form>
      {isOpen && showSuggestions && (
        <ul className="header-search-suggestions" id={SUGGESTIONS_ID} role="listbox" aria-label="Search suggestions">
          {suggestions.map((result, index) => {
            const art = result.kind === 'title' ? result.posterUrl : result.profileUrl
            return (
              <li
                className={`header-search-option${index === activeIndex ? ' is-active' : ''}`}
                id={`${SUGGESTIONS_ID}-${index}`}
                key={result.kind === 'title' ? `title:${result.type}:${result.tmdbId}` : `person:${result.tmdbId}`}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void choose(result)}
              >
                <span className={`header-search-option-art${result.kind === 'person' ? ' is-person' : ''}`}>
                  <span aria-hidden="true">{suggestionLabel(result).slice(0, 1).toUpperCase()}</span>
                  {art && (
                    <img
                      src={art}
                      alt=""
                      loading="lazy"
                      onError={(event) => { event.currentTarget.hidden = true }}
                    />
                  )}
                </span>
                <span className="header-search-option-copy">
                  <strong>{suggestionLabel(result)}</strong>
                  <small>{suggestionMeta(result)}</small>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
