import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMe, useProjects } from '../api/hooks'
import { Avatar, Button, Card, ErrorBox, Pill, Spinner } from '../components/ui'
import { IconGlobe, IconLock, IconPlus, IconSearch } from '../components/icons'
import { initials, statusLabel, statusTone, timeAgo } from '../lib/format'
import ProjectFormModal from '../components/ProjectFormModal'

const STATUS_FILTERS = [
  { value: '', label: 'Semua' },
  { value: 'aktif', label: 'Aktif' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'ditunda', label: 'Ditunda' },
]

export default function ProjectList() {
  const { data: me } = useMe()
  const navigate = useNavigate()
  const [status, setStatus] = useState('')
  const [visibility, setVisibility] = useState('')
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  // Dibuka dari palet Ctrl+K ("Buat proyek baru")
  useEffect(() => {
    if (params.get('buat') === '1') {
      setCreating(true)
      setParams({}, { replace: true })
    }
  }, [params, setParams])
  const { data, isLoading, error } = useProjects({ status, visibility, q })

  const isAdmin = me?.role === 'admin'
  const canCreate = me?.role === 'admin' || me?.role === 'pm'
  const projects = data?.projects ?? []
  // Kolom "Perlu review" hanya untuk yang bisa memverifikasi (admin / PM di salah satu proyek)
  const showReview = isAdmin || projects.some((p) => p.myRole === 'pm')
  const totalReview = projects.reduce((n, p) => n + p.reviewCount, 0)

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-5 gap-y-4">
        <div className="min-w-0">
          <div className="eyebrow">Proyek</div>
          <h1 className="page-title">Daftar proyek</h1>
          <div className="text-ink2">
            {data ? `${data.total} proyek yang dapat Anda akses` : ' '}
            {showReview && totalReview > 0 && (
              <b className="font-medium text-warn"> · {totalReview} item menunggu verifikasi Anda</b>
            )}
          </div>
        </div>
        {canCreate && (
          <Button variant="dark" onClick={() => setCreating(true)}>
            <IconPlus /> Buat proyek
          </Button>
        )}
      </div>

      <div className="mb-[18px] flex flex-wrap items-center gap-3">
        <div className="flex w-full items-center gap-2 rounded-full border border-line bg-panel px-[18px] py-2.5 text-ink3 md:w-auto md:min-w-[340px]">
          <IconSearch />
          <input
            className="flex-1 bg-transparent text-ink outline-none placeholder:text-ink3"
            placeholder="Cari nama proyek"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex gap-0.5 rounded-full bg-soft p-1">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.value}
              onClick={() => setStatus(s.value)}
              className={`rounded-full px-4 py-2 text-[13.5px] ${
                status === s.value ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 rounded-full border border-line bg-panel px-4 py-2.5 text-ink2">
          <IconGlobe size={16} />
          <span className="text-sm">Visibilitas</span>
          <select
            className="cursor-pointer bg-transparent text-sm font-medium text-ink outline-none"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
          >
            <option value="">Semua</option>
            <option value="internal">Internal</option>
            <option value="restricted">Restricted</option>
          </select>
        </label>
      </div>

      {error && <ErrorBox message={error.message} />}

      {isLoading ? (
        <div className="grid place-items-center py-20"><Spinner /></div>
      ) : (
        <>
        {/* < md: kartu satu kolom */}
        <div className="flex flex-col gap-3 md:hidden">
          {projects.map((p) => (
            <Link key={p.id} to={`/proyek/${p.id}`}
              className="block rounded-3xl border border-line bg-panel px-5 py-4 active:bg-soft">
              <div className="mb-2 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[16px] font-medium">{p.name}</div>
                  {p.pic && <div className="mt-0.5 truncate text-[13px] text-ink2">PIC {p.pic}{p.picCount > 1 && ` +${p.picCount - 1}`}</div>}
                </div>
                <Pill dot tone={statusTone[p.status]}>{statusLabel[p.status]}</Pill>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink2">
                {p.visibility === 'restricted' && <Pill tone="warn"><IconLock size={13} />Restricted</Pill>}
                {showReview && p.reviewCount > 0 && <Pill tone="warn">{p.reviewCount} perlu review</Pill>}
                <span className="truncate">{p.lastMomTitle ? `${p.lastMomTitle} · ` : ''}{timeAgo(p.lastActivityAt)}</span>
              </div>
            </Link>
          ))}
          {projects.length === 0 && (
            <Card className="px-5 py-10 text-center text-ink3">Tidak ada proyek yang cocok.</Card>
          )}
        </div>

        <Card className="hidden overflow-hidden md:block">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.16em] text-ink2">
                <th className="px-5 py-[18px] font-medium">Proyek</th>
                <th className="px-5 py-[18px] font-medium">Status</th>
                <th className="hidden px-5 py-[18px] font-medium xl:table-cell">Layanan</th>
                <th className="px-5 py-[18px] font-medium">Visibilitas</th>
                {showReview && <th className="whitespace-nowrap px-5 py-[18px] font-medium">Perlu review</th>}
                <th className="whitespace-nowrap px-5 py-[18px] font-medium">Aktivitas terakhir</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => navigate(`/proyek/${p.id}`)}
                  className="cursor-pointer border-b border-line last:border-0 hover:bg-soft"
                >
                  <td className="px-5 py-[18px]">
                    <Link to={`/proyek/${p.id}`} onClick={(e) => e.stopPropagation()}
                      className="text-base font-medium hover:underline">{p.name}</Link>
                    {p.pic && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ink2">
                        <Avatar text={initials(p.pic)} size={20} />
                        PIC {p.pic}
                        {p.picCount > 1 && ` +${p.picCount - 1}`}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-[18px]">
                    <Pill dot tone={statusTone[p.status]}>{statusLabel[p.status]}</Pill>
                  </td>
                  <td className="hidden px-5 py-[18px] text-ink2 xl:table-cell">{p.services.join(', ')}</td>
                  <td className="px-5 py-[18px]">
                    {p.visibility === 'internal' ? (
                      <Pill><IconGlobe size={14} />Internal</Pill>
                    ) : (
                      <Pill tone="warn"><IconLock size={14} />Restricted</Pill>
                    )}
                  </td>
                  {showReview && (
                    <td className="px-5 py-[18px]">
                      {p.reviewCount > 0 ? <Pill tone="warn">{p.reviewCount} item</Pill> : <span className="text-ink3">—</span>}
                    </td>
                  )}
                  <td className="px-5 py-[18px]">
                    {p.lastMomTitle && <div className="text-[13.5px] font-medium">{p.lastMomTitle}</div>}
                    <div className="text-[12.5px] text-ink3">{timeAgo(p.lastActivityAt)}</div>
                  </td>
                </tr>
              ))}
              {projects.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-ink3">Tidak ada proyek yang cocok.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
        </>
      )}

      <p className="mt-4 text-[12.5px] text-ink2">
        Proyek Restricted hanya tampil bagi anggotanya. Dashboard tidak menampilkan informasi keuangan.
      </p>

      {canCreate && <ProjectFormModal open={creating} onClose={() => setCreating(false)} />}
    </>
  )
}
