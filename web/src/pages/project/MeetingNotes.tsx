import { Link, useParams } from 'react-router-dom'
import { useMoms, useProject } from '../../api/hooks'
import type { MomSummary } from '../../api/types'
import { Card, ErrorBox, Pill, Spinner, buttonClass } from '../../components/ui'
import { IconDoc, IconPlus } from '../../components/icons'
import { longDate, momStatusLabel, momStatusTone } from '../../lib/format'

function meta(m: MomSummary): string {
  if (m.status === 'draft') return `${longDate(m.meetingDate)} · Draf, belum dianalisis`
  const parts = [longDate(m.meetingDate), `${m.participantCount} peserta`]
  if (m.hasFathom && m.hasTranscript) parts.push('Fathom + transkrip')
  else if (m.hasFathom) parts.push('Fathom')
  if (m.version > 1) parts.push(`v${m.version}`)
  return parts.join(' · ')
}

export default function MeetingNotes() {
  const { id } = useParams()
  const { data: project } = useProject(id)
  const { data: moms, isLoading, error } = useMoms(id)
  const canManage = project?.canManage ?? false

  if (isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error) return <ErrorBox message={error.message} />

  return (
    <>
      <Card className="overflow-hidden">
        {moms?.length === 0 && (
          <div className="px-6 py-12 text-center text-ink2">
            <p className="mb-4">{canManage ? 'Belum ada MoM di proyek ini.' : 'Belum ada MoM yang terbit.'}</p>
            {canManage && (
              <Link to="baru" className={buttonClass('dark')}><IconPlus />Buat MoM pertama</Link>
            )}
          </div>
        )}
        {moms?.map((m) => (
          <Link
            key={m.id}
            to={String(m.id)}
            className="flex items-center gap-4 border-b border-line px-6 py-[18px] last:border-0 hover:bg-soft"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-soft"><IconDoc /></span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[15px] font-medium">{m.title}</b>
              <small className="text-[12.5px] text-ink3">{meta(m)}</small>
            </div>
            {canManage && m.reviewCount > 0 && <Pill tone="warn">{m.reviewCount} item</Pill>}
            <Pill dot tone={momStatusTone[m.status]}>{momStatusLabel[m.status]}</Pill>
          </Link>
        ))}
      </Card>
      <p className="mt-4 text-[12.5px] text-ink2">
        {canManage
          ? 'Status MoM: Draf → Perlu review (sudah dianalisis AI) → Terbit (diverifikasi PM). Mengedit MoM yang sudah terbit membuat versi baru.'
          : 'Anda hanya melihat MoM yang sudah terbit.'}
      </p>
    </>
  )
}
