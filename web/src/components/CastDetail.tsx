import { useEffect, useRef, useState } from 'react'
import { api, type PersonCredit, type PersonInfo } from '../api'
import type { PersonTab } from '../routes'
import { LoadingState } from './LoadingState'
import { RatingBadge } from './RatingBadge'
import { Toast } from './Toast'
import { WatchedBadge } from './WatchedBadge'

export const CREDIT_PAGE_SIZE = 12

interface CastDetailProps {
  personId: number
  fallbackName?: string
  initialTab?: PersonTab
  onBack: () => void
  onOpenTitle?: (type: 'movie' | 'series', id: string) => void
}

interface CastDetailViewProps {
  person: PersonInfo
  visibleCreditCount?: number
  onLoadMore?: () => void
  onSelectCredit?: (credit: PersonCredit) => void
  resolvingCreditKey?: string | null
  creditError?: string
  onDismissCreditError?: () => void
  tab?: PersonTab
  onTabChange?: (tab: PersonTab) => void
}

export interface CreditCardCredit {
  tmdbId: number
  mediaType: 'movie' | 'series'
  title: string
  year: string | null
  character?: string | null
  posterUrl: string | null
  rating: number | null
  watched?: boolean
}

export function CreditCard({
  credit,
  onSelect,
  disabled,
}: {
  credit: CreditCardCredit
  onSelect?: () => void
  disabled?: boolean
}) {
  const content = (
    <>
      <div className="cast-credit-poster">
        <span aria-hidden="true">{credit.title.slice(0, 1).toUpperCase()}</span>
        {credit.posterUrl && (
          <img
            src={credit.posterUrl}
            alt={`${credit.title} poster`}
            loading="lazy"
            onError={(event) => { event.currentTarget.hidden = true }}
          />
        )}
        <span className={`cast-credit-type is-${credit.mediaType}`}>
          {credit.mediaType === 'series' ? 'Series' : 'Movie'}
        </span>
        <RatingBadge rating={credit.rating} description={`TMDB rating for ${credit.title}`} />
        {credit.watched && <WatchedBadge />}
      </div>
      <div className="cast-credit-copy">
        <div className="cast-credit-title-line">
          <strong title={credit.title}>{credit.title}</strong>
        </div>
        <div className="cast-credit-meta">
          {credit.year && <span>{credit.year}</span>}
          {credit.character && <span>{credit.character}</span>}
        </div>
      </div>
    </>
  )

  if (onSelect) {
    return (
      <button
        className="cast-credit-card is-clickable"
        type="button"
        aria-label={`View details for ${credit.title}`}
        disabled={disabled}
        onClick={onSelect}
      >
        {content}
      </button>
    )
  }

  return <article className="cast-credit-card">{content}</article>
}

export function CastDetailView({
  person,
  visibleCreditCount = CREDIT_PAGE_SIZE,
  onLoadMore,
  onSelectCredit,
  resolvingCreditKey,
  creditError,
  onDismissCreditError,
  tab = 'directed',
  onTabChange,
}: CastDetailViewProps) {
  const directedCredits = person.credits.filter((credit) => credit.character === 'Director')
  const createdCredits = person.credits.filter((credit) => credit.character === 'Creator')
  const otherCredits = person.credits.filter((credit) => credit.character !== 'Director' && credit.character !== 'Creator')
  const visibleCredits = otherCredits.slice(0, visibleCreditCount)
  const hasMoreCredits = otherCredits.length > visibleCreditCount
  const hasDirected = directedCredits.length > 0
  const hasCreated = createdCredits.length > 0
  const hasOther = otherCredits.length > 0
  const categories: Record<PersonTab, boolean> = {
    directed: hasDirected,
    created: hasCreated,
    filmography: hasOther,
  }
  const tabCount = Object.values(categories).filter(Boolean).length
  const activeTab: PersonTab = categories[tab]
    ? tab
    : hasDirected ? 'directed' : hasCreated ? 'created' : 'filmography'
  const renderCredit = (credit: PersonCredit) => {
    const key = `${credit.mediaType}:${credit.tmdbId}`
    return (
      <CreditCard
        credit={credit}
        key={key}
        onSelect={onSelectCredit ? () => onSelectCredit(credit) : undefined}
        disabled={resolvingCreditKey === key}
      />
    )
  }
  return (
    <div className="cast-detail">
      <div className="cast-detail-header">
        <div className="cast-detail-photo">
          <span aria-hidden="true">{person.name.slice(0, 1).toUpperCase()}</span>
          {person.profileUrl && (
            <img
              src={person.profileUrl}
              alt={`${person.name} portrait`}
              loading="lazy"
              onError={(event) => { event.currentTarget.hidden = true }}
            />
          )}
        </div>
        <div className="cast-detail-head">
          <span className="card-kicker">CAST DETAIL</span>
          <h2>{person.name}</h2>
          {(person.birthday || person.placeOfBirth) && (
            <div className="cast-detail-meta">
              {person.birthday && <span>Born {person.birthday}</span>}
              {person.placeOfBirth && <span>{person.placeOfBirth}</span>}
            </div>
          )}
          {person.biography && <p className="cast-detail-bio">{person.biography}</p>}
        </div>
      </div>
      <section className="detail-section cast-detail-credits">
        {person.credits.length === 0 ? (
          <p className="empty-inline">No credits are available for this person.</p>
        ) : (
          <>
            {tabCount > 1 ? (
              <div className="person-tabs" role="tablist" aria-label="Credits">
                {hasDirected && (
                  <button
                    className="person-tab"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'directed'}
                    onClick={() => onTabChange?.('directed')}
                  >
                    Directed <span>{directedCredits.length}</span>
                  </button>
                )}
                {hasCreated && (
                  <button
                    className="person-tab"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'created'}
                    onClick={() => onTabChange?.('created')}
                  >
                    Created <span>{createdCredits.length}</span>
                  </button>
                )}
                {hasOther && (
                  <button
                    className="person-tab"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'filmography'}
                    onClick={() => onTabChange?.('filmography')}
                  >
                    Filmography <span>{otherCredits.length}</span>
                  </button>
                )}
              </div>
            ) : (
              <h3 className="person-tab-single">
                {hasDirected ? 'Directed' : hasCreated ? 'Created' : 'Filmography'}{' '}
                <span className="credit-total">
                  {hasDirected ? directedCredits.length : hasCreated ? createdCredits.length : otherCredits.length}
                </span>
              </h3>
            )}
            {activeTab === 'directed' ? (
              <div className="cast-credit-grid">
                {directedCredits.map(renderCredit)}
              </div>
            ) : activeTab === 'created' ? (
              <div className="cast-credit-grid">
                {createdCredits.map(renderCredit)}
              </div>
            ) : (
              <div className="cast-credit-grid">
                {visibleCredits.map(renderCredit)}
                {hasMoreCredits && onLoadMore && (
                  <button className="load-more-button load-more-credit" type="button" onClick={onLoadMore}>
                    Load more
                  </button>
                )}
              </div>
            )}
            <Toast message={creditError} variant="danger" onClose={onDismissCreditError} />
          </>
        )}
      </section>
    </div>
  )
}

