import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMom, useProject, useSaveMom } from '../../api/hooks'
import type { MomDetail, MomInput, ProjectDetail, RichDoc, SowRow } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Avatar, Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconExt, IconPlus, IconVideo } from '../../components/icons'
import AIPanel from '../../components/AIPanel'
import { longDate, momStatusLabel, momStatusTone, timeAgo, todayYMD } from '../../lib/format'
import Placeholder from '../Placeholder'
import RichEditor, { EMPTY_DOC, RichView } from '../../components/RichEditor'

export type MomVariant = 'page' | 'peek'

/**
 * Halaman penuh: /proyek/:id/mom/baru (buat baru) dan /proyek/:id/mom/:momId/penuh.
 * Side peek: SidePeek di Meeting Notes memakai variant="peek".
 */
export default function MomPage({ variant = 'page' }: { variant?: MomVariant }) {
  const { id, momId } = useParams()
  const { data: project } = useProject(id)
  const [version, setVersion] = useState<number | undefined>()
  const { data: mom, isLoading, error } = useMom(momId, version)

  if (!project) return null
  if (momId && isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error) return <ErrorBox message={error.message} />

  const viewingOld = !!mom && mom.version !== mom.currentVersion
  if (!project.canManage || viewingOld) {
    if (!mom) return <Placeholder title="Hanya PM atau Admin yang dapat membuat MoM" />
    return <MomView mom={mom} project={project} onVersion={setVersion} variant={variant} />
  }
  // key: form di-reset kalau pindah MoM atau setelah tersimpan jadi versi baru
  return (
    <MomForm
      key={`${momId ?? 'new'}-${mom?.currentVersion ?? 0}`}
      project={project}
      mom={mom}
      onVersion={setVersion}
      variant={variant}
    />
  )
}

function MomHeader({ mom, title, right, compact }: { mom?: MomDetail; title: string; right?: ReactNode; compact?: boolean }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <h2 className={`flex flex-wrap items-center gap-3 font-semibold tracking-tight ${compact ? 'text-[22px]' : 'text-[28px]'}`}>
          {title}
          {mom ? (
            <Pill dot tone={momStatusTone[mom.status]}>{momStatusLabel[mom.status]}</Pill>
          ) : (
            <Pill dot>Draf baru</Pill>
          )}
          {mom && mom.currentVersion > 1 && <Pill tone="info">v{mom.version}</Pill>}
        </h2>
        <p className="mt-1 text-sm text-ink2">
          {mom
            ? `Ditulis oleh ${mom.createdBy} · diperbarui ${timeAgo(mom.updatedAt)}`
            : 'Item baru berstatus terverifikasi setelah Anda menyetujuinya.'}
        </p>
      </div>
      {right}
    </div>
  )
}

function VersionPicker({ mom, onVersion }: { mom: MomDetail; onVersion: (v: number | undefined) => void }) {
  if (mom.versions.length < 2) return null
  return (
    <label className="flex items-center gap-2 text-sm text-ink2">
      Versi
      <select
        className="rounded-full border border-line bg-panel px-3 py-1.5 text-[13px] text-ink"
        value={mom.version}
        onChange={(e) => {
          const v = Number(e.target.value)
          onVersion(v === mom.currentVersion ? undefined : v)
        }}
      >
        {mom.versions.map((v) => (
          <option key={v.version} value={v.version}>
            v{v.version}{v.version === mom.currentVersion ? ' (terbaru)' : ''} · {v.createdBy} · {timeAgo(v.createdAt)}
          </option>
        ))}
      </select>
    </label>
  )
}

const emptySow = (): SowRow => ({ assigneeId: null, task: '', dueDate: null })

