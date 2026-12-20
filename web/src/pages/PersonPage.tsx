import { CastDetail } from '../components/CastDetail'
import { DetailPage } from './DetailPage'

interface PersonPageProps {
  id: number
  navigate: (path: string) => void
  back: () => void
}

export function PersonPage({ id, navigate, back }: PersonPageProps) {
  return (
    <DetailPage navigate={navigate}>
      <CastDetail
        personId={id}
        onBack={back}
        onOpenTitle={(type, titleId) => navigate(`/title/${type}/${encodeURIComponent(titleId)}`)}
      />
    </DetailPage>
  )
}
