import { useState } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { useProject } from '../../api/hooks'
import { buttonClass, ErrorBox, Pill, Spinner } from '../../components/ui'
import { IconPen, IconPlus, IconUsers } from '../../components/icons'
import { VisibilityPill } from '../../lib/visibility'
import { statusLabel, statusTone } from '../../lib/format'
import MembersModal from '../../components/MembersModal'
import ProjectFormModal from '../../components/ProjectFormModal'

// short = label di HP (semua tab muat satu baris tanpa scroll). Tab "soon" disembunyikan di HP.
const TABS: { to: string; label: string; short: string; end?: boolean; soon?: boolean }[] = [
  { to: '', label: 'Overview', short: 'Overview', end: true },
  { to: 'mom', label: 'Meeting Notes', short: 'MoM' },
  { to: 'keputusan', label: 'Decision History', short: 'Decision' },
  // Handover disembunyikan dulu, direncanakan untuk v2.
  // { to: 'handover', label: 'Handover', short: 'Handover', soon: true },
]

export default function ProjectLayout() {
  const { id } = useParams()
  const { data: p, isLoading, error } = useProject(id)
  const [modal, setModal] = useState<'members' | 'edit' | null>(null)

  if (isLoading) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (error || !p) return <ErrorBox message={error?.message ?? 'Proyek tidak ditemukan'} />

  return (
    <>
      <div className="mb-2 text-sm text-ink3">
        <Link to="/proyek" className="hover:text-ink">Proyek</Link> › <span className="font-medium text-ink">{p.name}</span>
      </div>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-5 gap-y-4">
        <div className="min-w-0">
          <div className="eyebrow">Proyek</div>
          <h1 className="page-title flex flex-wrap items-center gap-x-3.5 gap-y-2">
            {p.name}
            <Pill dot tone={statusTone[p.status]}>{statusLabel[p.status]}</Pill>
            <VisibilityPill v={p.visibility} />
          </h1>
          {p.visibility === 'client' && p.client && <div className="text-ink2">Client · {p.client}</div>}
        </div>

        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:gap-2.5">
          {p.canManage ? (
            <>
              <button className={`${buttonClass()} flex-1 justify-center sm:flex-none`} onClick={() => setModal('members')}>
                <IconUsers /><span className="sm:hidden">Anggota</span><span className="hidden sm:inline">Kelola anggota</span>
              </button>
              <button className={`${buttonClass()} flex-1 justify-center sm:flex-none`} onClick={() => setModal('edit')}>
                <IconPen /><span className="sm:hidden">Edit</span><span className="hidden sm:inline">Edit proyek</span>
              </button>
              {/* Masukan #5: Buat MoM jadi aksi utama untuk PM/Admin */}
              <Link to="mom/baru" className={`${buttonClass('dark')} w-full justify-center sm:w-auto`}><IconPlus />Buat MoM</Link>
            </>
          ) : (
            <Link to={`/proyek/${p.id}#anggota`} className={`${buttonClass()} justify-center`} title="Lihat anggota proyek">
              <IconUsers />{p.members.length} anggota
              {p.myRole && <span className="text-ink3">· termasuk Anda</span>}
            </Link>
          )}
        </div>
      </div>

      {/* HP: segmen selebar layar, label pendek, tanpa scroll. Desktop: pill dengan label lengkap. */}
      <nav aria-label="Bagian proyek" className="mb-6">
        <div className="flex w-full gap-0.5 rounded-full bg-soft p-[5px] sm:inline-flex sm:w-auto">
          {TABS.map((t) => (
            <NavLink
              key={t.label}
              to={t.to}
              end={t.end}
              title={t.label}
              className={({ isActive }) =>
                `min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-[14px] sm:flex-none sm:px-5 sm:text-[14.5px] ${
                  t.soon ? 'hidden sm:flex' : 'flex'
                } ${isActive ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2 hover:text-ink'}`
              }
            >
              <span className="sm:hidden">{t.short}</span>
              <span className="hidden sm:inline">{t.label}</span>
              {t.soon && <Pill tone="info">Segera</Pill>}
            </NavLink>
          ))}
        </div>
      </nav>

      <Outlet />

      {p.canManage && (
        <>
          <MembersModal open={modal === 'members'} onClose={() => setModal(null)} project={p} />
          <ProjectFormModal open={modal === 'edit'} onClose={() => setModal(null)} project={p} />
        </>
      )}
    </>
  )
}
