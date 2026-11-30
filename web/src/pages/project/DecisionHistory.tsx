import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useDecisions, useProjectMomSearch } from '../../api/hooks'
import type { HistoryDecision, MomHit } from '../../api/types'
import DecisionCard from '../../components/DecisionCard'
import { IconDoc, IconSearch, IconX } from '../../components/icons'
import { Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { longDate, momStatusLabel, momStatusTone, shortDate } from '../../lib/format'

export default function DecisionHistory() {
  const { id } = useParams()
  const { data, isLoading, error } = useDecisions(id)
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 220)
    return () => clearTimeout(t)
  }, [q])
  const term = debounced.trim()
  const searching = term.length >= 2
  const search = useProjectMomSearch(id, debounced)

  if (isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error) return <ErrorBox message={error.message} />

  const all = data ?? []
  const active = all.filter((d) => !d.supersededById).length
  const replaced = all.length - active
  const decisions = searching ? all.filter((d) => matches(d, term)) : all

  return (
    <div className="flex flex-col gap-5">
      <div className="flex w-full items-center gap-2 rounded-full border border-line bg-panel px-[18px] py-2.5 text-ink3 focus-within:border-ink3">
        <IconSearch />
        <input
          type="search"
          aria-label="Cari kata kunci di MoM proyek ini"
          className="flex-1 bg-transparent text-ink outline-none placeholder:text-ink3 [&::-webkit-search-cancel-button]:hidden"
          placeholder="Cari kata kunci di MoM proyek ini"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQ('')}
        />
        {q && (
          <button type="button" aria-label="Hapus pencarian" className="rounded-full p-1 hover:text-ink" onClick={() => setQ('')}>
            <IconX size={16} />
          </button>
        )}
      </div>

      {searching && <MomResults hits={search.data} loading={search.isFetching && !search.data} error={search.error?.message} term={term} projectId={id!} />}

      <Card className="px-[34px] py-[30px]">
        <SectionLabel>
          {searching
            ? `Keputusan yang memuat “${term}” · ${decisions.length}`
            : <>Timeline keputusan · {active} berlaku{replaced > 0 && `, ${replaced} digantikan`}</>}
        </SectionLabel>
        {all.length === 0 && (
          <p className="text-sm text-ink3">Belum ada keputusan terverifikasi. Keputusan muncul di sini setelah MoM diterbitkan.</p>
        )}
        {all.length > 0 && decisions.length === 0 && (
          <p className="text-sm text-ink3">Tidak ada keputusan yang cocok.</p>
        )}
        {/* Garis timeline: titik hitam = berlaku, titik abu = sudah digantikan */}
        <div className="relative pl-[26px] before:absolute before:bottom-1.5 before:left-[7px] before:top-1.5 before:w-0.5 before:bg-line">
          {decisions.map((d) => {
            const old = !!d.supersededById
            return (
              <div
                key={d.id}
                className={`relative mb-[18px] before:absolute before:-left-6 before:top-5 before:h-3 before:w-3 before:rounded-full before:border-2 before:bg-panel ${
                  old ? 'before:border-ink3' : 'before:border-ink'
                }`}
              >
                <DecisionCard
                  d={d}
                  superseded={old}
                  className=""
                  note={
                    old ? (
                      <>Digantikan oleh “{d.supersededByTitle}” pada {shortDate(d.supersededAt)}.</>
                    ) : d.supersedesTitle ? (
                      <>
                        {d.reason && <>{d.reason} </>}
                        <span className="text-ink3">Menggantikan “{d.supersedesTitle}”.</span>
                      </>
                    ) : undefined
                  }
                />
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

/** Semua kata kunci (awalan kata) harus ada di judul, alasan, atau judul MoM. */
function matches(d: HistoryDecision, term: string) {
  const hay = words(`${d.title} ${d.reason} ${d.momTitle}`)
  return words(term).every((w) => hay.some((h) => h.startsWith(w)))
}

function words(s: string) {
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

function MomResults({ hits, loading, error, term, projectId }: {
  hits?: MomHit[]; loading: boolean; error?: string; term: string; projectId: string
}) {
  return (
    <Card className="px-[34px] py-[26px]">
      <SectionLabel>MoM yang memuat “{term}”{hits && ` · ${hits.length}`}</SectionLabel>
      {loading && <div className="grid place-items-center py-6"><Spinner /></div>}
      {error && <ErrorBox message={error} />}
      {hits?.length === 0 && <p className="text-sm text-ink3">Tidak ada MoM di proyek ini yang memuat kata kunci tersebut.</p>}
      <ul className="flex flex-col gap-2.5">
        {hits?.map((h) => (
          <li key={h.id}>
            <Link
              to={`/proyek/${projectId}/mom/${h.id}`}
              className="block rounded-[18px] bg-soft px-[22px] py-4 hover:bg-line/60 focus-visible:outline-2 focus-visible:outline-info"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex items-center gap-1.5 font-medium text-ink"><IconDoc size={15} />{h.title}</span>
                <span className="text-[13px] text-ink3">{longDate(h.meetingDate)}</span>
                {h.status !== 'published' && <Pill tone={momStatusTone[h.status]}>{momStatusLabel[h.status]}</Pill>}
              </div>
              {h.snippet.includes('\u0001') && <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink2"><Snippet text={h.snippet} /></p>}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Render potongan dari ts_headline: teks di antara \u0001 dan \u0002 disorot. Tanpa innerHTML. */
function Snippet({ text }: { text: string }) {
  return (
    <>
      {text.split('\u0001').map((part, i) => {
        if (i === 0) return <span key={i}>{part}</span>
        const [hit, rest = ''] = part.split('\u0002')
        return (
          <span key={i}>
            <mark className="rounded bg-warnbg px-0.5 text-warn">{hit}</mark>{rest}
          </span>
        )
      })}
    </>
  )
}
