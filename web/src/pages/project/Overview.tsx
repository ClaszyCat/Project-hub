import { Link, useLocation, useParams } from 'react-router-dom'
import { useActions, useAddLink, useDeleteLink, useProject, useToggleAction } from '../../api/hooks'
import { useEffect, useState, type FormEvent } from 'react'
import DecisionCard from '../../components/DecisionCard'
import { fieldClass } from '../../components/Modal'
import { Avatar, Button, Card, Pill, SectionLabel, buttonClass } from '../../components/ui'
import {
  IconArrow, IconExt, IconPlus, IconSpark, LinkIcon,
} from '../../components/icons'
import { VisibilityIcon } from '../../lib/visibility'
import { roleMeta } from '../../lib/roles'
import { useDialog } from '../../components/ConfirmDialog'
import { longDate } from '../../lib/format'


export default function Overview() {
  // Tombol "N anggota" di header membuka #anggota: gulir ke kartu anggota setelah data siap.
  const { hash } = useLocation()
  const { id } = useParams()
  const { data: p } = useProject(id) // sudah di-cache oleh ProjectLayout
  const del = useDeleteLink(id ?? '')
  const dialog = useDialog()
  useEffect(() => {
    if (hash === '#anggota' && p) document.getElementById('anggota')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash, p])

  if (!p) return null

  return (
    <>
      {/* Masukan #1: teks hak akses konsisten dengan kartu anggota */}
      <div className="mb-[18px] flex items-start gap-3.5 rounded-[20px] bg-soft px-4 py-4 sm:px-[22px] sm:py-[18px]">
        <VisibilityIcon v={p.visibility} size={18} />
        <div>
          <b className="font-semibold">
            {p.visibility === 'client' ? 'Proyek client · ' : p.visibility === 'internal' ? 'Proyek internal · ' : ''}
            Hanya untuk anggota proyek, Admin, PM, dan BOD
          </b>
          <p className="mt-0.5 text-[13.5px] text-ink2">
            <b className="font-medium text-ink">PM pengelola</b> membuat dan memverifikasi MoM.{' '}
            <b className="font-medium text-ink">Anggota proyek</b> dapat berkomentar, menambah link file, dan menandai
            action item selesai.
          </p>
        </div>
      </div>

      {p.canManage && p.reviewCount > 0 && (
        <div className="mb-[22px] flex flex-wrap items-center gap-3.5 rounded-[20px] bg-warnbg px-4 py-3.5 sm:px-[22px]">
          <span className="text-warn"><IconSpark /></span>
          <div className="flex-1">
            <b className="font-semibold">{p.reviewCount} item hasil AI menunggu verifikasi</b>
          </div>
          <Link to="mom" className={buttonClass('dark', 'sm')}>
            Review sekarang <IconArrow size={15} />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-[18px] xl:grid-cols-[minmax(0,1fr)_370px] xl:gap-[22px]">
        <Card className="order-2 min-w-0 px-5 py-6 sm:px-[34px] sm:py-[30px] xl:order-none">
          <SectionLabel>Deskripsi</SectionLabel>
          <p className="mb-[30px] text-base leading-relaxed">{p.description || '—'}</p>

          <SectionLabel
            right={
              <Link to="keputusan" className="flex items-center gap-1 text-sm font-medium">
                Lihat semua <IconArrow size={15} />
              </Link>
            }
          >
            Keputusan terakhir
          </SectionLabel>
          {p.recentDecisions.length === 0 && <p className="text-sm text-ink3">Belum ada keputusan terverifikasi.</p>}
          {p.recentDecisions.map((d) => <DecisionCard key={d.id} d={d} />)}

          <ActionList projectId={String(p.id)} canManage={p.canManage} />
        </Card>

        <div className="order-1 flex min-w-0 flex-col gap-[18px] xl:order-none">
          <Card className="order-3 px-5 py-5 sm:px-[26px] sm:py-6 xl:order-none">
            <SectionLabel>Layanan</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {p.services.map((s) => (
                <span key={s} className="rounded-full bg-soft px-[15px] py-[7px] text-[13.5px] font-medium">{s}</span>
              ))}
            </div>
          </Card>

          <Card className="order-2 px-5 py-5 sm:px-[26px] sm:py-6 xl:order-none">
            <SectionLabel>Referensi dokumen</SectionLabel>
            {p.links.length === 0 && <p className="text-sm text-ink3">Belum ada link.</p>}
            {p.links.map((l) => (
              <div key={l.id} className="group flex items-center gap-3 py-2.5 font-medium">
                <LinkIcon kind={l.kind} />
                <a href={l.url} target="_blank" rel="noreferrer" className="flex-1 text-sm hover:underline">{l.label}</a>
                {p.canManage && (
                  <button
                    type="button"
                    aria-label={`Hapus ${l.label}`}
                    title="Hapus link"
                    className="text-lg text-ink3 opacity-0 hover:text-bad focus:opacity-100 group-hover:opacity-100"
                    onClick={async () => {
                      if (await dialog.confirm({ title: 'Hapus link?', message: <>Link <b className="font-medium text-ink">“{l.label}”</b> akan dihapus dari proyek ini.</> })) del.mutate(l.id)
                    }}
                  >
                    ×
                  </button>
                )}
                <a href={l.url} target="_blank" rel="noreferrer" className="text-ink3" aria-hidden tabIndex={-1}>
                  <IconExt size={16} />
                </a>
              </div>
            ))}
            {p.canContribute && <AddLink projectId={String(p.id)} />}
            {del.error && <p className="mt-2 text-[12.5px] text-bad">{del.error.message}</p>}
          </Card>

          <Card id="anggota" className="order-1 scroll-mt-20 px-5 py-5 sm:px-[26px] sm:py-6 xl:order-none">
            <SectionLabel>Anggota proyek ({p.members.length})</SectionLabel>
            {p.members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2">
                <Avatar text={m.initials} />
                <div className="min-w-0 flex-1">
                  <b className="block truncate font-medium">{m.name}</b>
                  <span className="text-[12.5px] text-ink3">
                    {roleMeta[m.globalRole]?.short ?? m.globalRole} · {m.role === 'pm' ? 'PM pengelola, buat & verifikasi MoM' : 'Anggota'}
                  </span>
                </div>
                {m.role === 'pm' && <span className="shrink-0"><Pill tone="info">Pengelola</Pill></span>}
              </div>
            ))}
            <p className="mt-3 text-[12.5px] leading-normal text-ink2">Selain Admin, PM, dan BOD, hanya orang di daftar ini yang bisa melihat proyek.</p>
          </Card>
        </div>
      </div>
    </>
  )
}

