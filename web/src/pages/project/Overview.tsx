import { Link, useParams } from 'react-router-dom'
import { useProject } from '../../api/hooks'
import type { DocLink } from '../../api/types'
import { Avatar, Card, Pill, SectionLabel, buttonClass } from '../../components/ui'
import {
  IconArrow, IconCheck, IconDoc, IconExt, IconFigma, IconGlobe, IconLink, IconLock,
  IconNotion, IconPlus, IconSpark, IconVideo,
} from '../../components/icons'
import { shortDate } from '../../lib/format'

function LinkIcon({ kind }: { kind: DocLink['kind'] }) {
  if (kind === 'figma') return <IconFigma />
  if (kind === 'notion') return <IconNotion />
  if (kind === 'fathom') return <IconVideo />
  return <IconLink />
}

export default function Overview() {
  const { id } = useParams()
  const { data: p } = useProject(id) // sudah di-cache oleh ProjectLayout
  if (!p) return null

  return (
    <>
      {/* Masukan #1: teks hak akses konsisten dengan kartu anggota */}
      <div className="mb-[18px] flex items-start gap-3.5 rounded-[20px] bg-soft px-[22px] py-[18px]">
        {p.visibility === 'internal' ? <IconGlobe /> : <IconLock />}
        <div>
          <b className="font-semibold">
            {p.visibility === 'internal' ? 'Terbuka untuk seluruh karyawan Dipa Inhouse' : 'Hanya untuk anggota proyek'}
          </b>
          <p className="mt-0.5 text-[13.5px] text-ink2">
            {p.visibility === 'internal' && 'Semua karyawan dapat membaca. '}
            <b className="font-medium text-ink">PM pengelola</b> membuat dan memverifikasi MoM.{' '}
            <b className="font-medium text-ink">Anggota proyek</b> dapat berkomentar, menambah link file, dan menandai
            action item selesai.
          </p>
        </div>
      </div>

      {p.canManage && p.reviewCount > 0 && (
        <div className="mb-[22px] flex items-center gap-3.5 rounded-[20px] bg-warnbg px-[22px] py-3.5">
          <span className="text-warn"><IconSpark /></span>
          <div className="flex-1">
            <b className="font-semibold">{p.reviewCount} item hasil AI menunggu verifikasi</b>
          </div>
          <Link to="mom" className={buttonClass('dark', 'sm')}>
            Review sekarang <IconArrow size={15} />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-[1fr_370px] items-start gap-[22px]">
        <Card className="px-[34px] py-[30px]">
          <SectionLabel>Deskripsi</SectionLabel>
          <p className="mb-[30px] text-base leading-relaxed">{p.description || '—'}</p>

          <SectionLabel
            right={
              <Link to="keputusan" className="flex items-center gap-1 text-sm font-medium">
                Lihat semua <IconArrow size={15} />
              </Link>
            }
          >
            Keputusan terakhir
          </SectionLabel>
          {p.recentDecisions.length === 0 && <p className="text-sm text-ink3">Belum ada keputusan terverifikasi.</p>}
          {p.recentDecisions.map((d) => (
            <div key={d.id} className="mb-3.5 rounded-[18px] bg-soft px-[22px] py-[18px]">
              <h4 className="text-base font-medium">{d.title}</h4>
              {d.reason && <p className="mb-2 mt-1 text-[13.5px] text-ink2">{d.reason}</p>}
              <div className="flex flex-wrap items-center gap-3.5 text-[13px] text-ink3">
                <span className="flex items-center gap-1 text-ok">
                  <IconCheck size={15} />Diverifikasi {d.verifiedBy}
                </span>
                <span>{shortDate(d.verifiedAt)}</span>
                <Link to={`mom/${d.momId}`} className="flex items-center gap-1 text-info">
                  <IconDoc size={15} />{d.momTitle}
                </Link>
              </div>
            </div>
          ))}
        </Card>

        <div className="flex flex-col gap-[18px]">
          <Card className="px-[26px] py-6">
            <SectionLabel>Layanan</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {p.services.map((s) => (
                <span key={s} className="rounded-full bg-soft px-[15px] py-[7px] text-[13.5px] font-medium">{s}</span>
              ))}
            </div>
          </Card>

          <Card className="px-[26px] py-6">
            <SectionLabel>Referensi dokumen</SectionLabel>
            {p.links.length === 0 && <p className="text-sm text-ink3">Belum ada link.</p>}
            {p.links.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-2.5 font-medium">
                <LinkIcon kind={l.kind} />
                <span className="flex-1 text-sm">{l.label}</span>
                <span className="text-ink3"><IconExt size={16} /></span>
              </a>
            ))}
            {p.canContribute && (
              <button className="flex items-center gap-2 pt-2 text-[13.5px] text-ink2">
                <IconPlus size={16} />Tambah link
              </button>
            )}
          </Card>

          <Card className="px-[26px] py-6">
            <SectionLabel>Anggota proyek</SectionLabel>
            {p.members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2">
                <Avatar text={m.initials} />
                <div>
                  <b className="block font-medium">{m.name}</b>
                  <span className="text-[12.5px] text-ink3">
                    {m.role === 'pm' ? 'PM pengelola · buat & verifikasi MoM' : 'Staf · komentar, file, action item'}
                  </span>
                </div>
                {m.role === 'pm' && <span className="ml-auto"><Pill tone="info">Pengelola</Pill></span>}
              </div>
            ))}
            <p className="mt-3 text-[12.5px] leading-normal text-ink2">Karyawan di luar daftar ini hanya dapat membaca.</p>
          </Card>
        </div>
      </div>
    </>
  )
}
