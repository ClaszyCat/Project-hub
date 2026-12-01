import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAnalyzeMom, useAttachments, useMom, useProject, usePublishMom, useSaveMom } from '../../api/hooks'
import { api } from '../../api/client'
import type { MomDetail, MomInput, ProjectDetail, RichDoc, SowRow } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconExt, IconPlus, IconSend, IconSpark, IconVideo, IconX, LinkIcon } from '../../components/icons'
import SuggestionPanel, { type AppliedSuggestions } from '../../components/SuggestionPanel'
import { longDate, momStatusLabel, momStatusTone, timeAgo, todayYMD } from '../../lib/format'
import Placeholder from '../Placeholder'
import RichEditor, { EMPTY_DOC, RichView } from '../../components/RichEditor'
import MemberMultiSelect from '../../components/MemberMultiSelect'
import PhotoAttachments from '../../components/PhotoAttachments'
import ShareMomModal from '../../components/ShareMomModal'
import Dropdown from '../../components/Dropdown'
import { appendBullets, buildShareText, docToText } from '../../lib/momShare'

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
    <Dropdown
      variant="pill"
      size="sm"
      label="Versi"
      value={String(mom.version)}
      menuWidth={280}
      onChange={(v) => {
        const n = Number(v)
        onVersion(n === mom.currentVersion ? undefined : n)
      }}
      options={mom.versions.map((v) => ({
        value: String(v.version),
        label: `v${v.version}${v.version === mom.currentVersion ? ' (terbaru)' : ''}`,
        hint: `${v.createdBy} · ${timeAgo(v.createdAt)}`,
      }))}
    />
  )
}

