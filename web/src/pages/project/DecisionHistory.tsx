import { useParams } from 'react-router-dom'
import { useDecisions } from '../../api/hooks'
import DecisionCard from '../../components/DecisionCard'
import { Card, ErrorBox, SectionLabel, Spinner } from '../../components/ui'
import { shortDate } from '../../lib/format'

export default function DecisionHistory() {
  const { id } = useParams()
  const { data, isLoading, error } = useDecisions(id)

  if (isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error) return <ErrorBox message={error.message} />

  const active = data?.filter((d) => !d.supersededById).length ?? 0
  const replaced = (data?.length ?? 0) - active

  return (
    <Card className="px-[34px] py-[30px]">
      <SectionLabel>
        Timeline keputusan · {active} berlaku{replaced > 0 && `, ${replaced} digantikan`}
      </SectionLabel>
      {data?.length === 0 && (
        <p className="text-sm text-ink3">Belum ada keputusan terverifikasi. Keputusan muncul di sini setelah MoM diterbitkan.</p>
      )}
      {/* Garis timeline: titik hitam = berlaku, titik abu = sudah digantikan */}
      <div className="relative pl-[26px] before:absolute before:bottom-1.5 before:left-[7px] before:top-1.5 before:w-0.5 before:bg-line">
        {data?.map((d) => {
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
  )
}
