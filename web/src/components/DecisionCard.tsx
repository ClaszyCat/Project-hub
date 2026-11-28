import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Decision } from '../api/types'
import { shortDate } from '../lib/format'
import { IconCheck, IconDoc } from './icons'

/** Kartu keputusan terverifikasi. Dipakai Overview, Decision History, dan Knowledge Search. */
export default function DecisionCard({
  d, superseded, note, className = 'mb-3.5',
}: {
  d: Pick<Decision, 'title' | 'reason' | 'verifiedAt' | 'verifiedBy' | 'momId' | 'momTitle'>
  superseded?: boolean
  note?: ReactNode
  className?: string
}) {
  const { id } = useParams() // dipakai di dalam /proyek/:id/*
  return (
    <div className={`rounded-[18px] bg-soft px-[22px] py-[18px] ${className}`}>
      <h4 className={`text-base font-medium ${superseded ? 'text-ink3 line-through' : ''}`}>{d.title}</h4>
      {(note || d.reason) && <p className="mb-2 mt-1 text-[13.5px] text-ink2">{note ?? d.reason}</p>}
      <div className="flex flex-wrap items-center gap-3.5 text-[13px] text-ink3">
        {!superseded && d.verifiedBy && (
          <span className="flex items-center gap-1 text-ok"><IconCheck size={15} />Diverifikasi {d.verifiedBy}</span>
        )}
        <span>{shortDate(d.verifiedAt)}</span>
        <Link to={`/proyek/${id}/mom/${d.momId}`} className="flex items-center gap-1 text-info">
          <IconDoc size={15} />{d.momTitle}
        </Link>
      </div>
    </div>
  )
}