const emptySow = (): SowRow => ({ assigneeId: null, assigneeName: '', task: '', dueDate: null })
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** Nama PIC untuk tampilan & pesan share: nama anggota, atau nama tamu. */
function picName(r: SowRow, members: ProjectDetail['members']) {
  return members.find((m) => m.id === r.assigneeId)?.name ?? (r.assigneeName || 'Tanpa PIC')
}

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
  const analyze = useAnalyzeMom(mom?.id ?? '', String(project.id))
  const publish = usePublishMom(mom?.id ?? '', String(project.id))
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState<string>()
  const { data: files } = useAttachments(mom?.id)
  const [sharing, setSharing] = useState(false)
  const [appliedInfo, setAppliedInfo] = useState<string | null>(null)

  const [title, setTitle] = useState(mom?.title ?? '')
  const [meetingDate, setMeetingDate] = useState(mom?.meetingDate ?? todayYMD())
  const [participants, setParticipants] = useState<string[]>(
    mom?.participants.map((p) => p.userId) ?? project.members.map((m) => m.id),
  )
  const [guests, setGuests] = useState<string[]>(mom?.guests ?? [])
  const [sow, setSow] = useState<SowRow[]>(mom?.scopeOfWork.length ? mom.scopeOfWork : [emptySow()])
  const [noteDoc, setNoteDoc] = useState<RichDoc>(mom?.noteDoc ?? EMPTY_DOC)
  const [fathomUrl, setFathomUrl] = useState(mom?.fathomUrl ?? '')
  const [transcript, setTranscript] = useState(mom?.transcript ?? '')
  const [links, setLinks] = useState(mom?.links.map((l) => ({ label: l.label, url: l.url })) ?? [])
  // RichEditor tidak mengikuti value dari luar; key dinaikkan saat Catatan diisi dari template AI.
  const [noteKey, setNoteKey] = useState(0)

  const setSowRow = (i: number, patch: Partial<SowRow>) =>
    setSow((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  const body: MomInput = {
    title, meetingDate, fathomUrl, participants, guests, noteDoc, transcript,
    // Baris yang benar-benar kosong diabaikan, bukan dianggap error
    scopeOfWork: sow.filter((r) => r.task.trim() || r.assigneeId || r.assigneeName.trim()),
    links: links.filter((l) => l.url.trim()),
  }
  // Snapshot isi yang terakhir tersimpan; beda = ada perubahan belum disimpan.
  const [savedSnapshot, setSavedSnapshot] = useState(() => (mom ? JSON.stringify(body) : ''))
  const dirty = JSON.stringify(body) !== savedSnapshot

  // Simpan isi form (draf: timpa versi; terbit: versi baru). Mengembalikan id MoM.
  const persist = async (b: MomInput = body): Promise<string> => {
    const snapshot = JSON.stringify(b)
    const r = await save.mutateAsync(b)
    setSavedSnapshot(snapshot)
    return r.id
  }

  const willVersion = mom?.status === 'published'
  const [published, setPublished] = useState(false)

  // Tombol Simpan: simpan isi form lalu terbitkan. Saran AI yang tidak dipilih ditolak otomatis,
  // keputusan & link yang dipilih masuk Decision History, Scope of Work jadi action item.
  const doSave = async () => {
    setPublished(false)
    try {
      const id = await persist()
      if (mom) await publish.mutateAsync(undefined)
      else await api(`/moms/${id}/publish`, { method: 'POST' })
      setPublished(true)
      onVersion(undefined)
      // MoM baru: lanjut di halaman MoM itu.
      if (!mom) navigate(`/proyek/${project.id}/mom/${id}/penuh`, { replace: true })
    } catch {
      // pesan error tampil dari state save/publish
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    doSave()
  }

  // Draf tersimpan otomatis (tanpa tombol) supaya pekerjaan tidak hilang. MoM terbit tidak di-autosave
  // karena setiap simpan = versi baru.
  const autosave = !!mom && !willVersion
  const persistRef = useRef(persist)
  persistRef.current = persist
  const bodyKey = JSON.stringify(body)
  useEffect(() => {
    if (!autosave || !dirty || save.isPending || analyzing || !title.trim()) return
    const t = setTimeout(() => { persistRef.current().catch(() => undefined) }, 1200)
    return () => clearTimeout(t)
  }, [autosave, dirty, save.isPending, analyzing, title, bodyKey])

  const transcriptOk = transcript.trim().length >= 40
  const hasNote = !!noteDoc.content?.length
  const canAnalyze = (transcriptOk || hasNote) && !analyzing && !save.isPending
  const analyzeHint = !transcriptOk && !hasNote ? 'Tempel transkrip Fathom dulu' : undefined

  // Langkah 2: Analisis AI. Isi form disimpan dulu sebagai draf (tanpa tombol terpisah)
  // karena hasil analisis disimpan per MoM.
  const runAnalysis = async () => {
    setAnalyzeError(undefined)
    setAppliedInfo(null)
    setAnalyzing(true)
    try {
      const fallbackTitle = title.trim() || `MoM ${meetingDate}`
      if (!title.trim()) setTitle(fallbackTitle)
      const id = await persist({ ...body, title: fallbackTitle })
      if (!mom) {
        // MoM baru: analisis lalu pindah ke halaman MoM itu; saran dibaca di sana.
        await api(`/moms/${id}/analyze`, { method: 'POST' })
        navigate(`/proyek/${project.id}/mom/${id}/penuh`, { replace: true })
        return
      }
      await analyze.mutateAsync()
    } catch (e) {
      setAnalyzeError(e instanceof Error ? e.message : 'Analisis gagal')
    } finally {
      setAnalyzing(false)
    }
  }

  // Langkah 3 ke 4: saran yang dicentang masuk ke form; PM mengedit di form lalu Simpan.
  const applySuggestions = ({ title: t, tasks, decisions, links: picked, analysis }: AppliedSuggestions) => {
    if (t) setTitle(t)
    const ex = analysis.extracted
    if (ex.meetingDate) setMeetingDate(ex.meetingDate)
    if (ex.fathomUrl && !fathomUrl.trim()) setFathomUrl(ex.fathomUrl)
    if (ex.participants.length) {
      setParticipants(ex.participants.flatMap((x) => (x.userId ? [x.userId] : [])))
      setGuests(ex.participants.flatMap((x) => (x.userId ? [] : [x.name])))
    }
    if (tasks.length) {
      setSow((rows) => [
        ...rows.filter((r) => r.task.trim() || r.assigneeId || r.assigneeName.trim()),
        ...tasks.map((x) => ({ assigneeId: x.assigneeId ?? null, assigneeName: x.assigneeName ?? '', task: x.title, dueDate: x.dueDate ?? null })),
      ])
    }
    if (decisions.length) {
      setNoteDoc((d) => appendBullets(d, decisions.map((x) => (x.reason ? `${x.title}. Alasan: ${x.reason}` : x.title))))
      setNoteKey((k) => k + 1)
    }
    if (picked.length) {
      setLinks((ls) => [
        ...ls,
        ...picked.filter((x) => !ls.some((l) => l.url === x.url)).map((x) => ({ label: x.title === x.url ? '' : x.title, url: x.url })),
      ])
    }
    const parts = [t && 'judul', tasks.length && `${tasks.length} task`, decisions.length && `${decisions.length} keputusan`, picked.length && `${picked.length} link`].filter(Boolean)
    setAppliedInfo(`${parts.join(', ')} masuk ke MoM. Edit seperlunya, lalu klik Simpan.`)
  }

  const suggestionPanel = (embedded: boolean) => (
    <SuggestionPanel mom={mom} embedded={embedded} analyzing={analyzing} analyzeError={analyzeError}
      onAnalyze={runAnalysis} canAnalyze={canAnalyze} analyzeHint={analyzeHint} onApply={applySuggestions} />
  )

  const shareText = buildShareText({
    projectName: project.name, title, meetingDate, fathomUrl, links,
    scopeOfWork: body.scopeOfWork.map((r) => ({ pic: picName(r, project.members), task: r.task, dueDate: r.dueDate })),
    files: (files ?? []).map((f) => ({ filename: f.filename, url: new URL(f.url, window.location.origin).href })),
    note: docToText(noteDoc),
  })

  return (
    <form onSubmit={submit}>
      <MomHeader
        compact={peek}
        mom={mom}
        title={mom ? mom.title : 'MoM baru'}
        right={
          <div className="flex flex-wrap items-center gap-3">
            {mom && <VersionPicker mom={mom} onVersion={onVersion} />}
            <Button type="button" onClick={() => setSharing(true)} disabled={!title.trim()}
              title={!title.trim() ? 'Isi judul dulu' : undefined}>
              <IconSend size={16} />Bagikan
            </Button>
            <span className={`text-[13px] ${save.error ? 'text-bad' : published && !dirty ? 'text-ok' : 'text-ink3'}`} aria-live="polite">
              {save.isPending || publish.isPending ? 'Menyimpan…'
                : save.error ? 'Gagal menyimpan'
                : published && !dirty ? 'Tersimpan'
                : autosave ? (dirty ? 'Ada perubahan…' : 'Draf tersimpan otomatis')
                : ''}
            </span>
            <Button type="submit" variant="dark" disabled={save.isPending || publish.isPending || analyzing}>
              {willVersion ? `Simpan sebagai v${mom.currentVersion + 1}` : 'Simpan'}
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
      {(save.error ?? publish.error) && <div className="mb-[18px]"><ErrorBox message={(save.error ?? publish.error)!.message} /></div>}

      <div className={peek ? 'flex flex-col gap-[18px]' : 'grid grid-cols-1 items-start gap-[22px] xl:grid-cols-[minmax(0,1fr)_400px]'}>
        <div className="flex min-w-0 flex-col gap-[18px]">
          {/* Langkah 1: PM menempel transkrip Fathom, AI menyusun template */}
          <Card className={peek ? 'px-4 py-5 sm:px-6' : 'px-4 py-5 sm:px-[30px] sm:py-6'}>
            <div className="mb-1 flex items-center gap-2 font-semibold"><IconVideo />Transkrip Fathom</div>
            <p className="mb-3 text-[13px] text-ink2">
              Tempel transkrip atau ringkasan dari Fathom, lalu klik <b className="font-medium text-ink">Analisis dengan AI</b>.
              Pilih saran yang dipakai di panel Saran AI, edit di form, lalu Simpan.
            </p>
            <textarea className={`${fieldClass} min-h-[120px] resize-y font-mono text-[12.5px]`} value={transcript}
              aria-label="Transkrip Fathom"
              placeholder={'Impromptu Google Meet Meeting - November 30\nVIEW RECORDING: https://fathom.video/share/…\n\n0:13 - Nama\n  …'}
              onChange={(e) => setTranscript(e.target.value)} />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button type="button" variant="dark" onClick={runAnalysis} disabled={!canAnalyze} title={analyzeHint}>
                <IconSpark size={17} />{analyzing ? 'Menganalisis…' : 'Analisis dengan AI'}
              </Button>
              {analyzing && <span className="text-[12.5px] text-ink3">Bisa sampai 30 detik.</span>}
            </div>
            {analyzeError && <div className="mt-3"><ErrorBox message={analyzeError} /></div>}
            {appliedInfo && (
              <p className="mt-3 rounded-2xl bg-okbg px-4 py-2.5 text-[13px] text-ok" aria-live="polite">{appliedInfo}</p>
            )}
          </Card>

          {/* Langkah 2: template MoM yang dibagikan, urut 1-4 */}
          <Card className={peek ? 'px-4 py-5 sm:px-6 sm:py-6' : 'px-4 py-5 sm:px-[30px] sm:py-7'}>
            <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_190px]">
              <Labeled label="1. Judul">
                <input className={fieldClass} value={title} onChange={(e) => setTitle(e.target.value)} required
                  placeholder="mis. Feedback Klien Card Intelligence" />
              </Labeled>
              <Labeled label="Tanggal meeting">
                <input type="date" className={fieldClass} value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)} required />
              </Labeled>
            </div>

            <Labeled label="Peserta" hint="terisi dari transkrip">
              <MemberMultiSelect options={project.members} value={participants} onChange={setParticipants} />
              <GuestChips guests={guests} onChange={setGuests} />
            </Labeled>

            <Labeled label="2. Scope of Work" hint="satu baris satu task; PIC boleh orang di luar anggota proyek">
              <datalist id="pic-options">
                {project.members.map((m) => <option key={m.id} value={m.name} />)}
              </datalist>
              {sow.map((r, i) => {
                const letter = LETTERS[i] ?? String(i + 1)
                const guest = !r.assigneeId && !!r.assigneeName.trim()
                return (
                  <div key={i} className="mb-2 grid grid-cols-[18px_minmax(0,1fr)_minmax(0,1fr)_40px] items-center gap-2 rounded-2xl border border-line p-2 md:grid-cols-[18px_minmax(120px,170px)_1fr_minmax(130px,150px)_40px] md:rounded-none md:border-0 md:p-0">
                    <span className="text-[13px] text-ink3" aria-hidden>{letter}.</span>
                    <div className="relative">
                      <input className={`${fieldClass} ${guest ? 'pr-12' : ''}`} list="pic-options"
                        value={r.assigneeId ? picName(r, project.members) : r.assigneeName}
                        placeholder="PIC" aria-label={`PIC task ${letter}`}
                        onChange={(e) => {
                          const name = e.target.value
                          const m = project.members.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
                          setSowRow(i, m ? { assigneeId: m.id, assigneeName: m.name } : { assigneeId: null, assigneeName: name })
                        }} />
                      {guest && (
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-ink3"
                          title="Bukan anggota proyek">tamu</span>
                      )}
                    </div>
                    <input className={`${fieldClass} order-last col-span-4 md:order-none md:col-span-1`} value={r.task}
                      placeholder="Task" aria-label={`Task ${letter}`}
                      onChange={(e) => setSowRow(i, { task: e.target.value })} />
                    <input type="date" aria-label={`Tenggat task ${letter}`}
                      className={`${fieldClass} ${r.task && !r.dueDate ? 'border-warn' : ''}`}
                      title={r.task && !r.dueDate ? 'Task belum punya tenggat' : undefined}
                      value={r.dueDate ?? ''} onChange={(e) => setSowRow(i, { dueDate: e.target.value || null })} />
                    <button type="button" aria-label={`Hapus task ${letter}`}
                      className="grid h-10 w-10 place-items-center rounded-full text-xl text-ink3 hover:bg-soft hover:text-bad"
                      onClick={() => setSow((rows) => rows.filter((_, j) => j !== i))}>×</button>
                  </div>
                )
              })}
              <Button type="button" size="sm" onClick={() => setSow((rows) => [...rows, emptySow()])}>
                <IconPlus size={15} />Tambah task
              </Button>
            </Labeled>

            <Labeled label="3. Link rekaman Fathom" hint="terisi otomatis dari transkrip">
              <input type="url" className={fieldClass} value={fathomUrl}
                onChange={(e) => setFathomUrl(e.target.value)} placeholder="https://fathom.video/share/…" />
            </Labeled>

            <Labeled label="4. File tambahan" hint="link Drive, Notion, Figma, atau unggah foto/PDF">
              {links.map((l, i) => (
                <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_40px] items-center gap-2 sm:grid-cols-[minmax(120px,180px)_1fr_40px]">
                  <input className={fieldClass} value={l.label} placeholder="Label" aria-label="Label link"
                    onChange={(e) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <input type="url" className={`${fieldClass} order-last col-span-2 sm:order-none sm:col-span-1`} value={l.url}
                    placeholder="https://" aria-label="URL"
                    onChange={(e) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                  <button type="button" aria-label="Hapus link"
                    className="grid h-10 w-10 place-items-center rounded-full text-xl text-ink3 hover:bg-soft hover:text-bad"
                    onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))}>×</button>
                </div>
              ))}
              <Button type="button" size="sm" className="mb-3" onClick={() => setLinks((ls) => [...ls, { label: '', url: '' }])}>
                <IconPlus size={15} />Tambah link
              </Button>
              <PhotoAttachments momId={mom?.id} canUpload={project.canManage} />
            </Labeled>

            <Labeled label="Catatan" hint="keputusan yang dipilih masuk ke sini; boleh diedit" last>
              <RichEditor key={noteKey} value={noteDoc} onChange={setNoteDoc} minHeight={peek ? 120 : 160}
                placeholder="Keputusan, alasan, atau info lain yang perlu diketahui tim…" />
            </Labeled>
          </Card>
        </div>

        {peek ? (
          <details className="group rounded-3xl border border-line bg-panel" open>
            <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 font-semibold">
              Saran AI
              <span className="text-[13px] font-normal text-ink3 group-open:hidden">Buka</span>
              <span className="hidden text-[13px] font-normal text-ink3 group-open:inline">Tutup</span>
            </summary>
            <div className="border-t border-line p-3">{suggestionPanel(true)}</div>
          </details>
        ) : (
          suggestionPanel(false)
        )}
      </div>

      <ShareMomModal open={sharing} onClose={() => setSharing(false)} text={shareText} />
    </form>
  )
}