function ActionList({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const { data } = useActions(projectId)
  const toggle = useToggleAction(projectId)
  if (!data) return null
  const open = data.filter((a) => !a.isDone).length

  return (
    <div className="mt-7">
      <SectionLabel>Action item · {open} terbuka</SectionLabel>
      {data.length === 0 && <p className="text-sm text-ink3">Belum ada action item. Action item berasal dari Scope of Work MoM yang terbit.</p>}
      {data.map((a) => {
        const late = !a.isDone && a.dueDate && a.dueDate < new Date().toISOString().slice(0, 10)
        return (
          <label
            key={a.id}
            className={`flex items-start gap-3 border-b border-line py-3 last:border-0 ${a.canToggle ? 'cursor-pointer' : ''}`}
          >
            <input
              type="checkbox"
              className="mt-[3px] h-4 w-4 accent-ink disabled:opacity-40"
              checked={a.isDone}
              disabled={!a.canToggle || toggle.isPending}
              title={a.canToggle ? undefined : canManage ? undefined : 'Hanya PIC task ini atau PM yang bisa mencentang'}
              onChange={(e) => toggle.mutate({ id: a.id, done: e.target.checked })}
            />
            <div className="flex-1">
              <span className={a.isDone ? 'text-ink3 line-through' : ''}>{a.title}</span>
              <small className="block text-[12.5px] text-ink3">
                {a.assignee || 'Tanpa PIC'} ·{' '}
                {a.dueDate ? (
                  <span className={late ? 'text-bad' : ''}>tenggat {longDate(a.dueDate)}{late && ' (lewat)'}</span>
                ) : (
                  <span className="text-warn">tanpa tenggat</span>
                )}
                {a.isDone && a.doneBy && <> · selesai oleh {a.doneBy}</>}
              </small>
            </div>
          </label>
        )
      })}
      {toggle.error && <p className="mt-2 text-[12.5px] text-bad">{toggle.error.message}</p>}
    </div>
  )
}

function AddLink({ projectId }: { projectId: string }) {
  const add = useAddLink(projectId)
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')

  if (!open) {
    return (
      <button type="button" className="flex items-center gap-2 pt-2 text-[13.5px] text-ink2 hover:text-ink" onClick={() => setOpen(true)}>
        <IconPlus size={16} />Tambah link
      </button>
    )
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.mutate({ label, url }, {
      onSuccess: () => { setOpen(false); setLabel(''); setUrl('') },
    })
  }
  return (
    <form onSubmit={submit} className="mt-2 rounded-2xl bg-soft p-3">
      <input className={`${fieldClass} mb-2 py-2`} placeholder="Label, mis. Desain UI" value={label}
        onChange={(e) => setLabel(e.target.value)} aria-label="Label" autoFocus />
      <input type="url" className={`${fieldClass} mb-2 py-2`} placeholder="https://" value={url}
        onChange={(e) => setUrl(e.target.value)} aria-label="URL" required />
      {add.error && <p className="mb-2 text-[12.5px] text-bad">{add.error.message}</p>}
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" onClick={() => setOpen(false)}>Batal</Button>
        <Button type="submit" size="sm" variant="dark" disabled={add.isPending}>Tambah</Button>
      </div>
    </form>
  )
}
