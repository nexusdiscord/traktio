import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { api, type ResolveTitleResponse, type SearchResult } from '../api'
import { DetailDialog, type DialogView } from './EpisodeList'

interface HeaderSearchProps {
  navigate?: (path: string) => void
  initialQuery?: string
}

const MAX_SUGGESTIONS = 6
const MIN_QUERY_LENGTH = 2
const SUGGESTION_DELAY_MS = 250
const SUGGESTIONS_ID = 'header-search-suggestions'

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
  handlers: { openSearch: (query: string) => void; openDetail: (view: DialogView) => void },
): Promise<void> {
  if (result.kind === 'person') {
    handlers.openDetail({ kind: 'person', id: result.tmdbId, name: result.name })
    return
  }
  try {
    const resolved = await resolveCredit(result.type, result.tmdbId)
    handlers.openDetail({ kind: 'title', type: resolved.title.type, id: resolved.title.id })
  } catch {
    handlers.openSearch(result.title)
  }
}

export function HeaderSearch({ navigate, initialQuery = '' }: HeaderSearchProps) {
  const [query, setQuery] = useState(initialQuery)
  const [suggestions, setSuggestions] = useState<SearchResult[]>([])
  const [focused, setFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [selected, setSelected] = useState<DialogView | null>(null)
  const [resolving, setResolving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const active = suggestions[activeIndex]
    if (active) {
      void choose(active)
      return
    }
    if (!trimmed) return
    closeSuggestions()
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
        openDetail: setSelected,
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
      closeSuggestions()
    }
  }

  const showSuggestions = focused && suggestions.length > 0

  return (
    <>
      <form className="header-search" role="search" action="/search" method="get" onSubmit={submit}>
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
          aria-activedescendant={showSuggestions && activeIndex >= 0 ? `${SUGGESTIONS_ID}-${activeIndex}` : undefined}
          placeholder="Search titles or actors"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(-1)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
        />
        {showSuggestions && (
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
      </form>
      {selected && createPortal(
        <DetailDialog initialView={selected} onClose={() => setSelected(null)} />,
        document.body,
      )}
    </>
  )
}