function MomForm({
  project, mom, onVersion, variant,
}: {
  project: ProjectDetail
  mom?: MomDetail
  onVersion: (v: number | undefined) => void
  variant: MomVariant
}) {
  const peek = variant === 'peek'
  const navigate = useNavigate()
  const save = useSaveMom(String(project.id), mom ? String(mom.id) : undefined)
  const [saved, setSaved] = useState(false)

  const [title, setTitle] = useState(mom?.title ?? '')
  const [meetingDate, setMeetingDate] = useState(mom?.meetingDate ?? todayYMD())
  const [participants, setParticipants] = useState<string[]>(
    mom?.participants.map((p) => p.userId) ?? project.members.map((m) => m.id),
  )
  const [sow, setSow] = useState<SowRow[]>(mom?.scopeOfWork.length ? mom.scopeOfWork : [emptySow()])
  const [noteDoc, setNoteDoc] = useState<RichDoc>(mom?.noteDoc ?? EMPTY_DOC)
  const [fathomUrl, setFathomUrl] = useState(mom?.fathomUrl ?? '')
  const [transcript, setTranscript] = useState(mom?.transcript ?? '')
  const [links, setLinks] = useState(mom?.links.map((l) => ({ label: l.label, url: l.url })) ?? [])

  const setSowRow = (i: number, patch: Partial<SowRow>) =>
    setSow((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const toggleParticipant = (uid: string) =>
    setParticipants((cur) => (cur.includes(uid) ? cur.filter((x) => x !== uid) : [...cur, uid]))

  const body: MomInput = {
    title, meetingDate, fathomUrl, participants, noteDoc, transcript,
    // Baris yang benar-benar kosong diabaikan, bukan dianggap error
    scopeOfWork: sow.filter((r) => r.task.trim() || r.assigneeId),
    links: links.filter((l) => l.url.trim()),
  }
  // Snapshot isi yang terakhir tersimpan; beda = ada perubahan belum disimpan.
  const [savedSnapshot, setSavedSnapshot] = useState(() => (mom ? JSON.stringify(body) : ''))
  const dirty = JSON.stringify(body) !== savedSnapshot

  const doSave = () => {
    const snapshot = JSON.stringify(body)
    save.mutate(body, {
      onSuccess: (r) => {
        setSaved(true)
        setSavedSnapshot(snapshot)
        onVersion(undefined)
        // MoM baru dibuat di halaman penuh, lanjut di halaman penuh MoM itu.
        if (!mom) navigate(`/proyek/${project.id}/mom/${r.id}/penuh`, { replace: true })
      },
    })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    doSave()
  }

  const willVersion = mom?.status === 'published'

  // Autosave ala Notion: hanya MoM yang sudah ada dan belum terbit.
  // MoM terbit tetap simpan manual, karena setiap simpan = versi baru.
  const autosave = !!mom && !willVersion
  const doSaveRef = useRef(doSave)
  doSaveRef.current = doSave
  const bodyKey = JSON.stringify(body)
  useEffect(() => {
    if (!autosave || !dirty || save.isPending || !title.trim()) return
    const t = setTimeout(() => doSaveRef.current(), 1200)
    return () => clearTimeout(t)
  }, [autosave, dirty, save.isPending, title, bodyKey])

  return (
    <form onSubmit={submit}>
      <MomHeader
        compact={peek}
        mom={mom}
        title={mom ? mom.title : 'MoM baru'}
        right={
          <div className="flex items-center gap-3">
            {mom && <VersionPicker mom={mom} onVersion={onVersion} />}
            {autosave ? (
              <span className={`text-[13px] ${save.error ? 'text-bad' : 'text-ink3'}`} aria-live="polite">
                {save.isPending ? 'Menyimpan…' : save.error ? 'Gagal menyimpan' : dirty ? 'Ada perubahan…' : 'Tersimpan otomatis'}
              </span>
            ) : (
              <>
                {saved && !dirty && !save.isPending && <span className="text-sm text-ok">Tersimpan</span>}
                <Button type="submit" variant="dark" disabled={save.isPending}>
                  {save.isPending ? 'Menyimpan…' : willVersion ? `Simpan sebagai v${mom.currentVersion + 1}` : 'Buat draf'}
                </Button>
              </>
            )}
          </div>
        }
      />

      {willVersion && (
        <div className="mb-[18px] rounded-[20px] bg-infobg px-[22px] py-3.5 text-sm text-info">
          MoM ini sudah terbit. Menyimpan perubahan akan membuat <b>versi {mom.currentVersion + 1}</b>; versi lama
          tetap bisa dibuka.
        </div>
      )}
      {save.error && <div className="mb-[18px]"><ErrorBox message={save.error.message} /></div>}

      <div className={peek ? 'flex flex-col gap-[18px]' : 'grid grid-cols-1 items-start gap-[22px] xl:grid-cols-[minmax(0,1fr)_400px]'}>
        <Card className={peek ? 'px-4 py-5 sm:px-6 sm:py-6' : 'px-4 py-5 sm:px-[30px] sm:py-7'}>
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
            <Labeled label="Judul">
              <input className={fieldClass} value={title} onChange={(e) => setTitle(e.target.value)} required
                placeholder="mis. MoM Review Desain 4" />
            </Labeled>
            <Labeled label="Tanggal alignment">
              <input type="date" className={fieldClass} value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)} required />
            </Labeled>
          </div>

          <Labeled label="Peserta">
            <div className="flex flex-wrap gap-2">
              {project.members.map((m) => {
                const on = participants.includes(m.id)
                return (
                  <button type="button" key={m.id} onClick={() => toggleParticipant(m.id)} aria-pressed={on}
                    className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-[13.5px] ${
                      on ? 'border-ink bg-ink text-bg' : 'border-line bg-soft text-ink2'
                    }`}>
                    <Avatar text={m.initials} size={24} />{m.name}
                  </button>
                )
              })}
            </div>
          </Labeled>

          <Labeled label="Scope of Work" hint="per orang, satu baris satu task">
            {sow.map((r, i) => (
              <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_40px] items-center gap-2 rounded-2xl border border-line p-2 md:grid-cols-[minmax(110px,160px)_1fr_minmax(130px,150px)_40px] md:rounded-none md:border-0 md:p-0">
                <select className={`${fieldClass} md:order-1`} value={r.assigneeId ?? ''} aria-label="PIC"
                  onChange={(e) => setSowRow(i, { assigneeId: e.target.value || null })}>
                  <option value="">PIC…</option>
                  {project.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <input className={`${fieldClass} order-last col-span-3 md:order-2 md:col-span-1`} value={r.task} placeholder="Task" aria-label="Task"
                  onChange={(e) => setSowRow(i, { task: e.target.value })} />
                <input type="date" aria-label="Tenggat"
                  className={`${fieldClass} md:order-3 ${r.task && !r.dueDate ? 'border-warn' : ''}`}
                  title={r.task && !r.dueDate ? 'Task belum punya tenggat' : undefined}
                  value={r.dueDate ?? ''} onChange={(e) => setSowRow(i, { dueDate: e.target.value || null })} />
                <button type="button" aria-label="Hapus baris" className="grid h-10 w-10 place-items-center rounded-full text-xl text-ink3 hover:bg-soft hover:text-bad md:order-4"
                  onClick={() => setSow((rows) => rows.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            <Button type="button" size="sm" onClick={() => setSow((rows) => [...rows, emptySow()])}>
              <IconPlus size={15} />Tambah task
            </Button>
          </Labeled>

          <Labeled label="Note" hint="blok teks untuk format cepat, atau pakai toolbar">
            <RichEditor value={noteDoc} onChange={setNoteDoc} minHeight={peek ? 160 : 220}
              placeholder="Keputusan, alasan, dan hal penting dari meeting…" />
          </Labeled>

          <div className="mb-5 rounded-[20px] bg-soft px-4 py-4 sm:px-5 sm:py-[18px]">
            <div className="mb-3 flex items-center gap-2 font-semibold"><IconVideo />Fathom</div>
            <Labeled label="Link rekaman">
              <input type="url" className={fieldClass} value={fathomUrl}
                onChange={(e) => setFathomUrl(e.target.value)} placeholder="https://fathom.video/share/…" />
            </Labeled>
            <Labeled label="Transkrip" hint="opsional, paste dari Fathom" last>
              <textarea className={`${fieldClass} min-h-[90px] resize-y font-mono text-[12.5px]`} value={transcript}
                onChange={(e) => setTranscript(e.target.value)} />
            </Labeled>
          </div>

          <Labeled label="File pendukung" last>
            {links.map((l, i) => (
              <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_40px] items-center gap-2 sm:grid-cols-[minmax(120px,180px)_1fr_40px]">
                <input className={fieldClass} value={l.label} placeholder="Label" aria-label="Label link"
                  onChange={(e) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input type="url" className={`${fieldClass} order-last col-span-2 sm:order-none sm:col-span-1`} value={l.url} placeholder="https://" aria-label="URL"
                  onChange={(e) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <button type="button" aria-label="Hapus link" className="grid h-10 w-10 place-items-center rounded-full text-xl text-ink3 hover:bg-soft hover:text-bad"
                  onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            <Button type="button" size="sm" onClick={() => setLinks((ls) => [...ls, { label: '', url: '' }])}>
              <IconPlus size={15} />Tambah link
            </Button>
          </Labeled>
        </Card>

        {peek ? (
          <details className="group rounded-3xl border border-line bg-panel" open={mom?.status === 'review'}>
            <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 font-semibold">
              Analisis AI & review
              <span className="text-[13px] font-normal text-ink3 group-open:hidden">Buka</span>
              <span className="hidden text-[13px] font-normal text-ink3 group-open:inline">Tutup</span>
            </summary>
            <div className="border-t border-line p-3"><AIPanel mom={mom} dirty={dirty} embedded /></div>
          </details>
        ) : (
          <AIPanel mom={mom} dirty={dirty} />
        )}
      </div>
    </form>
  )
}

function Labeled({ label, hint, last, children }: { label: string; hint?: string; last?: boolean; children: ReactNode }) {
  return (
    <div className={last ? '' : 'mb-5'}>
      <span className="mb-1.5 block text-[13px] font-medium text-ink2">
        {label}{hint && <em className="font-normal not-italic text-ink3"> · {hint}</em>}
      </span>
      {children}
    </div>
  )
}

/** Tampilan baca: untuk staf, atau PM yang membuka versi lama. */
function MomView({
  mom, project, onVersion, variant,
}: {
  mom: MomDetail
  project: ProjectDetail
  onVersion: (v: number | undefined) => void
  variant: MomVariant
}) {
  const memberName = (uid: string | null) => project.members.find((m) => m.id === uid)?.name ?? 'Tanpa PIC'
  const old = mom.version !== mom.currentVersion

  return (
    <>
      <MomHeader compact={variant === 'peek'} mom={mom} title={mom.title} right={<VersionPicker mom={mom} onVersion={onVersion} />} />
      {old && (
        <div className="mb-[18px] flex items-center justify-between rounded-[20px] bg-warnbg px-[22px] py-3.5 text-sm text-warn">
          Anda melihat versi lama (v{mom.version}).
          <button className="font-medium underline" onClick={() => onVersion(undefined)}>Buka versi terbaru</button>
        </div>
      )}
      <Card className="px-[30px] py-7">
        <div className="mb-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span><span className="text-ink3">Tanggal</span> {longDate(mom.meetingDate)}</span>
          <span><span className="text-ink3">Peserta</span> {mom.participants.map((p) => p.name).join(', ') || '—'}</span>
          {mom.fathomUrl && (
            <a href={mom.fathomUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-info">
              <IconVideo size={16} />Rekaman Fathom
            </a>
          )}
        </div>

        <SectionLabel>Scope of Work</SectionLabel>
        {mom.scopeOfWork.length === 0 && <p className="mb-6 text-sm text-ink3">Tidak ada task.</p>}
        <div className="mb-6">
          {mom.scopeOfWork.map((r, i) => (
            <div key={i} className="flex gap-4 border-b border-line py-2.5 text-sm last:border-0">
              <span className="w-40 shrink-0 font-medium">{memberName(r.assigneeId)}</span>
              <span className="flex-1">{r.task}</span>
              <span className={r.dueDate ? 'text-ink2' : 'text-warn'}>{r.dueDate ? longDate(r.dueDate) : 'Tanpa tenggat'}</span>
            </div>
          ))}
        </div>

        <SectionLabel>Note</SectionLabel>
        <div className="mb-6"><RichView doc={mom.noteDoc} /></div>

        {mom.links.length > 0 && (
          <>
            <SectionLabel>File pendukung</SectionLabel>
            {mom.links.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 py-1.5 text-sm font-medium">
                {l.label}<span className="text-ink3"><IconExt size={14} /></span>
              </a>
            ))}
          </>
        )}
      </Card>
      {variant === 'page' && (
        <p className="mt-4 text-[12.5px] text-ink2">
          <Link to={`/proyek/${project.id}/mom`} className="underline">Kembali ke Meeting Notes</Link>
        </p>
      )}
    </>
  )
}
