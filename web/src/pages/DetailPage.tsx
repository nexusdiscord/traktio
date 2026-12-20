import type { ReactNode } from 'react'
import { MainNav } from '../components/MainNav'

interface DetailPageProps {
  navigate: (path: string) => void
  children: ReactNode
}

export function DetailPage({ navigate, children }: DetailPageProps) {
  return (
    <main className="page-shell dashboard-page detail-shell">
      <header className="topbar dashboard-topbar">
        <MainNav navigate={navigate} />
      </header>
      <section className="dashboard-section detail-page">
        {children}
      </section>
      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> details</span>
        <span>Cast, studio, and watchlist</span>
      </footer>
    </main>
  )
}
