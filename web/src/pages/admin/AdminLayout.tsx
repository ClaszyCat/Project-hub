import { Navigate, NavLink, Outlet } from 'react-router-dom'
import { useMe } from '../../api/hooks'
import { Pill, Spinner } from '../../components/ui'

const TABS = [
  { to: '', label: 'Ringkasan', end: true },
  { to: 'user', label: 'User & Role' },
  { to: 'layanan', label: 'Layanan' },
  { to: 'ai', label: 'Koneksi AI' },
  { to: 'undangan', label: 'Undangan', soon: true },
]

/** /dashboard/admin/* — khusus role global admin. */
export default function AdminLayout() {
  const { data: me, isLoading } = useMe()
  if (isLoading) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (me?.role !== 'admin') return <Navigate to="/proyek" replace />

  return (
    <>
      <div className="mb-6">
        <div className="eyebrow">Dashboard</div>
        <h1 className="mb-1.5 mt-2.5 text-[42px] font-semibold tracking-tight">Admin</h1>
        <div className="text-ink2">Kelola user, role, dan pengaturan Project Hub.</div>
      </div>

      <div className="mb-6 inline-flex flex-wrap gap-0.5 rounded-full bg-soft p-[5px]">
        {TABS.map((t) => (
          <NavLink
            key={t.label}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `flex items-center gap-2 rounded-full px-5 py-2 text-[14.5px] ${
                isActive ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2'
              }`
            }
          >
            {t.label}
            {t.soon && <Pill tone="info">Segera</Pill>}
          </NavLink>
        ))}
      </div>

      <Outlet />
    </>
  )
}
