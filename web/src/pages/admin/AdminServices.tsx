import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  useAdminServices, useCreateService, useDeleteService, useReorderServices, useServiceCoverage,
  useServiceProjects, useUpdateService,
} from '../../api/hooks'
import type { ServiceAdmin, ServiceProject } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconArrow, IconPen, IconPlus, IconTrash } from '../../components/icons'
import { VisibilityIcon, visibilityMeta } from '../../lib/visibility'
import { useDialog } from '../../components/ConfirmDialog'
import { statusLabel, statusTone, timeAgo } from '../../lib/format'

/**
 * /dashboard/admin/layanan
 * Kiri: tambah + daftar layanan (pilih satu). Kanan: proyek yang memakai layanan terpilih,
 * atau ringkasan pemakaian kalau belum ada yang dipilih.
 */
export default function AdminServices() {
  const { data, isLoading, error } = useAdminServices()
  const create = useCreateService()
  const update = useUpdateService()
  const reorder = useReorderServices()
  const del = useDeleteService()
  const dialog = useDialog()
  const [name, setName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const active = data?.filter((s) => !s.archivedAt) ?? []
  const archived = data?.filter((s) => s.archivedAt) ?? []
  const selected = data?.find((s) => s.id === selectedId) ?? null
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

  const rowProps = (s: ServiceAdmin) => ({
    s,
    busy,
    selected: s.id === selectedId,
    onSelect: () => setSelectedId(s.id === selectedId ? null : s.id),
    onRename: (n: string) => update.mutate({ id: s.id, name: n }),
    onDelete: async () => {
      if (await dialog.confirm({ title: 'Hapus layanan?', message: <>Layanan <b className="font-medium text-ink">“{s.name}”</b> akan dihapus.</> })) {
        del.mutate(s.id, { onSuccess: () => s.id === selectedId && setSelectedId(null) })
      }
    },
  })

  return (
    <div className="grid grid-cols-1 items-start gap-[22px] xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex min-w-0 flex-col gap-[22px]">
        <Card className="px-5 py-5 sm:px-[30px] sm:py-[22px]">
          <form onSubmit={add} className="flex flex-wrap items-center gap-2.5">
            <input className={`${fieldClass} min-w-[220px] flex-1`} value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Nama layanan baru, mis. Illustration" maxLength={60} aria-label="Nama layanan baru" />
            <Button type="submit" variant="dark" disabled={!name.trim() || busy}><IconPlus />Tambah layanan</Button>
          </form>
          <p className="mt-2.5 text-[12.5px] text-ink3">
            Layanan aktif jadi pilihan di form proyek, sesuai urutan di bawah. Klik layanan untuk melihat proyek yang memakainya.
          </p>
        </Card>

        {actionError && <ErrorBox message={actionError.message} />}
        {error && <ErrorBox message={error.message} />}

        {isLoading ? (
          <Card className="grid place-items-center py-16"><Spinner /></Card>
        ) : (
          <>
            <Card className="overflow-hidden">
              <div className="flex items-center px-6 pt-5">
                <div className="flex-1"><SectionLabel>Layanan aktif · {active.length}</SectionLabel></div>
              </div>
              {active.length === 0 && <p className="px-6 pb-5 text-sm text-ink3">Belum ada layanan aktif. Tambahkan di atas.</p>}
              {active.map((s, i) => (
                <ServiceRow key={s.id} {...rowProps(s)}
                  onMoveUp={i > 0 ? () => move(i, -1) : undefined}
                  onMoveDown={i < active.length - 1 ? () => move(i, 1) : undefined}
                  onToggleArchive={() => update.mutate({ id: s.id, archived: true })}
                />
              ))}
            </Card>

            {archived.length > 0 && (
              <Card className="overflow-hidden">
                <div className="px-6 pt-5"><SectionLabel>Diarsipkan · {archived.length}</SectionLabel></div>
                <p className="-mt-1.5 px-6 pb-3 text-[12.5px] text-ink3">
                  Tidak bisa dipilih untuk proyek baru, tetap tampil di proyek yang sudah memakainya.
                </p>
                {archived.map((s) => (
                  <ServiceRow key={s.id} {...rowProps(s)}
                    onToggleArchive={() => update.mutate({ id: s.id, archived: false })} />
                ))}
              </Card>
            )}
          </>
        )}
      </div>

      <aside className="flex flex-col gap-[18px] xl:sticky xl:top-[84px]">
        {selected ? (
          <ServiceDetail s={selected} onClose={() => setSelectedId(null)} />
        ) : (
          <UsageOverview services={active} onSelect={setSelectedId} />
        )}
      </aside>
    </div>
  )
}

function ServiceRow({
  s, busy, selected, onSelect, onMoveUp, onMoveDown, onRename, onToggleArchive, onDelete,
}: {
  s: ServiceAdmin
  busy: boolean
  selected: boolean
  onSelect: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
  onRename: (name: string) => void
  onToggleArchive: () => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(s.name)
  const used = s.projectCount > 0

  if (editing) {
    return (
      <form className="flex items-center gap-2 border-t border-line px-6 py-3"
        onSubmit={(e) => { e.preventDefault(); onRename(name); setEditing(false) }}>
        <input className={`${fieldClass} flex-1 py-2`} value={name} onChange={(e) => setName(e.target.value)}
          maxLength={60} autoFocus aria-label="Nama layanan" />
        <Button size="sm" type="button" onClick={() => { setName(s.name); setEditing(false) }}>Batal</Button>
        <Button size="sm" type="submit" variant="dark" disabled={!name.trim() || busy}>Simpan</Button>
      </form>
    )
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5 sm:gap-3 sm:px-6 ${selected ? 'bg-soft' : 'hover:bg-soft/60'}`}>
      {!s.archivedAt && (
        <div className="flex flex-col">
          <button type="button" className="grid h-6 w-8 place-items-center text-[11px] leading-none text-ink3 hover:text-ink disabled:opacity-20"
            disabled={!onMoveUp || busy} onClick={onMoveUp} aria-label={`Naikkan ${s.name}`}>▲</button>
          <button type="button" className="grid h-6 w-8 place-items-center text-[11px] leading-none text-ink3 hover:text-ink disabled:opacity-20"
            disabled={!onMoveDown || busy} onClick={onMoveDown} aria-label={`Turunkan ${s.name}`}>▼</button>
        </div>
      )}
      <button type="button" onClick={onSelect} aria-pressed={selected}
        className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left">
        <span className={`truncate font-medium ${s.archivedAt ? 'text-ink2' : ''}`}>{s.name}</span>
        <span className="shrink-0 text-[12.5px] text-ink3">{used ? `${s.projectCount} proyek` : 'Belum dipakai'}</span>
        {selected && <span className="ml-auto text-ink2"><IconArrow size={15} /></span>}
      </button>
      <Button size="sm" disabled={busy} onClick={() => setEditing(true)} aria-label={`Ganti nama ${s.name}`} title="Ganti nama">
        <IconPen size={14} />
      </Button>
      <Button size="sm" disabled={busy} onClick={onToggleArchive}>{s.archivedAt ? 'Aktifkan' : 'Arsipkan'}</Button>
      <Button size="sm" disabled={busy || used} onClick={onDelete}
        title={used ? 'Masih dipakai proyek, arsipkan saja' : 'Hapus permanen'} aria-label={`Hapus ${s.name}`}>
        <IconTrash size={14} />
      </Button>
    </div>
  )
}

function ProjectRow({ p }: { p: ServiceProject }) {
  return (
    <Link to={`/proyek/${p.id}`} className="flex items-start gap-3 border-t border-line px-6 py-3 hover:bg-soft">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-medium">{p.name}</span>
          {p.visibility !== 'internal' && <span className="text-ink3" title={visibilityMeta[p.visibility].label}><VisibilityIcon v={p.visibility} size={13} /></span>}
        </div>
        <div className="truncate text-[12.5px] text-ink3">{p.visibility === 'client' && p.client ? `${p.client} · ` : ''}PM {p.pm ?? '—'}</div>
      </div>
      <Pill dot tone={statusTone[p.status]}>{statusLabel[p.status]}</Pill>
    </Link>
  )
}

function ServiceDetail({ s, onClose }: { s: ServiceAdmin; onClose: () => void }) {
  const { data, isLoading, error } = useServiceProjects(s.id)
  const activeCount = data?.filter((p) => p.status === 'aktif').length ?? 0

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3 px-6 pb-4 pt-5">
        <div className="min-w-0 flex-1">
          <div className="mb-1 text-[11.5px] uppercase tracking-[0.18em] text-ink2">Layanan</div>
          <h2 className="truncate text-xl font-semibold">{s.name}</h2>
          <p className="mt-1 text-[13px] text-ink2">
            {s.archivedAt ? `Diarsipkan ${timeAgo(s.archivedAt)}. ` : ''}
            {s.projectCount === 0
              ? 'Belum dipakai proyek mana pun, aman dihapus.'
              : `Dipakai ${s.projectCount} proyek${activeCount ? `, ${activeCount} masih aktif` : ''}.`}
          </p>
        </div>
        <Button size="sm" onClick={onClose} aria-label="Tutup detail">Tutup</Button>
      </div>
      {s.projectCount > 0 && !s.archivedAt && activeCount > 0 && (
        <p className="mx-6 mb-4 rounded-2xl bg-warnbg px-4 py-2.5 text-[12.5px] text-warn">
          Kalau diarsipkan, proyek aktif di bawah tetap memakai layanan ini, tapi proyek baru tidak bisa memilihnya.
        </p>
      )}
      {error && <div className="px-6 pb-4"><ErrorBox message={error.message} /></div>}
      {isLoading ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : (
        data?.map((p) => <ProjectRow key={p.id} p={p} />)
      )}
    </Card>
  )
}

function UsageOverview({ services, onSelect }: { services: ServiceAdmin[]; onSelect: (id: string) => void }) {
  const coverage = useServiceCoverage()
  const total = coverage.data?.totalProjects ?? 0
  const max = Math.max(1, ...services.map((s) => s.projectCount))

  return (
    <>
      <Card className="px-6 py-5">
        <SectionLabel right={<span className="text-[12px] text-ink3">dari {total} proyek</span>}>Pemakaian layanan</SectionLabel>
        {services.length === 0 && <p className="text-sm text-ink3">Belum ada layanan aktif.</p>}
        <div className="flex flex-col gap-1">
          {services.map((s) => (
            <button key={s.id} type="button" onClick={() => onSelect(s.id)}
              className="-mx-2 rounded-xl px-2 py-1.5 text-left hover:bg-soft">
              <div className="mb-1 flex items-baseline justify-between gap-3 text-[13.5px]">
                <span className="truncate">{s.name}</span>
                <span className="shrink-0 tabular-nums text-ink2">{s.projectCount}</span>
              </div>
              {/* Panjang batang = jumlah proyek, relatif ke layanan terbanyak */}
              <div className="h-1.5 overflow-hidden rounded-full bg-soft" aria-hidden>
                <div className="h-full rounded-full bg-ink" style={{ width: `${(s.projectCount / max) * 100}%` }} />
              </div>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-ink3">Satu proyek bisa memakai lebih dari satu layanan.</p>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-6 pt-5"><SectionLabel>Proyek tanpa layanan</SectionLabel></div>
        {coverage.isLoading ? (
          <div className="grid place-items-center py-8"><Spinner /></div>
        ) : coverage.data && coverage.data.withoutService.length === 0 ? (
          <p className="-mt-1.5 px-6 pb-5 text-[13px] text-ink2">Semua proyek sudah punya minimal satu layanan.</p>
        ) : (
          <>
            <p className="-mt-1.5 px-6 pb-3 text-[12.5px] text-ink3">Lengkapi lewat Edit proyek supaya bisa difilter per layanan.</p>
            {coverage.data?.withoutService.map((p) => <ProjectRow key={p.id} p={p} />)}
          </>
        )}
      </Card>
    </>
  )
}
