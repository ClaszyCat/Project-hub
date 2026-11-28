import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useMe } from '../../api/hooks'
import { ADMIN_MENU } from '../../lib/adminMenu'
import { Spinner } from '../../components/ui'

/** /dashboard/admin/* — khusus role global admin. Navigasi ada di sidebar (lihat ADMIN_MENU). */
export default function AdminLayout() {
  const { data: me, isLoading } = useMe()
  const { pathname } = useLocation()
  if (isLoading) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (me?.role !== 'admin') return <Navigate to="/proyek" replace />

  // Menu yang paling cocok dengan URL (yang terpanjang), untuk judul halaman.
  const page = [...ADMIN_MENU]
    .sort((a, b) => b.to.length - a.to.length)
    .find((m) => pathname === m.to || pathname.startsWith(m.to + '/')) ?? ADMIN_MENU[0]

  return (
    <>
      <div className="mb-7">
        <div className="eyebrow">Admin</div>
        <h1 className="mb-1.5 mt-2.5 text-[42px] font-semibold tracking-tight">{page.label}</h1>
        <div className="text-ink2">{page.desc}</div>
      </div>
      <Outlet />
    </>
  )
}
