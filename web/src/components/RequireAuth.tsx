import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useMe } from '../api/hooks'
import { ApiError } from '../api/client'
import { ErrorBox, Spinner } from './ui'
import ForceChangePassword from '../pages/ForceChangePassword'

export default function RequireAuth() {
  const { data, isLoading, error } = useMe()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner />
      </div>
    )
  }
  if (error instanceof ApiError && error.status === 401) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  if (error || !data) {
    return (
      <div className="mx-auto mt-24 max-w-md">
        <ErrorBox message={`Tidak bisa terhubung ke server: ${error?.message ?? 'unknown'}`} />
      </div>
    )
  }
  // Password sementara dari Admin: wajib diganti dulu sebelum memakai app.
  if (data.mustChangePassword) return <ForceChangePassword me={data} />
  return <Outlet />
}