export function CastDetail({ personId, fallbackName, initialTab, onBack, onOpenTitle }: CastDetailProps) {
  const [data, setData] = useState<PersonInfo | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<PersonTab>(initialTab ?? 'directed')
  const [visibleCreditCount, setVisibleCreditCount] = useState(CREDIT_PAGE_SIZE)
  const [resolvingCreditKey, setResolvingCreditKey] = useState<string | null>(null)
  const [creditError, setCreditError] = useState('')
  const resolveTokenRef = useRef(0)
  const resolvingRef = useRef(false)

  useEffect(() => {
    setTab(initialTab ?? 'directed')
  }, [personId, initialTab])

  useEffect(() => {
    let active = true
    resolveTokenRef.current += 1
    resolvingRef.current = false
    setData(null)
    setError('')
    setVisibleCreditCount(CREDIT_PAGE_SIZE)
    setResolvingCreditKey(null)
    setCreditError('')
    api.getPerson(personId)
      .then((result) => { if (active) setData(result.person) })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load cast details.')
      })
    return () => {
      active = false
      resolveTokenRef.current += 1
      resolvingRef.current = false
    }
  }, [personId])

  const openCredit = (credit: PersonCredit) => {
    if (!onOpenTitle || resolvingRef.current) return
    resolvingRef.current = true
    const token = ++resolveTokenRef.current
    const key = `${credit.mediaType}:${credit.tmdbId}`
    setResolvingCreditKey(key)
    setCreditError('')
    api.resolveCredit(credit.mediaType, credit.tmdbId)
      .then((result) => {
        if (resolveTokenRef.current !== token) return
        onOpenTitle(result.title.type, result.title.id)
      })
      .catch((err: unknown) => {
        if (resolveTokenRef.current !== token) return
        setCreditError(err instanceof Error ? err.message : 'Unable to open title details.')
      })
      .finally(() => {
        if (resolveTokenRef.current !== token) return
        resolvingRef.current = false
        setResolvingCreditKey(null)
      })
  }

  return (
    <div className="cast-detail-panel">
      <button className="cast-detail-back" type="button" onClick={onBack}>
        ← Back
      </button>
      {data ? (
        <CastDetailView
          person={data}
          visibleCreditCount={visibleCreditCount}
          onLoadMore={() => setVisibleCreditCount((count) => count + CREDIT_PAGE_SIZE)}
          onSelectCredit={onOpenTitle ? openCredit : undefined}
          resolvingCreditKey={resolvingCreditKey}
          creditError={creditError}
          onDismissCreditError={() => setCreditError('')}
          tab={tab}
          onTabChange={setTab}
        />
      ) : error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : (
        <LoadingState label={fallbackName ? `Loading cast details for ${fallbackName}…` : 'Loading cast details…'} />
      )}
    </div>
  )
}
