import { TitleDetail } from '../components/EpisodeList'
import { DetailPage } from './DetailPage'

interface TitlePageProps {
  type: 'movie' | 'series'
  id: string
  navigate: (path: string) => void
  back: () => void
}

export function TitlePage({ type, id, navigate, back }: TitlePageProps) {
  return (
    <DetailPage navigate={navigate}>
      <TitleDetail
        type={type}
        id={id}
        idPrefix="page"
        onBack={back}
        onSelectCast={(tmdbId) => navigate(`/person/${tmdbId}?tab=filmography`)}
        onSelectDirector={(tmdbId) => navigate(`/person/${tmdbId}?tab=directed`)}
        onSelectCreator={(tmdbId) => navigate(`/person/${tmdbId}?tab=created`)}
        onSelectCompany={(tmdbId) => navigate(`/company/${tmdbId}`)}
        onOpenTitle={(type, id) => navigate(`/title/${type}/${encodeURIComponent(id)}`)}
      />
    </DetailPage>
  )
}
