import { CastDetail } from '../components/CastDetail'
import { parsePersonTab } from '../routes'
import { DetailPage } from './DetailPage'

interface PersonPageProps {
  id: number
  search: string
  navigate: (path: string) => void
  back: () => void
}

export function PersonPage({ id, search, navigate, back }: PersonPageProps) {
  return (
    <DetailPage navigate={navigate}>
      <CastDetail
        personId={id}
        initialTab={parsePersonTab(search) ?? undefined}
        onBack={back}
        onOpenTitle={(type, titleId) => navigate(`/title/${type}/${encodeURIComponent(titleId)}`)}
      />
    </DetailPage>
  )
}