/** Peserta tanpa akun: chip bisa dihapus, tambah lewat Enter. */
function GuestChips({ guests, onChange }: { guests: string[]; onChange: (g: string[]) => void }) {
  const [name, setName] = useState('')
  const add = () => {
    const n = name.trim()
    if (n && !guests.some((g) => g.toLowerCase() === n.toLowerCase())) onChange([...guests, n])
    setName('')
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {guests.map((g) => (
        <span key={g} className="flex items-center gap-1 rounded-full border border-line bg-soft py-1 pl-3 pr-1 text-[13px]">
          {g}<span className="text-[11px] text-ink3">tamu</span>
          <button type="button" aria-label={`Hapus ${g}`}
            className="grid h-6 w-6 place-items-center rounded-full text-ink3 hover:text-bad"
            onClick={() => onChange(guests.filter((x) => x !== g))}><IconX size={13} /></button>
        </span>
      ))}
      <input className="min-w-[160px] flex-1 rounded-full border border-dashed border-line bg-transparent px-3 py-1.5 text-[13px] outline-none placeholder:text-ink3 focus:border-ink2"
        value={name} placeholder="+ Peserta tanpa akun (Enter)" aria-label="Tambah peserta tanpa akun"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={add} />
    </div>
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

/** Tampilan baca: untuk anggota non-PM, atau PM yang membuka versi lama. */
function MomView({
  mom, project, onVersion, variant,
}: {
  mom: MomDetail
  project: ProjectDetail
  onVersion: (v: number | undefined) => void
  variant: MomVariant
}) {
  const old = mom.version !== mom.currentVersion
  const [sharing, setSharing] = useState(false)
  const { data: files } = useAttachments(mom.id)
  const shareText = buildShareText({
    projectName: project.name, title: mom.title, meetingDate: mom.meetingDate, fathomUrl: mom.fathomUrl, links: mom.links,
    scopeOfWork: mom.scopeOfWork.map((r) => ({ pic: picName(r, project.members), task: r.task, dueDate: r.dueDate })),
    files: (files ?? []).map((f) => ({ filename: f.filename, url: new URL(f.url, window.location.origin).href })),
    note: docToText(mom.noteDoc),
  })
  const people = [...mom.participants.map((p) => p.name), ...mom.guests]

  return (
    <>
      <MomHeader compact={variant === 'peek'} mom={mom} title={mom.title} right={
        <div className="flex flex-wrap items-center gap-3">
          <VersionPicker mom={mom} onVersion={onVersion} />
          <Button type="button" onClick={() => setSharing(true)}><IconSend size={16} />Bagikan</Button>
        </div>
      } />
      <ShareMomModal open={sharing} onClose={() => setSharing(false)} text={shareText} />
      {old && (
        <div className="mb-[18px] flex items-center justify-between rounded-[20px] bg-warnbg px-[22px] py-3.5 text-sm text-warn">
          Anda melihat versi lama (v{mom.version}).
          <button className="font-medium underline" onClick={() => onVersion(undefined)}>Buka versi terbaru</button>
        </div>
      )}
      <Card className="px-[30px] py-7">
        <div className="mb-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span><span className="text-ink3">Tanggal</span> {longDate(mom.meetingDate)}</span>
          <span><span className="text-ink3">Peserta</span> {people.join(', ') || '—'}</span>
        </div>

        <SectionLabel>2. Scope of Work</SectionLabel>
        {mom.scopeOfWork.length === 0 && <p className="mb-6 text-sm text-ink3">Tidak ada task.</p>}
        <div className="mb-6">
          {mom.scopeOfWork.map((r, i) => (
            <div key={i} className="flex gap-4 border-b border-line py-2.5 text-sm last:border-0">
              <span className="w-5 shrink-0 text-ink3">{LETTERS[i] ?? i + 1}.</span>
              <span className="w-36 shrink-0 font-medium">{picName(r, project.members)}</span>
              <span className="flex-1">{r.task}</span>
              <span className={r.dueDate ? 'text-ink2' : 'text-warn'}>{r.dueDate ? longDate(r.dueDate) : 'Tanpa tenggat'}</span>
            </div>
          ))}
        </div>

        <SectionLabel>3. Rekaman Fathom</SectionLabel>
        <div className="mb-6 text-sm">
          {mom.fathomUrl ? (
            <a href={mom.fathomUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-info">
              <IconVideo size={16} /><span className="break-all">{mom.fathomUrl}</span>
            </a>
          ) : <span className="text-ink3">—</span>}
        </div>

        <SectionLabel>4. File tambahan</SectionLabel>
        <div className="mb-3">
          {mom.links.map((l) => (
            <a key={l.id} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 py-1.5 text-sm font-medium hover:underline">
              <span className="text-ink2"><LinkIcon kind={l.kind} size={16} /></span>
              {l.label}<span className="text-ink3"><IconExt size={14} /></span>
            </a>
          ))}
        </div>
        {/* Hanya PM proyek/Admin yang bisa menambah file; anggota lain hanya melihat. Versi lama hanya baca. */}
        <div className="mb-6">
          <PhotoAttachments momId={mom.id} canUpload={project.canManage} readOnly={mom.version !== mom.currentVersion} />
        </div>

        <SectionLabel>Catatan</SectionLabel>
        <RichView doc={mom.noteDoc} />
      </Card>
      {variant === 'page' && (
        <p className="mt-4 text-[12.5px] text-ink2">
          <Link to={`/proyek/${project.id}/mom`} className="underline">Kembali ke Meeting Notes</Link>
        </p>
      )}
    </>
  )
}
