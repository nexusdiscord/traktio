import { useEffect, useRef, useState } from 'react'
import { api, type CompanyInfo } from '../api'
import { CREDIT_PAGE_SIZE, CreditCard } from './CastDetail'
import { LoadingState } from './LoadingState'
import { Toast } from './Toast'

interface CompanyDetailProps {
  companyId: number
  fallbackName?: string
  onBack: () => void
  onOpenTitle?: (type: 'movie' | 'series', id: string) => void
}

interface CompanyDetailViewProps {
  company: CompanyInfo
  visibleCreditCount?: number
  onLoadMore?: () => void
  onSelectCredit?: (credit: CompanyInfo['credits'][number]) => void
  resolvingCreditKey?: string | null
  creditError?: string
  onDismissCreditError?: () => void
}

export function CompanyDetailView({
  company,
  visibleCreditCount = CREDIT_PAGE_SIZE,
  onLoadMore,
  onSelectCredit,
  resolvingCreditKey,
  creditError,
  onDismissCreditError,
}: CompanyDetailViewProps) {
  const visibleCredits = company.credits.slice(0, visibleCreditCount)
  const hasMoreCredits = company.credits.length > visibleCreditCount
  return (
    <div className="company-detail">
      <div className="cast-detail-header">
        <div className="company-detail-logo">
          <span aria-hidden="true">{company.name.slice(0, 1).toUpperCase()}</span>
          {company.logoUrl && (
            <img
              src={company.logoUrl}
              alt={`${company.name} logo`}
              loading="lazy"
              onError={(event) => { event.currentTarget.hidden = true }}
            />
          )}
        </div>
        <div className="cast-detail-head">
          <span className="card-kicker">STUDIO DETAIL</span>
          <h2>{company.name}</h2>
          {(company.headquarters || company.originCountry) && (
            <div className="cast-detail-meta">
              {company.headquarters && <span>{company.headquarters}</span>}
              {company.originCountry && <span>{company.originCountry}</span>}
            </div>
          )}
          {company.homepage && (
            <a
              className="company-detail-link"
              href={company.homepage}
              target="_blank"
              rel="noopener noreferrer"
            >
              Website ↗
            </a>
          )}
          {company.description && <p className="cast-detail-bio">{company.description}</p>}
        </div>
      </div>
      <section className="detail-section cast-detail-credits">
        <h3>Productions</h3>
        {company.credits.length === 0 ? (
          <p className="empty-inline">No productions are available for this studio.</p>
        ) : (
          <>
            <div className="cast-credit-grid">
              {visibleCredits.map((credit) => {
                const key = `${credit.mediaType}:${credit.tmdbId}`
                return (
                  <CreditCard
                    credit={credit}
                    key={key}
                    onSelect={onSelectCredit ? () => onSelectCredit(credit) : undefined}
                    disabled={resolvingCreditKey === key}
                  />
                )
              })}
              {hasMoreCredits && onLoadMore && (
                <button className="load-more-button load-more-credit" type="button" onClick={onLoadMore}>
                  Load more
                </button>
              )}
            </div>
            <Toast message={creditError} variant="danger" onClose={onDismissCreditError} />
          </>
        )}
      </section>
    </div>
  )
}

export function CompanyDetail({ companyId, fallbackName, onBack, onOpenTitle }: CompanyDetailProps) {
  const [data, setData] = useState<CompanyInfo | null>(null)
  const [error, setError] = useState('')
  const [visibleCreditCount, setVisibleCreditCount] = useState(CREDIT_PAGE_SIZE)
  const [resolvingCreditKey, setResolvingCreditKey] = useState<string | null>(null)
  const [creditError, setCreditError] = useState('')
  const resolveTokenRef = useRef(0)
  const resolvingRef = useRef(false)

  useEffect(() => {
    let active = true
    resolveTokenRef.current += 1
    resolvingRef.current = false
    setData(null)
    setError('')
    setVisibleCreditCount(CREDIT_PAGE_SIZE)
    setResolvingCreditKey(null)
    setCreditError('')
    api.getCompany(companyId)
      .then((result) => { if (active) setData(result.company) })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load studio details.')
      })
    return () => {
      active = false
      resolveTokenRef.current += 1
      resolvingRef.current = false
    }
  }, [companyId])

  const openCredit = (credit: CompanyInfo['credits'][number]) => {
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
        <CompanyDetailView
          company={data}
          visibleCreditCount={visibleCreditCount}
          onLoadMore={() => setVisibleCreditCount((count) => count + CREDIT_PAGE_SIZE)}
          onSelectCredit={onOpenTitle ? openCredit : undefined}
          resolvingCreditKey={resolvingCreditKey}
          creditError={creditError}
          onDismissCreditError={() => setCreditError('')}
        />
      ) : error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : (
        <LoadingState label={fallbackName ? `Loading studio details for ${fallbackName}…` : 'Loading studio details…'} />
      )}
    </div>
  )
}
