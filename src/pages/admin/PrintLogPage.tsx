import { useNavigate } from 'react-router-dom'
import { PrintLogPanel } from '../../components/PrintLogPanel'

export function PrintLogPage() {
  const navigate = useNavigate()

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PrintLogPanel variant="page" onClose={() => navigate('/admin/labels')} />
    </div>
  )
}
