import { useState } from 'react'
import { useRemoveMember, useUpsertMember, useUsers } from '../api/hooks'
import type { ProjectDetail, ProjectRole } from '../api/types'
import Modal from './Modal'
import Dropdown, { type DropdownOption } from './Dropdown'
import { Avatar, Button, ErrorBox } from './ui'
import { useDialog } from './ConfirmDialog'
import { roleMeta } from '../lib/roles'

const ROLE_OPTIONS: DropdownOption<ProjectRole>[] = [
  { value: 'pm', label: 'PM pengelola', hint: 'Membuat & memverifikasi MoM' },
  { value: 'staf', label: 'Anggota', hint: 'Lihat proyek, komentar, link file, centang action item' },
]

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
  // Pilih beberapa karyawan sekaligus; semua masuk sebagai Anggota, role bisa diganti di daftar di atas.
  const [picked, setPicked] = useState<string[]>([])
  const [adding, setAdding] = useState(false)

  const memberIds = new Set(project.members.map((m) => m.id))
  const candidates = (users ?? []).filter((u) => !memberIds.has(u.id))
  const pmCount = project.members.filter((m) => m.role === 'pm').length
  const error = upsert.error ?? remove.error
  const busy = upsert.isPending || remove.isPending || adding
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const add = async () => {
    if (!picked.length) return
    setAdding(true)
    try {
      for (const id of picked) {
        await upsert.mutateAsync({ userId: id, role: 'staf' })
        setPicked((p) => p.filter((x) => x !== id))
      }
    } catch {
      // error tampil lewat upsert.error; yang belum berhasil tetap terpilih
    } finally {
      setAdding(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Kelola anggota" width={600}>
      <div className="mb-5">
        {project.members.map((m) => {
          const lastPM = m.role === 'pm' && pmCount === 1
          return (
            <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3 last:border-0">
              <Avatar text={m.initials} />
              <div className="min-w-0 flex-1">
                <b className="block truncate font-medium">{m.name}</b>
                <span className="text-[12.5px] text-ink3">{roleMeta[m.globalRole]?.label ?? m.globalRole}</span>
              </div>
              <Dropdown
                size="sm"
                label={`Role ${m.name}`}
                value={m.role}
                options={ROLE_OPTIONS}
                disabled={busy || lastPM}
                title={lastPM ? 'Proyek harus punya minimal satu PM' : undefined}
                onChange={(role) => role !== m.role && upsert.mutate({ userId: m.id, role })}
                menuWidth={260}
              />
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
      <div className="flex gap-2.5">
        <Dropdown
          className="min-w-0 flex-1"
          label="Karyawan"
          placeholder="Pilih karyawan…"
          searchable
          emptyText={candidates.length ? 'Tidak ada yang cocok' : 'Semua karyawan sudah jadi anggota'}
          value=""
          multiple={{
            values: picked,
            summary: (p) => (p.length <= 2 ? p.map((o) => o.label).join(', ') : `${p[0].label}, ${p[1].label} +${p.length - 2} lainnya`),
          }}
          onChange={toggle}
          options={candidates.map((u) => ({
            value: u.id,
            label: u.name,
            hint: `${roleMeta[u.role]?.short ?? u.role} · ${u.email}`,
            icon: <Avatar text={u.initials} size={28} />,
          }))}
        />
        <Button variant="dark" className="shrink-0" onClick={add} disabled={!picked.length || busy}>
          {adding ? 'Menambahkan…' : picked.length > 1 ? `Tambah (${picked.length})` : 'Tambah'}
        </Button>
      </div>
      <p className="mt-1.5 text-[12px] text-ink3">Bisa pilih beberapa sekaligus. Semua ditambahkan sebagai Anggota; ubah role-nya di daftar di atas.</p>

      {error && <div className="mt-4"><ErrorBox message={error.message} /></div>}

      <p className="mt-4 text-[12.5px] leading-normal text-ink2">
        <b className="font-medium text-ink">PM pengelola</b> membuat dan memverifikasi MoM.{' '}
        <b className="font-medium text-ink">Anggota</b> dapat melihat proyek, berkomentar, menambah link file, dan menandai action item.
        {' '}Selain Admin, PM, dan BOD, hanya anggota yang bisa melihat proyek ini beserta task-nya.
      </p>
    </Modal>
  )
}
