import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAnalyzeMom, useAttachments, useDeleteMom, useMom, useProject, usePublishMom, useSaveMom } from '../../api/hooks'
import { useDialog } from '../../components/ConfirmDialog'
import { api } from '../../api/client'
import type { MomDetail, MomInput, ProjectDetail, RichDoc, SowRow } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconExt, IconPlus, IconSend, IconTrash, IconVideo, IconX, LinkIcon } from '../../components/icons'
import SuggestionPanel, { type AppliedSuggestions } from '../../components/SuggestionPanel'
import { longDate, momStatusLabel, momStatusTone, timeAgo, todayYMD } from '../../lib/format'
import Placeholder from '../Placeholder'
import RichEditor, { EMPTY_DOC, RichView } from '../../components/RichEditor'
import MemberMultiSelect from '../../components/MemberMultiSelect'
import PhotoAttachments from '../../components/PhotoAttachments'
import ShareMomModal from '../../components/ShareMomModal'
import AutoTextarea from '../../components/AutoTextarea'
import DatePicker from '../../components/DatePicker'
import { appendBullets, buildShareText, docToText } from '../../lib/momShare'

export type MomVariant = 'page' | 'peek'

/**
 * Halaman penuh: /proyek/:id/mom/baru (buat baru) dan /proyek/:id/mom/:momId/penuh.
 * Side peek: SidePeek di Meeting Notes memakai variant="peek".
 */
export default function MomPage({ variant = 'page' }: { variant?: MomVariant }) {
  const { id, momId } = useParams()
  const { data: project } = useProject(id)
  const { data: mom, isLoading, error } = useMom(momId)

  if (!project) return null
  if (momId && isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error) return <ErrorBox message={error.message} />

  if (!project.canManage) {
    if (!mom) return <Placeholder title="Hanya PM atau Admin yang dapat membuat MoM" />
    return <MomView mom={mom} project={project} variant={variant} />
  }
  // key: form di-reset kalau pindah MoM
  return <MomForm key={momId ?? 'new'} project={project} mom={mom} variant={variant} />
}

