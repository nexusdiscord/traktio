import { useEffect, useState, type FormEvent } from 'react'

interface HeaderSearchProps {
  navigate?: (path: string) => void
  initialQuery?: string
}

export function searchPath(query: string): string {
  const trimmed = query.trim()
  return trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search'
}

export function HeaderSearch({ navigate, initialQuery = '' }: HeaderSearchProps) {
  const [query, setQuery] = useState(initialQuery)

  useEffect(() => {
    setQuery(initialQuery)
  }, [initialQuery])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    const path = searchPath(trimmed)
    if (navigate) navigate(path)
    else window.location.assign(path)
  }

  return (
    <form className="header-search" role="search" action="/search" method="get" onSubmit={submit}>
      <input
        className="header-search-input"
        type="search"
        name="q"
        aria-label="Search movies, series, and actors"
        placeholder="Search titles or actors"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <button className="header-search-button" type="submit" disabled={!query.trim()}>
        Search
      </button>
    </form>
  )
}
