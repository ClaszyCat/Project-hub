import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMom, useProject, useSaveMom } from '../../api/hooks'
import type { MomDetail, MomInput, ProjectDetail, SowRow } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Avatar, Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconExt, IconPlus, IconSpark, IconVideo } from '../../components/icons'
import { longDate, momStatusLabel, momStatusTone, timeAgo, todayYMD } from '../../lib/format'
import Placeholder from '../Placeholder'

/** /proyek/:id/mom/baru dan /proyek/:id/mom/:momId */
export default function MomPage() {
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
    return <MomView mom={mom} project={project} onVersion={setVersion} />
  }
  // key: form di-reset kalau pindah MoM atau setelah tersimpan jadi versi baru
  return (
    <MomForm
      key={`${momId ?? 'new'}-${mom?.currentVersion ?? 0}`}
      project={project}
      mom={mom}
      onVersion={setVersion}
    />
  )
}

function MomHeader({ mom, title, right }: { mom?: MomDetail; title: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-5">
      <div>
        <h2 className="flex flex-wrap items-center gap-3 text-[28px] font-semibold tracking-tight">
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
  project, mom, onVersion,
}: {
  project: ProjectDetail
  mom?: MomDetail
  onVersion: (v: number | undefined) => void
}) {
  const navigate = useNavigate()
  const save = useSaveMom(String(project.id), mom ? String(mom.id) : undefined)
  const [saved, setSaved] = useState(false)

  const [title, setTitle] = useState(mom?.title ?? '')
  const [meetingDate, setMeetingDate] = useState(mom?.meetingDate ?? todayYMD())
  const [participants, setParticipants] = useState<number[]>(
    mom?.participants.map((p) => p.userId) ?? project.members.map((m) => m.id),
  )
  const [sow, setSow] = useState<SowRow[]>(mom?.scopeOfWork.length ? mom.scopeOfWork : [emptySow()])
  const [note, setNote] = useState(mom?.note ?? '')
  const [fathomUrl, setFathomUrl] = useState(mom?.fathomUrl ?? '')
  const [transcript, setTranscript] = useState(mom?.transcript ?? '')
  const [links, setLinks] = useState(mom?.links.map((l) => ({ label: l.label, url: l.url })) ?? [])

  const setSowRow = (i: number, patch: Partial<SowRow>) =>
    setSow((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const toggleParticipant = (uid: number) =>
    setParticipants((cur) => (cur.includes(uid) ? cur.filter((x) => x !== uid) : [...cur, uid]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const body: MomInput = {
      title, meetingDate, fathomUrl, participants, note, transcript,
      // Baris yang benar-benar kosong diabaikan, bukan dianggap error
      scopeOfWork: sow.filter((r) => r.task.trim() || r.assigneeId),
      links: links.filter((l) => l.url.trim()),
    }
    save.mutate(body, {
      onSuccess: (r) => {
        setSaved(true)
        onVersion(undefined)
        if (!mom) navigate(`../mom/${r.id}`, { replace: true })
      },
    })
  }

  const willVersion = mom?.status === 'published'

  return (
    <form onSubmit={submit} onChange={() => setSaved(false)}>
      <MomHeader
        mom={mom}
        title={mom ? mom.title : 'MoM baru'}
        right={
          <div className="flex items-center gap-3">
            {mom && <VersionPicker mom={mom} onVersion={onVersion} />}
            {saved && !save.isPending && <span className="text-sm text-ok">Tersimpan</span>}
            <Button type="submit" variant="dark" disabled={save.isPending}>
              {save.isPending ? 'Menyimpan…' : willVersion ? `Simpan sebagai v${mom.currentVersion + 1}` : 'Simpan draf'}
            </Button>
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

      <div className="grid grid-cols-[1fr_400px] items-start gap-[22px]">
        <Card className="px-[30px] py-7">
          <div className="mb-5 grid grid-cols-[1fr_200px] gap-4">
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
              <div key={i} className="mb-2 grid grid-cols-[160px_1fr_150px_28px] items-center gap-2">
                <select className={fieldClass} value={r.assigneeId ?? ''} aria-label="PIC"
                  onChange={(e) => setSowRow(i, { assigneeId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">PIC…</option>
                  {project.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <input className={fieldClass} value={r.task} placeholder="Task" aria-label="Task"
                  onChange={(e) => setSowRow(i, { task: e.target.value })} />
                <input type="date" aria-label="Tenggat"
                  className={`${fieldClass} ${r.task && !r.dueDate ? 'border-warn' : ''}`}
                  title={r.task && !r.dueDate ? 'Task belum punya tenggat' : undefined}
                  value={r.dueDate ?? ''} onChange={(e) => setSowRow(i, { dueDate: e.target.value || null })} />
                <button type="button" aria-label="Hapus baris" className="text-xl text-ink3 hover:text-bad"
                  onClick={() => setSow((rows) => rows.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            <Button type="button" size="sm" onClick={() => setSow((rows) => [...rows, emptySow()])}>
              <IconPlus size={15} />Tambah task
            </Button>
          </Labeled>

          <Labeled label="Note">
            <textarea className={`${fieldClass} min-h-[120px] resize-y leading-relaxed`} value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Keputusan, alasan, dan hal penting dari meeting." />
          </Labeled>

          <div className="mb-5 rounded-[20px] bg-soft px-5 py-[18px]">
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
              <div key={i} className="mb-2 grid grid-cols-[180px_1fr_28px] items-center gap-2">
                <input className={fieldClass} value={l.label} placeholder="Label" aria-label="Label link"
                  onChange={(e) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input type="url" className={fieldClass} value={l.url} placeholder="https://" aria-label="URL"
                  onChange={(e) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <button type="button" aria-label="Hapus link" className="text-xl text-ink3 hover:text-bad"
                  onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            <Button type="button" size="sm" onClick={() => setLinks((ls) => [...ls, { label: '', url: '' }])}>
              <IconPlus size={15} />Tambah link
            </Button>
          </Labeled>
        </Card>

        <Card className="px-[26px] py-6">
          <SectionLabel>Analisis AI</SectionLabel>
          <div className="py-8 text-center text-ink2">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink"><IconSpark /></div>
            <b className="font-semibold text-ink">{mom ? 'Belum dianalisis' : 'Simpan draf dulu'}</b>
            <p className="mb-4 mt-1.5 text-[13px]">
              AI akan menarik keputusan dan file dari MoM, lalu menandai yang belum lengkap. Anda tetap yang memverifikasi.
            </p>
            <Button type="button" variant="dark" disabled title="Menyusul">
              <IconSpark />Analisis dengan AI
            </Button>
          </div>
        </Card>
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
  mom, project, onVersion,
}: {
  mom: MomDetail
  project: ProjectDetail
  onVersion: (v: number | undefined) => void
}) {
  const memberName = (uid: number | null) => project.members.find((m) => m.id === uid)?.name ?? 'Tanpa PIC'
  const old = mom.version !== mom.currentVersion

  return (
    <>
      <MomHeader mom={mom} title={mom.title} right={<VersionPicker mom={mom} onVersion={onVersion} />} />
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
        <p className="mb-6 whitespace-pre-wrap leading-relaxed">{mom.note || '—'}</p>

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
      <p className="mt-4 text-[12.5px] text-ink2">
        <Link to=".." relative="path" className="underline">Kembali ke Meeting Notes</Link>
      </p>
    </>
  )
}
