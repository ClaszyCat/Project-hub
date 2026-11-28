import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useSearch } from '../../api/hooks'
import type { SearchHit } from '../../api/types'
import { Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconSearch } from '../../components/icons'
import { shortDate } from '../../lib/format'

const kindLabel: Record<SearchHit['kind'], string> = {
  decision: 'Keputusan',
  action: 'Action item',
  mom: 'MoM',
}

/** Ubah "[[kata]]" dari ts_headline jadi <mark>. Teks lain tetap teks biasa (aman dari HTML). */
function Highlight({ text }: { text: string }) {
  const parts = text.split(/\[\[|\]\]/)
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className="rounded bg-warnbg px-0.5 text-ink">{p}</mark> : p))}</>
}

export default function KnowledgeSearch() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const [input, setInput] = useState(params.get('q') ?? '')
  const [q, setQ] = useState(input)

  // Debounce 250 ms; kata kunci disimpan di URL supaya bisa dibagikan.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(input)
      setParams(input.trim() ? { q: input.trim() } : {}, { replace: true })
    }, 250)
    return () => clearTimeout(t)
  }, [input, setParams])

  const { data, isFetching, error } = useSearch(id, q)
  const ready = q.trim().length >= 2

  return (
    <>
      <div className="mb-[18px] flex max-w-[560px] items-center gap-2 rounded-full border border-line bg-panel px-[18px] py-2.5 text-ink3">
        <IconSearch />
        <input
          className="flex-1 bg-transparent text-ink outline-none placeholder:text-ink3"
          placeholder="Cari di MoM dan keputusan, mis. “warna aksen”"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoFocus
          aria-label="Cari"
        />
        {isFetching && <span className="scale-75"><Spinner /></span>}
      </div>

      {error && <ErrorBox message={error.message} />}

      {!ready ? (
        <p className="text-sm text-ink3">Ketik minimal 2 huruf. Pencarian mencakup keputusan, action item, dan isi MoM (note + transkrip).</p>
      ) : data && (
        <Card className="px-[34px] py-[30px]">
          <SectionLabel>{data.length === 0 ? 'Tidak ada hasil' : `${data.length} hasil`}</SectionLabel>
          {data.length === 0 && (
            <p className="text-sm text-ink3">Coba kata lain, atau cek ejaan. Pencarian mencocokkan awalan kata, mis. “warn” menemukan “warna”.</p>
          )}
          {data.map((h) => (
            <Link
              key={`${h.kind}-${h.id}`}
              to={`../mom/${h.momId}`}
              relative="path"
              className="mb-3 block rounded-[18px] bg-soft px-[22px] py-4 hover:bg-soft2"
            >
              <div className="mb-1 flex items-center gap-2">
                <Pill tone={h.kind === 'decision' ? 'info' : 'soft'}>{kindLabel[h.kind]}</Pill>
                {h.superseded && <Pill>Sudah digantikan</Pill>}
                <span className="ml-auto text-[12.5px] text-ink3">{shortDate(h.date)}</span>
              </div>
              <h4 className={`font-medium ${h.superseded ? 'text-ink3 line-through' : ''}`}>{h.title}</h4>
              {h.snippet && h.snippet !== h.title && (
                <p className="mt-1 text-[13.5px] text-ink2"><Highlight text={h.snippet} /></p>
              )}
              {h.kind !== 'mom' && <p className="mt-1 text-[12.5px] text-info">{h.momTitle}</p>}
            </Link>
          ))}
        </Card>
      )}
    </>
  )
}