function MomHeader({ mom, title, right, compact }: { mom?: MomDetail; title: string; right?: ReactNode; compact?: boolean }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <h2 className={`flex flex-wrap items-center gap-3 font-semibold tracking-tight ${compact ? 'text-[22px]' : 'text-[28px]'}`}>
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{title}</span>
          {mom ? (
            <Pill dot tone={momStatusTone[mom.status]}>{momStatusLabel[mom.status]}</Pill>
          ) : (
            <Pill dot>Draf baru</Pill>
          )}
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

const emptySow = (): SowRow => ({ assigneeId: null, assigneeName: '', task: '', dueDate: null })
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** Nama PIC untuk tampilan & pesan share: nama anggota, atau nama tamu. */
function picName(r: SowRow, members: ProjectDetail['members']) {
  return members.find((m) => m.id === r.assigneeId)?.name ?? (r.assigneeName || 'Tanpa PIC')
}

function MomForm({
  project, mom, variant,
}: {
  project: ProjectDetail
  mom?: MomDetail
  variant: MomVariant
}) {
  const peek = variant === 'peek'
  const navigate = useNavigate()
  const save = useSaveMom(String(project.id), mom ? String(mom.id) : undefined)
  const analyze = useAnalyzeMom(mom?.id ?? '', String(project.id))
  const publish = usePublishMom(mom?.id ?? '', String(project.id))
  const del = useDeleteMom(String(project.id))
  const dialog = useDialog()

  const removeMom = async () => {
    if (!mom) return
    const published = mom.status === 'published'
    const ok = await dialog.confirm({
      title: published ? 'Hapus MoM yang sudah terbit?' : 'Hapus draf MoM?',
      message: published ? (
        <>
          <b className="font-medium text-ink">“{mom.title}”</b> akan dihapus permanen, termasuk keputusan di Decision History,
          action item dari Scope of Work, link, dan foto/PDF-nya. Tindakan ini tidak bisa dibatalkan.
        </>
      ) : (
        <><b className="font-medium text-ink">“{mom.title}”</b> beserta saran AI, link, dan foto/PDF-nya akan dihapus permanen.</>
      ),
      confirmLabel: 'Hapus MoM',
    })
    if (!ok) return
    del.mutate(mom.id, {
      onSuccess: () => navigate(`/proyek/${project.id}/mom`, { replace: true }),
    })
  }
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
  const [sow, setSow] = useState<SowRow[]>(() => {
    const rows = mom?.scopeOfWork.length ? mom.scopeOfWork : [emptySow()]
    return rows.map((r) => {
      if (r.assigneeId || !r.assigneeName.trim()) return r
      const m = project.members.find((x) => x.name.toLowerCase() === r.assigneeName.trim().toLowerCase())
      return m ? { ...r, assigneeId: m.id, assigneeName: m.name } : r
    })
  })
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

  const isPublished = mom?.status === 'published'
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

  // Draf tersimpan otomatis (tanpa tombol) supaya pekerjaan tidak hilang. MoM yang sudah terbit
  // disimpan lewat tombol Simpan (perubahan ikut ke action item & Decision History).
  const autosave = !!mom && !isPublished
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

  // Info dari transkrip (tanggal, link Fathom, peserta) diisi sekali per analisis, saat saran pertama disetujui.
  const extractedFor = useRef<string | null>(null)

  // Langkah 3 ke 4: saran yang disetujui masuk ke form; PM mengedit di form lalu Simpan.
  const applySuggestions = ({ title: t, tasks, decisions, links: picked, notes, analysis }: AppliedSuggestions) => {
    if (t) setTitle(t)
    const runKey = analysis.lastRun?.createdAt ?? 'run'
    if (extractedFor.current !== runKey) {
      extractedFor.current = runKey
      const ex = analysis.extracted
      if (ex.meetingDate) setMeetingDate(ex.meetingDate)
      if (ex.fathomUrl && !fathomUrl.trim()) setFathomUrl(ex.fathomUrl)
      if (ex.participants.length) {
        setParticipants(ex.participants.flatMap((x) => (x.userId ? [x.userId] : [])))
        setGuests(ex.participants.flatMap((x) => (x.userId ? [] : [x.name])))
      }
    }
    if (tasks.length) {
      // Task yang sama (judul sama) tidak dimasukkan dua kali.
      setSow((rows) => {
        const kept = rows.filter((r) => r.task.trim() || r.assigneeId || r.assigneeName.trim())
        const fresh = tasks.filter((x) => !kept.some((r) => r.task.trim().toLowerCase() === x.title.trim().toLowerCase()))
        return [...kept, ...fresh.map((x) => ({ assigneeId: x.assigneeId ?? null, assigneeName: x.assigneeName ?? '', task: x.title, dueDate: x.dueDate ?? null }))]
      })
    }
    // Keputusan & catatan dari transkrip masuk ke Catatan (tanpa duplikat).
    const existing = docToText(noteDoc).toLowerCase()
    const freshLines = [
      ...decisions.filter((x) => !existing.includes(x.title.trim().toLowerCase()))
        .map((x) => (x.reason ? `${x.title}. Alasan: ${x.reason}` : x.title)),
      ...notes.filter((x) => !existing.includes(x.title.trim().toLowerCase())).map((x) => x.title),
    ]
    if (freshLines.length) {
      setNoteDoc((d) => appendBullets(d, freshLines))
      setNoteKey((k) => k + 1)
    }
    if (picked.length) {
      setLinks((ls) => [
        ...ls,
        ...picked.filter((x) => !ls.some((l) => l.url === x.url)).map((x) => ({ label: x.title === x.url ? '' : x.title, url: x.url })),
      ])
    }
    const parts = [t && 'Judul', tasks.length && `${tasks.length} task`, decisions.length && `${decisions.length} keputusan`,
      notes.length && `${notes.length} catatan`, picked.length && `${picked.length} link`].filter(Boolean)
    setAppliedInfo(`${parts.join(', ')} masuk ke MoM. Edit seperlunya, lalu klik Simpan.`)
  }

  // Peringatan "Task tanpa tenggat" di panel: isi tenggat baris Scope of Work yang teksnya sama.
  const setDueFor = (task: string, due: string) => {
    const key = task.trim().toLowerCase()
    if (!sow.some((r) => r.task.trim().toLowerCase() === key)) return false
    setSow((rows) => rows.map((r) => (r.task.trim().toLowerCase() === key ? { ...r, dueDate: due } : r)))
    setAppliedInfo(`Tenggat "${task}" diatur ke ${longDate(due)}. Klik Simpan untuk menyimpan.`)
    return true
  }

  const suggestionPanel = (embedded: boolean) => (
    <SuggestionPanel mom={mom} project={project} embedded={embedded} analyzing={analyzing} analyzeError={analyzeError}
      onAnalyze={runAnalysis} canAnalyze={canAnalyze} analyzeHint={analyzeHint} onApply={applySuggestions} onSetDue={setDueFor} />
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
            {mom && (
              <Button type="button" onClick={removeMom} disabled={del.isPending || save.isPending || analyzing}
                aria-label="Hapus MoM" title="Hapus MoM"
                className="!px-3 text-ink2 hover:!border-bad hover:!bg-badbg hover:!text-bad">
                <IconTrash size={16} /><span className="hidden sm:inline">{del.isPending ? 'Menghapus…' : 'Hapus'}</span>
              </Button>
            )}
            <Button type="submit" variant="dark" disabled={save.isPending || publish.isPending || analyzing || del.isPending}>
              Simpan
            </Button>
          </div>
        }
      />

      {(save.error ?? publish.error ?? del.error) && <div className="mb-[18px]"><ErrorBox message={(save.error ?? publish.error ?? del.error)!.message} /></div>}

      <div className={peek ? 'flex flex-col gap-[18px]' : 'grid grid-cols-1 items-start gap-[18px] xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-[22px] 2xl:grid-cols-[minmax(0,1fr)_480px]'}>
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-[18px]">
          {/* Langkah 1: PM menempel transkrip Fathom, lalu Analisis di panel Saran AI */}
          <Card className={`order-1 min-w-0 ${peek ? 'px-4 py-5 sm:px-6' : 'px-4 py-5 sm:px-[30px] sm:py-6'}`}>
            <div className="mb-1 flex items-center gap-2 font-semibold"><IconVideo />Transkrip Fathom</div>
            <p className="mb-3 text-[13px] text-ink2">
              Tempel transkrip atau ringkasan dari Fathom, lalu klik <b className="font-medium text-ink">Analisis dengan AI</b> di
              panel Saran AI. Pilih saran yang dipakai, edit di form, lalu Simpan.
            </p>
            <textarea className={`${fieldClass} min-h-[120px] resize-y font-mono text-[12.5px]`} value={transcript}
              aria-label="Transkrip Fathom"
              placeholder={'Impromptu Google Meet Meeting - November 30\nVIEW RECORDING: https://fathom.video/share/…\n\n0:13 - Nama\n  …'}
              onChange={(e) => setTranscript(e.target.value)} />
            {appliedInfo && (
              <p className="mt-3 rounded-2xl bg-okbg px-4 py-2.5 text-[13px] text-ok" aria-live="polite">{appliedInfo}</p>
            )}
          </Card>

          {/* Langkah 3: template MoM yang dibagikan, urut 1-4 */}
          <Card className={`order-3 min-w-0 ${peek ? 'px-4 py-5 sm:px-6 sm:py-6' : 'px-4 py-5 sm:px-[30px] sm:py-7'}`}>
            <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_190px]">
              <Labeled label="1. Judul">
                <input className={fieldClass} value={title} onChange={(e) => setTitle(e.target.value)} required
                  placeholder="mis. Feedback Klien Card Intelligence" />
              </Labeled>
              <Labeled label="Tanggal meeting">
                <DatePicker label="Tanggal meeting" value={meetingDate} required
                  onChange={(v) => v && setMeetingDate(v)} />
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
                  <div key={i} className="mb-2.5 rounded-2xl border border-line p-3 md:mb-2 md:grid md:grid-cols-[18px_minmax(120px,170px)_1fr_minmax(140px,160px)_40px] md:items-start md:gap-2 md:rounded-none md:border-0 md:p-0">
                    {/* HP: nomor + tombol hapus di baris atas kartu */}
                    <div className="mb-2 flex items-center justify-between md:contents">
                      <span className="text-[13px] font-medium text-ink3 md:order-1 md:pt-[11px]" aria-hidden>{letter}.</span>
                      <button type="button" aria-label={`Hapus task ${letter}`}
                        className="grid h-9 w-9 place-items-center rounded-full text-xl text-ink3 hover:bg-soft hover:text-bad md:order-5 md:h-10 md:w-10"
                        onClick={() => setSow((rows) => rows.filter((_, j) => j !== i))}>×</button>
                    </div>
                    <AutoTextarea className={`${fieldClass} mb-2 block leading-snug md:order-3 md:mb-0`}
                      value={r.task} placeholder="Task" aria-label={`Task ${letter}`}
                      onChange={(e) => setSowRow(i, { task: e.target.value })} />
                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 md:contents">
                      <div className="relative min-w-0 md:order-2">
                        <input className={`${fieldClass} ${guest ? 'pr-14' : ''}`} list="pic-options"
                          value={r.assigneeId ? picName(r, project.members) : r.assigneeName}
                          placeholder="PIC" aria-label={`PIC task ${letter}`}
                          onChange={(e) => {
                            const name = e.target.value
                            const m = project.members.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
                            setSowRow(i, m ? { assigneeId: m.id, assigneeName: m.name } : { assigneeId: null, assigneeName: name })
                          }} />
                        {guest && (
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-soft px-1.5 py-0.5 text-[10.5px] text-ink3"
                            title="Bukan anggota proyek">tamu</span>
                        )}
                      </div>
                      <DatePicker label={`Tenggat task ${letter}`} placeholder="Tenggat"
                        className="min-w-0 md:order-4" warn={!!r.task && !r.dueDate}
                        title={r.task && !r.dueDate ? 'Task belum punya tenggat' : undefined}
                        value={r.dueDate} onChange={(v) => setSowRow(i, { dueDate: v })} />
                    </div>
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

        {/* Langkah 2: Saran AI (tombol Analisis ada di sini). Layar kecil: tepat di bawah Transkrip. */}
        {peek ? (
          <details className="group order-2 rounded-3xl border border-line bg-panel" open>
            <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 font-semibold">
              Saran AI
              <span className="text-[13px] font-normal text-ink3 group-open:hidden">Buka</span>
              <span className="hidden text-[13px] font-normal text-ink3 group-open:inline">Tutup</span>
            </summary>
            <div className="border-t border-line p-3">{suggestionPanel(true)}</div>
          </details>
        ) : (
          <div className="order-2 min-w-0 xl:sticky xl:top-[84px] xl:self-start">{suggestionPanel(false)}</div>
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
  mom, project, variant,
}: {
  mom: MomDetail
  project: ProjectDetail
  variant: MomVariant
}) {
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
        <Button type="button" onClick={() => setSharing(true)}><IconSend size={16} />Bagikan</Button>
      } />
      <ShareMomModal open={sharing} onClose={() => setSharing(false)} text={shareText} />
      <Card className="min-w-0 px-5 py-6 sm:px-[30px] sm:py-7">
        <div className="mb-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span><span className="text-ink3">Tanggal</span> {longDate(mom.meetingDate)}</span>
          <span><span className="text-ink3">Peserta</span> {people.join(', ') || '—'}</span>
        </div>

        <SectionLabel>2. Scope of Work</SectionLabel>
        {mom.scopeOfWork.length === 0 && <p className="mb-6 text-sm text-ink3">Tidak ada task.</p>}
        <div className="mb-6">
          {mom.scopeOfWork.map((r, i) => (
            // HP: huruf di kiri, task di atas lalu "PIC · tenggat" di bawahnya. Desktop: satu baris berkolom.
            <div key={i} className="flex gap-3 border-b border-line py-3 text-sm last:border-0 sm:gap-4 sm:py-2.5">
              <span className="w-5 shrink-0 text-ink3">{LETTERS[i] ?? i + 1}.</span>
              <div className="min-w-0 flex-1 sm:flex sm:gap-4">
                <span className="hidden w-36 shrink-0 font-medium sm:block">{picName(r, project.members)}</span>
                <span className="block min-w-0 break-words leading-snug sm:flex-1">{r.task}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12.5px] sm:hidden">
                  <span className="font-medium text-ink">{picName(r, project.members)}</span>
                  <span className="text-ink3">·</span>
                  <span className={r.dueDate ? 'text-ink2' : 'text-warn'}>{r.dueDate ? longDate(r.dueDate) : 'Tanpa tenggat'}</span>
                </span>
              </div>
              <span className={`hidden shrink-0 sm:block ${r.dueDate ? 'text-ink2' : 'text-warn'}`}>{r.dueDate ? longDate(r.dueDate) : 'Tanpa tenggat'}</span>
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
        {/* Hanya PM proyek/Admin yang bisa menambah file; anggota lain hanya melihat. */}
        <div className="mb-6">
          <PhotoAttachments momId={mom.id} canUpload={project.canManage} />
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
