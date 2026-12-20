import { CompanyDetail } from '../components/CompanyDetail'
import { DetailPage } from './DetailPage'

interface CompanyPageProps {
  id: number
  navigate: (path: string) => void
  back: () => void
}

export function CompanyPage({ id, navigate, back }: CompanyPageProps) {
  return (
    <DetailPage navigate={navigate}>
      <CompanyDetail
        companyId={id}
        onBack={back}
        onOpenTitle={(type, titleId) => navigate(`/title/${type}/${encodeURIComponent(titleId)}`)}
      />
    </DetailPage>
  )
}
