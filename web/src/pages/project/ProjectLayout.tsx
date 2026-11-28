import { useState } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { useProject } from '../../api/hooks'
import { buttonClass, ErrorBox, Pill, Spinner } from '../../components/ui'
import { IconGlobe, IconLock, IconPen, IconPlus, IconUsers } from '../../components/icons'
import { statusLabel, statusTone } from '../../lib/format'
import MembersModal from '../../components/MembersModal'
import ProjectFormModal from '../../components/ProjectFormModal'

const TABS = [
  { to: '', label: 'Overview', end: true },
  { to: 'mom', label: 'Meeting Notes' },
  { to: 'keputusan', label: 'Decision History' },
  { to: 'cari', label: 'Knowledge Search' },
  { to: 'handover', label: 'Handover', soon: true },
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

      <div className="mb-6 flex items-end justify-between gap-5">
        <div>
          <div className="eyebrow">Proyek</div>
          <h1 className="mb-1.5 mt-2.5 flex flex-wrap items-center gap-3.5 text-[42px] font-semibold tracking-tight">
            {p.name}
            <Pill dot tone={statusTone[p.status]}>{statusLabel[p.status]}</Pill>
            {p.visibility === 'internal' ? (
              <Pill><IconGlobe size={14} />Internal</Pill>
            ) : (
              <Pill tone="warn"><IconLock size={14} />Restricted</Pill>
            )}
          </h1>
          <div className="text-ink2">Klien · {p.client}</div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {p.canManage ? (
            <>
              <button className={buttonClass()} onClick={() => setModal('members')}><IconUsers />Kelola anggota</button>
              <button className={buttonClass()} onClick={() => setModal('edit')}><IconPen />Edit proyek</button>
              {/* Masukan #5: Buat MoM jadi aksi utama untuk PM/Admin */}
              <Link to="mom/baru" className={buttonClass('dark')}><IconPlus />Buat MoM</Link>
            </>
          ) : p.myRole ? (
            <Pill><IconUsers size={14} />Anda anggota proyek ini</Pill>
          ) : null}
        </div>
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

      {p.canManage && (
        <>
          <MembersModal open={modal === 'members'} onClose={() => setModal(null)} project={p} />
          <ProjectFormModal open={modal === 'edit'} onClose={() => setModal(null)} project={p} />
        </>
      )}
    </>
  )
}
