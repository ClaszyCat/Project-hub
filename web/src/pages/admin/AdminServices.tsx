import { useState, type FormEvent } from 'react'
import {
  useAdminServices, useCreateService, useDeleteService, useReorderServices, useUpdateService,
} from '../../api/hooks'
import type { ServiceAdmin } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconPen, IconPlus, IconTrash } from '../../components/icons'

/** /dashboard/admin/layanan — layanan kantor yang bisa dipilih di form proyek. */
export default function AdminServices() {
  const { data, isLoading, error } = useAdminServices()
  const create = useCreateService()
  const update = useUpdateService()
  const reorder = useReorderServices()
  const del = useDeleteService()
  const [name, setName] = useState('')

  const active = data?.filter((s) => !s.archivedAt) ?? []
  const archived = data?.filter((s) => s.archivedAt) ?? []
  const busy = create.isPending || update.isPending || reorder.isPending || del.isPending
  const actionError = create.error ?? update.error ?? reorder.error ?? del.error

  const add = (e: FormEvent) => {
    e.preventDefault()
    create.mutate(name, { onSuccess: () => setName('') })
  }

  const move = (i: number, dir: -1 | 1) => {
    const ids = active.map((s) => s.id)
    const j = i + dir
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    reorder.mutate(ids)
  }

  return (
    <div className="max-w-[760px]">
      <Card className="mb-[22px] px-[30px] py-[26px]">
        <SectionLabel>Tambah layanan</SectionLabel>
        <form onSubmit={add} className="flex gap-2.5">
          <input className={`${fieldClass} flex-1`} value={name} onChange={(e) => setName(e.target.value)}
            placeholder="mis. Illustration" maxLength={60} aria-label="Nama layanan" />
          <Button type="submit" variant="dark" disabled={!name.trim() || busy}><IconPlus />Tambah</Button>
        </form>
        <p className="mt-3 text-[12.5px] text-ink2">Layanan aktif muncul sebagai pilihan saat membuat atau mengedit proyek, sesuai urutan di bawah.</p>
      </Card>

      {actionError && <div className="mb-4"><ErrorBox message={actionError.message} /></div>}
      {error && <ErrorBox message={error.message} />}
      {isLoading ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : (
        <>
          <Card className="mb-[22px] overflow-hidden">
            <div className="px-6 pt-5"><SectionLabel>Layanan aktif · {active.length}</SectionLabel></div>
            {active.length === 0 && <p className="px-6 pb-5 text-sm text-ink3">Belum ada layanan aktif.</p>}
            {active.map((s, i) => (
              <ServiceRow key={s.id} s={s} busy={busy}
                onMoveUp={i > 0 ? () => move(i, -1) : undefined}
                onMoveDown={i < active.length - 1 ? () => move(i, 1) : undefined}
                onRename={(n) => update.mutate({ id: s.id, name: n })}
                onArchive={() => update.mutate({ id: s.id, archived: true })}
                onDelete={() => confirm(`Hapus layanan “${s.name}”?`) && del.mutate(s.id)}
              />
            ))}
          </Card>

          {archived.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-6 pt-5"><SectionLabel>Diarsipkan · {archived.length}</SectionLabel></div>
              <p className="px-6 pb-3 text-[12.5px] text-ink2">
                Tidak bisa dipilih untuk proyek baru, tapi tetap tampil di proyek yang sudah memakainya.
              </p>
              {archived.map((s) => (
                <ServiceRow key={s.id} s={s} busy={busy}
                  onRename={(n) => update.mutate({ id: s.id, name: n })}
                  onRestore={() => update.mutate({ id: s.id, archived: false })}
                  onDelete={() => confirm(`Hapus layanan “${s.name}”?`) && del.mutate(s.id)}
                />
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  )
}

function ServiceRow({
  s, busy, onMoveUp, onMoveDown, onRename, onArchive, onRestore, onDelete,
}: {
  s: ServiceAdmin
  busy: boolean
  onMoveUp?: () => void
  onMoveDown?: () => void
  onRename: (name: string) => void
  onArchive?: () => void
  onRestore?: () => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(s.name)
  const used = s.projectCount > 0

  if (editing) {
    return (
      <form
        className="flex items-center gap-2 border-t border-line px-6 py-3"
        onSubmit={(e) => { e.preventDefault(); onRename(name); setEditing(false) }}
      >
        <input className={`${fieldClass} flex-1 py-2`} value={name} onChange={(e) => setName(e.target.value)}
          maxLength={60} autoFocus aria-label="Nama layanan" />
        <Button size="sm" type="button" onClick={() => { setName(s.name); setEditing(false) }}>Batal</Button>
        <Button size="sm" type="submit" variant="dark" disabled={!name.trim() || busy}>Simpan</Button>
      </form>
    )
  }

  return (
    <div className="flex items-center gap-3 border-t border-line px-6 py-3">
      {!s.archivedAt && (
        <div className="flex flex-col">
          <button type="button" className="px-1 text-[11px] leading-none text-ink3 hover:text-ink disabled:opacity-20"
            disabled={!onMoveUp || busy} onClick={onMoveUp} aria-label={`Naikkan ${s.name}`}>▲</button>
          <button type="button" className="px-1 text-[11px] leading-none text-ink3 hover:text-ink disabled:opacity-20"
            disabled={!onMoveDown || busy} onClick={onMoveDown} aria-label={`Turunkan ${s.name}`}>▼</button>
        </div>
      )}
      <span className={`flex-1 font-medium ${s.archivedAt ? 'text-ink2' : ''}`}>{s.name}</span>
      <Pill>{used ? `${s.projectCount} proyek` : 'Belum dipakai'}</Pill>
      <Button size="sm" disabled={busy} onClick={() => setEditing(true)} aria-label={`Ganti nama ${s.name}`}>
        <IconPen size={14} />
      </Button>
      {onArchive && <Button size="sm" disabled={busy} onClick={onArchive}>Arsipkan</Button>}
      {onRestore && <Button size="sm" disabled={busy} onClick={onRestore}>Aktifkan</Button>}
      <Button size="sm" disabled={busy || used} onClick={onDelete}
        title={used ? 'Masih dipakai proyek, arsipkan saja' : 'Hapus permanen'} aria-label={`Hapus ${s.name}`}>
        <IconTrash size={14} />
      </Button>
    </div>
  )
}
