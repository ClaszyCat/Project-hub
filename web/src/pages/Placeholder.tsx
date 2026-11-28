import { Card } from '../components/ui'
import { IconSpark } from '../components/icons'

export default function Placeholder({ title, note }: { title: string; note?: string }) {
  return (
    <Card className="px-8 py-16 text-center text-ink2">
      <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-soft text-ink">
        <IconSpark size={26} />
      </div>
      <h3 className="mb-1 text-lg font-semibold text-ink">{title}</h3>
      <p className="text-sm">{note ?? 'Belum dikerjakan.'}</p>
    </Card>
  )
}
