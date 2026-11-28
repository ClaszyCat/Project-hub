import { Card } from '../../components/ui'
import { IconUsers } from '../../components/icons'

/** Placeholder: fitur undangan dikerjakan setelah demo (docs/PLAN.md bagian 8). */
export default function AdminInvites() {
  return (
    <Card className="px-8 py-16 text-center text-ink2">
      <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-soft text-ink">
        <IconUsers size={26} />
      </div>
      <h3 className="mb-1 text-lg font-semibold text-ink">Undangan user, segera hadir</h3>
      <p className="mx-auto max-w-md text-sm">
        Project Hub dipakai internal dan invite-only. Admin akan bisa membuat link undangan sekali pakai (berlaku 7 hari),
        menentukan role global, dan menonaktifkan user yang keluar.
      </p>
    </Card>
  )
}
