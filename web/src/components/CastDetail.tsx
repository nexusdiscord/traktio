import { useEffect, useState } from 'react'
import { api, type PersonCredit, type PersonInfo } from '../api'
import { RatingBadge } from './RatingBadge'

export const CREDIT_PAGE_SIZE = 12

interface CastDetailProps {
  personId: number
  fallbackName?: string
  onBack: () => void
}

interface CastDetailViewProps {
  person: PersonInfo
  visibleCreditCount?: number
  onLoadMore?: () => void
}

function CreditCard({ credit }: { credit: PersonCredit }) {
  return (
    <article className="cast-credit-card">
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
      </div>
      <div className="cast-credit-copy">
        <div className="cast-credit-title-line">
          <strong title={credit.title}>{credit.title}</strong>
          <span className={`cast-credit-type is-${credit.mediaType}`}>
            {credit.mediaType === 'series' ? 'Series' : 'Movie'}
          </span>
        </div>
        <div className="cast-credit-meta">
          {credit.year && <span>{credit.year}</span>}
          {credit.character && <span>{credit.character}</span>}
        </div>
        <RatingBadge rating={credit.rating} description={`TMDB rating for ${credit.title}`} />
      </div>
    </article>
  )
}

export function CastDetailView({
  person,
  visibleCreditCount = CREDIT_PAGE_SIZE,
  onLoadMore,
}: CastDetailViewProps) {
  const visibleCredits = person.credits.slice(0, visibleCreditCount)
  const hasMoreCredits = person.credits.length > visibleCreditCount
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
        <h3>Filmography</h3>
        {person.credits.length === 0 ? (
          <p className="empty-inline">No acting credits are available for this person.</p>
        ) : (
          <>
            <div className="cast-credit-grid">
              {visibleCredits.map((credit) => (
                <CreditCard credit={credit} key={`${credit.mediaType}:${credit.tmdbId}`} />
              ))}
            </div>
            {hasMoreCredits && onLoadMore && (
              <button className="load-more-button" type="button" onClick={onLoadMore}>
                Load more
              </button>
            )}
          </>
        )}
      </section>
    </div>
  )
}

export function CastDetail({ personId, fallbackName, onBack }: CastDetailProps) {
  const [data, setData] = useState<PersonInfo | null>(null)
  const [error, setError] = useState('')
  const [visibleCreditCount, setVisibleCreditCount] = useState(CREDIT_PAGE_SIZE)

  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    setVisibleCreditCount(CREDIT_PAGE_SIZE)
    api.getPerson(personId)
      .then((result) => { if (active) setData(result.person) })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load cast details.')
      })
    return () => { active = false }
  }, [personId])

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
        />
      ) : error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : (
        <div className="centered-state">
          <div className="spinner" />
          <p>{fallbackName ? `Loading cast details for ${fallbackName}…` : 'Loading cast details…'}</p>
        </div>
      )}
    </div>
  )
}
