import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAdminOverview } from '../../api/hooks'
import type { AdminActivity } from '../../api/types'
import { Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconArrow, IconCheck, IconFolder, IconSpark, IconUsers, IconWarn } from '../../components/icons'
import { timeAgo } from '../../lib/format'

const nf = new Intl.NumberFormat('id-ID')

/** Stat tile: label, angka, dan rincian. Angka memakai warna teks, bukan warna status. */
function Stat({
  label, value, detail, icon, to,
}: {
  label: string
  value: ReactNode
  detail: ReactNode
  icon: ReactNode
  to?: string
}) {
  const body = (
    <Card className={`h-full px-4 py-4 sm:px-6 sm:py-5 ${to ? 'transition hover:border-ink2' : ''}`}>
      <div className="mb-3 flex items-center gap-2 text-[13px] text-ink2">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-soft text-ink">{icon}</span>
        {label}
        {to && <span className="ml-auto text-ink3"><IconArrow size={15} /></span>}
      </div>
      <div className="text-[26px] font-semibold leading-none tracking-tight sm:text-[34px]">{value}</div>
      <div className="mt-2.5 text-[13px] text-ink2">{detail}</div>
    </Card>
  )
  return to ? <Link to={to} className="block">{body}</Link> : body
}

const activityText: Record<AdminActivity['kind'], string> = {
  mom_published: 'menerbitkan',
  ai_run: 'menjalankan analisis AI di',
  ai_failed: 'analisis AI gagal di',
  project_created: 'membuat proyek',
}

export default function AdminOverview() {
  const { data: o, isLoading, error } = useAdminOverview()
  if (isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error || !o) return <ErrorBox message={error?.message ?? 'Gagal memuat'} />

  const aiOk = o.ai.configured && (o.ai.runs7d === 0 || o.ai.failed7d < o.ai.runs7d)

  return (
    <>
      <div className="mb-[22px] grid grid-cols-2 gap-3 sm:gap-[18px] lg:grid-cols-4">
        <Stat
          label="User" icon={<IconUsers size={16} />} to="user"
          value={nf.format(o.users.total)}
          detail={<>{o.users.admin} admin · {o.users.pm} PM · {o.users.staf} divisi lain</>}
        />
        <Stat
          label="Proyek" icon={<IconFolder size={16} />}
          value={nf.format(o.projects.total)}
          detail={<>{o.projects.aktif} aktif · {o.projects.restricted} khusus anggota</>}
        />
        <Stat
          label="Menunggu verifikasi" icon={<IconCheck size={16} />}
          value={nf.format(o.pendingItems)}
          detail={<>{o.moms.review} MoM perlu review · {o.moms.draft} draf · {o.moms.published} terbit</>}
        />
        <Stat
          label="Koneksi AI" icon={<IconSpark size={16} />} to="ai"
          value={
            !o.ai.configured ? (
              <Pill tone="warn"><IconWarn size={14} />Belum diatur</Pill>
            ) : aiOk ? (
              <Pill tone="ok"><IconCheck size={14} />Aktif</Pill>
            ) : (
              <Pill tone="bad"><IconWarn size={14} />Bermasalah</Pill>
            )
          }
          detail={
            o.ai.runs7d === 0
              ? 'Belum ada analisis 7 hari terakhir'
              : <>{o.ai.runs7d} analisis 7 hari · {o.ai.failed7d} gagal</>
          }
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-[18px] xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-[22px]">
        <Card className="px-5 py-5 sm:px-[30px] sm:py-[26px]">
          <SectionLabel>Aktivitas terbaru</SectionLabel>
          {o.recent.length === 0 && <p className="text-sm text-ink3">Belum ada aktivitas.</p>}
          {o.recent.map((a, i) => (
            <div key={i} className="flex items-start gap-3 border-b border-line py-3 text-sm last:border-0">
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.kind === 'ai_failed' ? 'bg-bad' : 'bg-ink3'}`}
                aria-hidden
              />
              <div className="flex-1">
                <b className="font-medium">{a.actor || 'Sistem'}</b>{' '}
                <span className="text-ink2">{activityText[a.kind]}</span>{' '}
                <b className="font-medium">{a.title}</b>
                {a.kind !== 'project_created' && <span className="block text-[12.5px] text-ink3">{a.project}</span>}
              </div>
              <span className="whitespace-nowrap text-[12.5px] text-ink3">{timeAgo(a.at)}</span>
            </div>
          ))}
        </Card>

        <Card className="px-[26px] py-6">
          <SectionLabel>Role global</SectionLabel>
          <RoleLegend />
          <p className="mt-4 text-[12.5px] leading-normal text-ink2">
            Role global menentukan siapa yang boleh membuat proyek dan mengakses halaman ini. Hak di tiap proyek diatur
            PM lewat <b className="font-medium text-ink">Kelola anggota</b>.
          </p>
        </Card>
      </div>
    </>
  )
}

export function RoleLegend() {
  const rows = [
    { role: 'Admin', desc: 'Semua proyek, halaman Admin, pengaturan AI, tambah & kelola user' },
    { role: 'PM', desc: 'Melihat semua proyek, membuat proyek, jadi pengelola proyek yang ia buat' },
    { role: 'BOD', desc: 'Melihat semua proyek' },
    { role: 'Divisi', desc: 'FED, UI/UX, GD, MG, 3D, BD, HR, SOSMED: hanya proyek & task tempat ia di-assign' },
  ]
  return (
    <div>
      {rows.map((r) => (
        <div key={r.role} className="flex gap-3 border-b border-line py-2.5 last:border-0">
          <span className="w-12 shrink-0 text-sm font-medium">{r.role}</span>
          <span className="text-[13px] text-ink2">{r.desc}</span>
        </div>
      ))}
    </div>
  )
}
