import { useState } from 'react'
import { useRemoveMember, useUpsertMember, useUsers } from '../api/hooks'
import type { ProjectDetail, ProjectRole } from '../api/types'
import Modal, { fieldClass } from './Modal'
import { Avatar, Button, ErrorBox } from './ui'
import { useDialog } from './ConfirmDialog'

export default function MembersModal({
  open, onClose, project,
}: {
  open: boolean
  onClose: () => void
  project: ProjectDetail
}) {
  const { data: users } = useUsers(open)
  const upsert = useUpsertMember(project.id)
  const remove = useRemoveMember(project.id)
  const dialog = useDialog()
  const [newUser, setNewUser] = useState('')
  const [newRole, setNewRole] = useState<ProjectRole>('staf')

  const memberIds = new Set(project.members.map((m) => m.id))
  const candidates = (users ?? []).filter((u) => !memberIds.has(u.id))
  const pmCount = project.members.filter((m) => m.role === 'pm').length
  const error = upsert.error ?? remove.error
  const busy = upsert.isPending || remove.isPending

  const add = () => {
    if (!newUser) return
    upsert.mutate({ userId: newUser, role: newRole }, { onSuccess: () => setNewUser('') })
  }

  return (
    <Modal open={open} onClose={onClose} title="Kelola anggota" width={600}>
      <div className="mb-5">
        {project.members.map((m) => {
          const lastPM = m.role === 'pm' && pmCount === 1
          return (
            <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3 last:border-0">
              <Avatar text={m.initials} />
              <b className="flex-1 font-medium">{m.name}</b>
              <select
                className="rounded-full border border-line bg-panel px-3 py-1.5 text-[13px] disabled:opacity-50"
                value={m.role}
                disabled={busy || lastPM}
                title={lastPM ? 'Proyek harus punya minimal satu PM' : undefined}
                onChange={(e) => upsert.mutate({ userId: m.id, role: e.target.value as ProjectRole })}
                aria-label={`Role ${m.name}`}
              >
                <option value="pm">PM pengelola</option>
                <option value="staf">Staf</option>
              </select>
              <Button
                size="sm"
                disabled={busy || lastPM}
                title={lastPM ? 'Proyek harus punya minimal satu PM' : undefined}
                onClick={async () => {
                  if (await dialog.confirm({
                    title: `Keluarkan ${m.name}?`,
                    message: 'Akses ke proyek ini dicabut. Riwayat MoM dan keputusan yang melibatkan anggota ini tetap tersimpan.',
                    confirmLabel: 'Keluarkan',
                  })) remove.mutate(m.id)
                }}
              >
                Keluarkan
              </Button>
            </div>
          )
        })}
      </div>

      <div className="mb-1.5 text-[13px] font-medium text-ink2">Tambah anggota</div>
      <div className="flex flex-wrap gap-2.5">
        <select className={`${fieldClass} min-w-0 flex-1 basis-full sm:basis-0`} value={newUser} onChange={(e) => setNewUser(e.target.value)}>
          <option value="">Pilih karyawan…</option>
          {candidates.map((u) => (
            <option key={u.id} value={u.id}>{u.name} · {u.email}</option>
          ))}
        </select>
        <select
          className={`${fieldClass} min-w-0 flex-1 sm:w-[150px] sm:flex-none`}
          value={newRole}
          onChange={(e) => setNewRole(e.target.value as ProjectRole)}
        >
          <option value="staf">Staf</option>
          <option value="pm">PM pengelola</option>
        </select>
        <Button variant="dark" onClick={add} disabled={!newUser || busy}>Tambah</Button>
      </div>

      {error && <div className="mt-4"><ErrorBox message={error.message} /></div>}

      <p className="mt-4 text-[12.5px] leading-normal text-ink2">
        <b className="font-medium text-ink">PM pengelola</b> membuat dan memverifikasi MoM.{' '}
        <b className="font-medium text-ink">Staf</b> dapat berkomentar, menambah link file, dan menandai action item.
        {project.visibility !== 'internal' && ` Proyek ini ${project.visibility === 'client' ? 'Client' : 'Restricted'}: hanya anggota yang bisa melihatnya.`}
      </p>
    </Modal>
  )
}
