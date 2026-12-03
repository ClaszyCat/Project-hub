import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useMomAnalysis, usePatchItem } from '../api/hooks'
import type { AIWarning, ItemPatch, MomAnalysis, MomDetail, MomItem, ProjectDetail, WarningType } from '../api/types'
import { longDate, timeAgo } from '../lib/format'
import { IconCheck, IconClock, IconExt, IconInfo, IconPen, IconSpark, IconUndo, IconVideo, IconWarn, IconX } from './icons'
import { fieldClass } from './Modal'
import { Button, Card, ErrorBox, Spinner } from './ui'
import DatePicker from './DatePicker'

const warningStyle: Record<WarningType, { title: string; icon: ReactNode; cls: string }> = {
  conflict: { title: 'Mungkin bertentangan dengan keputusan lama', icon: <IconWarn size={17} />, cls: 'bg-badbg text-bad' },
  no_due_date: { title: 'Task tanpa tenggat', icon: <IconClock size={17} />, cls: 'bg-warnbg text-warn' },
  no_reason: { title: 'Keputusan tanpa alasan', icon: <IconInfo size={17} />, cls: 'bg-warnbg text-warn' },
  missing_from_mom: { title: 'Dibahas di transkrip, tidak ada di MoM', icon: <IconVideo size={17} />, cls: 'bg-infobg text-info' },
}

/** Saran yang disetujui PM; editor MoM memasukkannya ke form. */
export interface AppliedSuggestions {
  title: string | null
  tasks: MomItem[]
  decisions: MomItem[]
  links: MomItem[]
  /** Hal yang dibahas di transkrip tapi belum ada di MoM; disetujui = ditambahkan ke Catatan */
  notes: MomItem[]
  analysis: MomAnalysis
}

type Verdict = 'approved' | 'rejected' | 'pending'
const verdictOf = (i: MomItem): Verdict => (i.status === 'rejected' ? 'rejected' : i.status === 'suggested' ? 'pending' : 'approved')

/**
 * Review hasil AI (langkah 2-3 alur MoM). Tiap saran tampil sebagai kartu dengan kutipan transkrip
 * dan tombol Setujui / Edit / Tolak. Saran yang disetujui langsung masuk ke form MoM
 * (task ke Scope of Work, keputusan ke Catatan, link ke File tambahan); Simpan menerbitkan MoM.
 */
export default function SuggestionPanel({
  mom, project, analyzing, analyzeError, onAnalyze, canAnalyze, analyzeHint, onApply, onSetDue, embedded,
}: {
  mom?: MomDetail
  project: ProjectDetail
  analyzing: boolean
  analyzeError?: string
  onAnalyze: () => void
  canAnalyze: boolean
  analyzeHint?: string
  onApply: (s: AppliedSuggestions) => void
  /** Atur tenggat task di Scope of Work pada form (peringatan "Task tanpa tenggat"). Mengembalikan false kalau task tidak ditemukan. */
  onSetDue?: (task: string, due: string) => boolean
  embedded?: boolean
}) {
  const momId = mom?.id ?? ''
  const { data, isLoading } = useMomAnalysis(momId, !!mom)
  const patch = usePatchItem(momId, mom?.projectId ?? '')
  const [titleVerdict, setTitleVerdict] = useState<Verdict>('pending')
  const [busyId, setBusyId] = useState<string | null>(null)
  // Keputusan PM atas peringatan "Task tanpa tenggat" (per teks task); disimpan di layar saja.
  const [dueVerdict, setDueVerdict] = useState<Record<string, Verdict>>({})

  // Hanya saran AI yang masih bisa direview di sini (yang sudah terverifikasi = MoM sudah terbit).
  const items = useMemo(() => (data?.items ?? []).filter((i) => i.source === 'ai' && i.status !== 'verified'), [data])
  // Task yang dibahas di transkrip tapi belum ada di Scope of Work tampil di "Perlu perhatian".
  const attnTasks = items.filter((i) => i.type === 'task' && i.attention)
  const tasks = items.filter((i) => i.type === 'task' && !i.attention)
  const allDecisions = items.filter((i) => i.type === 'decision')
  const links = items.filter((i) => i.type === 'reference')
  const notes = items.filter((i) => i.type === 'note')
  // Task tanpa tenggat: dicocokkan ke kartu task (kalau ada) supaya peringatannya tampil di kartu itu.
  // Analisis baru menyimpan "missing_from_mom" sebagai saran (catatan/task). Analisis lama hanya punya
  // peringatannya; itu tetap bisa disetujui (masuk Catatan) lewat MissingCard.
  const converted = notes.length + attnTasks.length > 0
  const warnings = (data?.warnings ?? []).filter((w) => w.type !== 'missing_from_mom' || !converted)
  const missing = warnings.filter((w) => w.type === 'missing_from_mom')
  const isNoDue = (w: AIWarning) => w.type === 'no_due_date'
  const sowWarnings = warnings.filter(isNoDue)
  // Peringatan keputusan (tanpa alasan / bertentangan) menempel ke kartu keputusannya, yang dipindah ke
  // "Perlu perhatian". Pasangan dicocokkan sekali per analisis supaya tetap menempel walau judulnya diedit.
  const run = data?.lastRun
  const pairs = useRef<{ run?: string; byItem: Map<string, AIWarning[]>; used: Set<string> }>({ byItem: new Map(), used: new Set() })
  if (pairs.current.run !== run?.createdAt) pairs.current = { run: run?.createdAt, byItem: new Map(), used: new Set() }
  const wKey = (w: AIWarning) => `${w.type}|${w.ref}`
  for (const w of warnings) {
    if ((w.type !== 'no_reason' && w.type !== 'conflict') || pairs.current.used.has(wKey(w))) continue
    const d = allDecisions.find((x) => x.title.trim().toLowerCase() === w.ref.trim().toLowerCase())
    if (!d) continue
    pairs.current.byItem.set(d.id, [...(pairs.current.byItem.get(d.id) ?? []), w])
    pairs.current.used.add(wKey(w))
  }
  const flagged = allDecisions.filter((d) => pairs.current.byItem.has(d.id))
  const decisions = allDecisions.filter((d) => !pairs.current.byItem.has(d.id))
  const otherWarnings = warnings.filter((w) => !isNoDue(w) && w.type !== 'missing_from_mom' && !pairs.current.used.has(wKey(w)))
  const nAttention = notes.length + attnTasks.length + missing.length + flagged.length + otherWarnings.length + sowWarnings.length
  const title = data?.suggestedTitle ?? ''
  const showTitle = !!title && !!mom && mom.title !== title
  const titlePending = showTitle && titleVerdict === 'pending'

  const count = { approved: 0, rejected: 0, pending: 0 }
  for (const i of items) count[verdictOf(i)]++
  for (const w of sowWarnings) count[dueVerdict[w.ref] ?? 'pending']++
  for (const w of missing) count[dueVerdict[`miss|${w.ref}|${w.message}`] ?? 'pending']++
  if (showTitle) count[titleVerdict]++
  const hasSuggestions = items.length > 0 || showTitle || sowWarnings.length > 0 || missing.length > 0

  const setVerdict = async (it: MomItem, status: 'approved' | 'rejected' | 'suggested', extra: ItemPatch = {}) => {
    if (!data) return
    setBusyId(it.id)
    try {
      const fresh = await patch.mutateAsync({ id: it.id, patch: { ...extra, status } })
      // Disetujui: langsung masuk ke form (versi terbaru dari server, termasuk hasil Edit).
      if (status === 'approved') {
        const item = fresh.items.find((x) => x.id === it.id) ?? it
        onApply({
          title: null,
          tasks: item.type === 'task' ? [item] : [],
          decisions: item.type === 'decision' ? [item] : [],
          links: item.type === 'reference' ? [item] : [],
          notes: item.type === 'note' ? [item] : [],
          analysis: fresh,
        })
      }
    } finally {
      setBusyId(null)
    }
  }

  const approveAll = async () => {
    if (!data) return
    const pending = items.filter((i) => i.status === 'suggested')
    const missPending = missing.filter((w) => (dueVerdict[`miss|${w.ref}|${w.message}`] ?? 'pending') === 'pending')
    setBusyId('all')
    try {
      let fresh: MomAnalysis = data
      for (const i of pending) fresh = await patch.mutateAsync({ id: i.id, patch: { status: 'approved' } })
      const pick = (t: MomItem['type']) => fresh.items.filter((x) => x.type === t && pending.some((p) => p.id === x.id))
      onApply({ title: titlePending ? title : null, tasks: pick('task'), decisions: pick('decision'), links: pick('reference'), notes: [...pick('note'), ...missPending.map((w) => noteItem(w.message))], analysis: fresh })
      if (missPending.length) setDueVerdict((v) => ({ ...v, ...Object.fromEntries(missPending.map((w) => [`miss|${w.ref}|${w.message}`, 'approved' as Verdict])) }))
      if (titlePending) setTitleVerdict('approved')
    } finally {
      setBusyId(null)
    }
  }

  const decisionSub = (d: MomItem) => <>
    <span className={d.reason ? '' : 'text-warn'}>{d.reason ? `Alasan: ${d.reason}` : 'Alasan tidak disebut'}</span>
    {d.supersedes && <span className="block text-bad">Menggantikan “{d.supersedes}”</span>}
  </>

  const taskSub = (t: MomItem) => <>
    PIC: {t.assigneeName || 'belum ada'}{!t.assigneeId && t.assigneeName ? ' (tamu)' : ''}
    {' · '}
    <span className={t.dueDate ? '' : 'text-warn'}>{t.dueDate ? `tenggat ${longDate(t.dueDate)}` : 'tanpa tenggat'}</span>
  </>

  const body = analyzing ? (
    <div className="flex flex-col items-center gap-3 py-10 text-sm text-ink2">
      <Spinner />Membaca transkrip…
      <span className="text-[12px] text-ink3">Biasanya 15–60 detik, tergantung panjang transkrip.</span>
    </div>
  ) : isLoading && mom ? (
    <div className="grid place-items-center py-10"><Spinner /></div>
  ) : !hasSuggestions && !run ? (
    <div className="px-2 py-5 text-center text-ink2">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink"><IconSpark size={22} /></div>
      <b className="font-semibold text-ink">Belum dianalisis</b>
      <p className="mx-auto mb-4 mt-1 max-w-xs text-[13px]">
        AI membaca transkrip lalu menyarankan judul, keputusan, action item, dan link. Anda yang menyetujui.
      </p>
      {analyzeError && <div className="mb-4 text-left"><ErrorBox message={analyzeError} /></div>}
      <Button type="button" variant="dark" onClick={onAnalyze} disabled={!canAnalyze} title={analyzeHint}>
        <IconSpark size={17} />{analyzeError ? 'Coba lagi' : 'Analisis dengan AI'}
      </Button>
      {analyzeHint && <p className="mt-3 text-[12px] text-ink3">{analyzeHint}</p>}
    </div>
  ) : (
    <>
      {analyzeError && <div className="mb-3"><ErrorBox message={analyzeError} /></div>}
      {!analyzeError && run?.error && <div className="mb-3"><ErrorBox message={`Analisis terakhir gagal: ${run.error}`} /></div>}
      {run?.model === 'mock' && tasks.length === 0 && (
        <p className="mb-3 rounded-2xl bg-warnbg px-3.5 py-2.5 text-[12.5px] text-warn">
          AI masih mode uji: hanya bisa membaca bagian "Langkah Selanjutnya" dari ringkasan Fathom.
        </p>
      )}

      {nAttention > 0 && (
        <Section label="Perlu perhatian" dot="bg-warn" n={nAttention}>
          {/* Task dibahas di transkrip tapi belum ada di Scope of Work: Setujui = masuk Scope of Work */}
          {attnTasks.map((t) => (
            <ItemCard key={t.id} it={t} project={project} busy={busyId === t.id || busyId === 'all'}
              kind={<KindLabel w="missing_from_mom" label="Task belum ada di Scope of Work" />}
              sub={<>{taskSub(t)}<span className="block text-ink3">Disetujui: ditambahkan ke Scope of Work</span></>}
              onVerdict={(s, extra) => setVerdict(t, s, extra)} />
          ))}
          {/* Peringatan dari analisis lama (belum jadi saran): Setujui = teksnya masuk Catatan */}
          {missing.map((w) => {
            const k = `miss|${w.ref}|${w.message}`
            return (
              <MissingCard key={k} w={w} verdict={dueVerdict[k] ?? 'pending'}
                onVerdict={(v, text) => {
                  setDueVerdict((s) => ({ ...s, [k]: v }))
                  if (v === 'approved' && data) onApply({ title: null, tasks: [], decisions: [], links: [], notes: [noteItem(text ?? w.message)], analysis: data })
                }} />
            )
          })}
          {/* Keputusan bertentangan / tanpa alasan: Setujui = terima apa adanya, Edit = isi alasan, Tolak = buang */}
          {flagged.map((d) => {
            const ws = pairs.current.byItem.get(d.id) ?? []
            const conflict = ws.find((w) => w.type === 'conflict')
            return (
              <ItemCard key={d.id} it={d} project={project} busy={busyId === d.id || busyId === 'all'}
                kind={<span className="flex flex-wrap gap-1.5">{ws.map((w) => <KindLabel key={w.type} w={w.type} />)}</span>}
                sub={<>{decisionSub(d)}{conflict && <span className="mt-1 block text-ink2">{conflict.message}</span>}</>}
                onVerdict={(s, extra) => setVerdict(d, s, extra)} />
            )
          })}
          {/* Dibahas di transkrip tapi belum ada di MoM: Setujui = masuk Catatan */}
          {notes.map((n) => (
            <ItemCard key={n.id} it={n} project={project} busy={busyId === n.id || busyId === 'all'}
              kind={<KindLabel w="missing_from_mom" />}
              sub="Disetujui: ditambahkan ke Catatan MoM"
              onVerdict={(s, extra) => setVerdict(n, s, extra)} />
          ))}
          {/* Task tanpa tenggat (task di Scope of Work): Setujui = biarkan, Edit = atur tenggat di form, Tolak = abaikan */}
          {sowWarnings.map((w) => (
            <DueCard key={`due-${w.ref}`} w={w} verdict={dueVerdict[w.ref] ?? 'pending'}
              onVerdict={(v) => setDueVerdict((s) => ({ ...s, [w.ref]: v }))}
              onSetDue={onSetDue} />
          ))}
          {otherWarnings.map((w, i) => <WarningRow key={`o-${i}`} w={w} />)}
        </Section>
      )}

      {showTitle && (
        <Section label="Judul" dot="bg-ink2" n={1}>
          <ReviewCard verdict={titleVerdict} title={title} sub="Menggantikan judul MoM saat ini" busy={false}
            onApprove={() => { setTitleVerdict('approved'); onApply({ title, tasks: [], decisions: [], links: [], notes: [], analysis: data! }) }}
            onReject={() => setTitleVerdict('rejected')} onUndo={() => setTitleVerdict('pending')} />
        </Section>
      )}

      {decisions.length > 0 && (
        <Section label="Keputusan" dot="bg-ok" n={decisions.length}>
          {decisions.map((d) => (
            <ItemCard key={d.id} it={d} project={project} busy={busyId === d.id || busyId === 'all'}
              sub={decisionSub(d)}
              onVerdict={(s, extra) => setVerdict(d, s, extra)} />
          ))}
        </Section>
      )}

      {tasks.length > 0 && (
        <Section label="Action item" dot="bg-warn" n={tasks.length}>
          {tasks.map((t) => (
            <ItemCard key={t.id} it={t} project={project} busy={busyId === t.id || busyId === 'all'}
              sub={taskSub(t)}
              onVerdict={(s, extra) => setVerdict(t, s, extra)} />
          ))}
        </Section>
      )}

      {links.length > 0 && (
        <Section label="File / link" dot="bg-info" n={links.length}>
          {links.map((l) => (
            <ItemCard key={l.id} it={l} project={project} busy={busyId === l.id || busyId === 'all'}
              sub={<a href={l.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 text-info hover:underline">
                <span className="truncate">{l.url}</span><IconExt size={12} />
              </a>}
              onVerdict={(s, extra) => setVerdict(l, s, extra)} />
          ))}
        </Section>
      )}

      {!hasSuggestions && <p className="py-3 text-center text-[13px] text-ink3">Tidak ada saran baru.</p>}
      {patch.error && <div className="mt-3"><ErrorBox message={patch.error.message} /></div>}
    </>
  )

  return (
    <Card className={`flex min-w-0 flex-col overflow-hidden ${embedded ? 'border-0' : 'xl:max-h-[calc(100dvh-84px-24px)]'}`}>
      <div className="shrink-0 border-b border-line px-5 pb-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="flex items-center gap-2 text-[19px] font-semibold tracking-tight"><IconSpark size={18} />Review hasil AI</h3>
          {hasSuggestions && !analyzing && (
            <span className="ml-auto rounded-full bg-soft px-3 py-1 text-[12px] text-ink2">
              <span className="text-ok">{count.approved} disetujui</span> · <span className="text-bad">{count.rejected} ditolak</span> · {count.pending} menunggu
            </span>
          )}
        </div>
        <p className="mt-1 truncate text-[12.5px] text-ink3">
          {mom?.title ? `${mom.title} · ` : ''}cocokkan tiap draf dengan MoM sebelum menyetujui
        </p>
      </div>
      <div className={`relative min-w-0 px-4 py-4 sm:px-5 ${embedded ? '' : 'xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:overflow-x-hidden xl:overscroll-contain'}`}>{body}</div>
      {(hasSuggestions || run) && !analyzing && (
        <div className="shrink-0 border-t border-line px-5 py-3.5 sm:px-6">
          {count.pending > 0 && (
            <Button type="button" variant="dark" className="mb-3 w-full justify-center" onClick={approveAll} disabled={!!busyId}>
              <IconCheck size={16} />{busyId === 'all' ? 'Menyetujui…' : `Setujui semua (${count.pending})`}
            </Button>
          )}
          <div className="flex items-center gap-3 text-[12px] text-ink3">
            <span className="min-w-0 flex-1 truncate">{run && <>{run.model} · {timeAgo(run.createdAt)}</>}</span>
            <Button type="button" size="sm" onClick={onAnalyze} disabled={!canAnalyze || !!busyId} title={analyzeHint}>
              <IconSpark size={15} />Analisis ulang
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

function Section({ label, dot, n, children }: { label: string; dot: string; n: number; children: ReactNode }) {
  return (
    <section className="mb-4 last:mb-0">
      <h4 className="mb-2 flex items-center gap-2 text-[11.5px] uppercase tracking-[0.16em] text-ink2">
        <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />{label} · {n}
      </h4>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

const verdictBadge: Record<Exclude<Verdict, 'pending'>, { label: string; cls: string }> = {
  approved: { label: 'Disetujui', cls: 'bg-okbg text-ok' },
  rejected: { label: 'Ditolak', cls: 'bg-badbg text-bad' },
}

/** Kartu review: judul, keterangan, kutipan transkrip, lalu aksi di bawah (atau status kalau sudah diputuskan). */
function ReviewCard({
  verdict, kind, title, sub, quote, busy, onApprove, onEdit, onReject, onUndo,
}: {
  verdict: Verdict
  kind?: ReactNode
  title: string
  sub?: ReactNode
  quote?: string
  busy: boolean
  onApprove: () => void
  onEdit?: () => void
  onReject: () => void
  onUndo: () => void
}) {
  const done = verdict !== 'pending'
  return (
    <article className={`rounded-2xl border px-4 py-3.5 transition-colors ${
      verdict === 'approved' ? 'border-ok/70 bg-panel' : verdict === 'rejected' ? 'border-line bg-soft/40' : 'border-line bg-soft/60'
    }`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {kind}
          <h5 className={`break-words text-[14.5px] font-medium leading-snug [overflow-wrap:anywhere] ${verdict === 'rejected' ? 'text-ink3' : 'text-ink'}`}>{title}</h5>
          {sub && <div className="mt-1 break-words text-[12.5px] leading-snug text-ink2 [overflow-wrap:anywhere]">{sub}</div>}
        </div>
        {done && (
          <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${verdictBadge[verdict].cls}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />{verdictBadge[verdict].label}
          </span>
        )}
      </div>
      {quote && (
        <blockquote className="mt-2.5 border-l-2 border-line pl-3 text-[12px] italic leading-relaxed text-ink3">
          “{quote}”
        </blockquote>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {done ? (
          <Button type="button" size="sm" onClick={onUndo} disabled={busy}>
            <IconUndo size={14} />{busy ? 'Menyimpan…' : 'Batalkan'}
          </Button>
        ) : (
          <>
            <Button type="button" size="sm" variant="dark" onClick={onApprove} disabled={busy}>
              <IconCheck size={14} />{busy ? 'Menyimpan…' : 'Setujui'}
            </Button>
            {onEdit && (
              <Button type="button" size="sm" onClick={onEdit} disabled={busy}><IconPen size={14} />Edit</Button>
            )}
            <Button type="button" size="sm" onClick={onReject} disabled={busy}
              className="!text-bad hover:!border-bad hover:!bg-badbg">
              <IconX size={14} />Tolak
            </Button>
          </>
        )}
      </div>
    </article>
  )
}

/** Kartu saran AI dengan mode edit (judul, alasan/PIC/tenggat/URL), lalu Simpan & setujui. */
function ItemCard({
  it, project, sub, kind, busy, onVerdict,
}: {
  it: MomItem
  project: ProjectDetail
  sub: ReactNode
  /** Label jenis di atas judul (mis. "Dibahas di transkrip, tidak ada di MoM") */
  kind?: ReactNode
  busy: boolean
  onVerdict: (s: 'approved' | 'rejected' | 'suggested', extra?: ItemPatch) => void
}) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <ItemEditor it={it} project={project} busy={busy} onCancel={() => setEditing(false)}
        onSave={(p) => { onVerdict('approved', p); setEditing(false) }} />
    )
  }
  return (
    <ReviewCard verdict={verdictOf(it)} kind={kind} title={it.title} sub={sub} quote={it.quote} busy={busy}
      onApprove={() => onVerdict('approved')} onEdit={() => setEditing(true)}
      onReject={() => onVerdict('rejected')} onUndo={() => onVerdict('suggested')} />
  )
}

function ItemEditor({
  it, project, busy, onCancel, onSave,
}: {
  it: MomItem
  project: ProjectDetail
  busy: boolean
  onCancel: () => void
  onSave: (p: ItemPatch) => void
}) {
  const [title, setTitle] = useState(it.title)
  const [reason, setReason] = useState(it.reason)
  const [url, setUrl] = useState(it.url)
  const [pic, setPic] = useState(it.assigneeName ?? '')
  const [due, setDue] = useState<string | null>(it.dueDate ?? null)
  const listId = `pic-${it.id}`

  const save = () => {
    const p: ItemPatch = { title: title.trim() }
    if (it.type === 'decision') p.reason = reason
    if (it.type === 'reference') p.url = url
    if (it.type === 'task') {
      const m = project.members.find((x) => x.name.toLowerCase() === pic.trim().toLowerCase())
      p.assigneeId = m ? m.id : ''
      p.assigneeName = m ? '' : pic
      p.dueDate = due ?? ''
    }
    onSave(p)
  }

  return (
    <article className="rounded-2xl border border-ink2 bg-panel px-4 py-3.5">
      <label className="mb-2 block">
        <span className="mb-1 block text-[12px] text-ink2">
          {it.type === 'task' ? 'Task' : it.type === 'reference' ? 'Label' : it.type === 'note' ? 'Catatan' : 'Keputusan'}
        </span>
        <textarea rows={2} className={`${fieldClass} resize-y py-2 text-[13.5px] leading-snug`} value={title}
          onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>
      {it.type === 'decision' && (
        <label className="mb-2 block">
          <span className="mb-1 block text-[12px] text-ink2">Alasan</span>
          <textarea rows={2} className={`${fieldClass} resize-y py-2 text-[13px]`} value={reason} placeholder="Alasan yang disebut di meeting"
            onChange={(e) => setReason(e.target.value)} />
        </label>
      )}
      {it.type === 'reference' && (
        <label className="mb-2 block">
          <span className="mb-1 block text-[12px] text-ink2">URL</span>
          <input type="url" className={`${fieldClass} py-2 text-[13px]`} value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
      )}
      {it.type === 'task' && (
        <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block min-w-0">
            <span className="mb-1 block text-[12px] text-ink2">PIC</span>
            <input className={`${fieldClass} py-2 text-[13px]`} list={listId} value={pic} placeholder="Nama PIC"
              onChange={(e) => setPic(e.target.value)} />
            <datalist id={listId}>{project.members.map((m) => <option key={m.id} value={m.name} />)}</datalist>
          </label>
          <div className="min-w-0">
            <span className="mb-1 block text-[12px] text-ink2">Tenggat</span>
            <DatePicker label="Tenggat" placeholder="Tenggat" value={due} onChange={setDue} />
          </div>
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" size="sm" onClick={onCancel} disabled={busy}>Batal</Button>
        <Button type="button" size="sm" variant="dark" onClick={save} disabled={busy || !title.trim()}>
          <IconCheck size={14} />Simpan & setujui
        </Button>
      </div>
    </article>
  )
}

/** Peringatan "Task tanpa tenggat": Setujui (biarkan tanpa tenggat), Edit (pilih tenggat, masuk ke form), Tolak (abaikan). */
function DueCard({
  w, verdict, onVerdict, onSetDue,
}: {
  w: AIWarning
  verdict: Verdict
  onVerdict: (v: Verdict) => void
  onSetDue?: (task: string, due: string) => boolean
}) {
  const [editing, setEditing] = useState(false)
  const [due, setDue] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [setTo, setSetTo] = useState<string | null>(null)
  const pic = w.message.split(',')[0]
  if (editing) {
    return (
      <article className="rounded-2xl border border-ink2 bg-panel px-4 py-3.5">
        <KindLabel w="no_due_date" />
        <h5 className="break-words text-[14.5px] font-medium leading-snug [overflow-wrap:anywhere]">{w.ref}</h5>
        <div className="mt-1 text-[12.5px] text-ink2">PIC: {pic}</div>
        <div className="mt-3">
          <span className="mb-1 block text-[12px] text-ink2">Tenggat</span>
          <DatePicker label="Tenggat" placeholder="Pilih tenggat" value={due} onChange={setDue} />
        </div>
        {err && <p className="mt-2 text-[12px] text-bad">{err}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" size="sm" onClick={() => { setEditing(false); setErr('') }}>Batal</Button>
          <Button type="button" size="sm" variant="dark" disabled={!due}
            onClick={() => {
              if (!due) return
              if (onSetDue && !onSetDue(w.ref, due)) { setErr('Task ini tidak ditemukan di Scope of Work. Atur tenggatnya langsung di form.'); return }
              setSetTo(due); onVerdict('approved'); setEditing(false); setErr('')
            }}>
            <IconCheck size={14} />Simpan & setujui
          </Button>
        </div>
      </article>
    )
  }
  return (
    <ReviewCard verdict={verdict} kind={<KindLabel w="no_due_date" />} title={w.ref}
      sub={<>PIC: {pic} · {setTo ? <span className="text-ok">tenggat {longDate(setTo)}</span> : <span className="text-warn">belum ada tenggat</span>}</>}
      busy={false}
      onApprove={() => onVerdict('approved')} onEdit={() => setEditing(true)}
      onReject={() => onVerdict('rejected')} onUndo={() => { onVerdict('pending'); setSetTo(null) }} />
  )
}

/** Label kecil berwarna untuk jenis peringatan, dipakai di atas judul kartu. */
function KindLabel({ w, label }: { w: WarningType; label?: string }) {
  const s = warningStyle[w]
  return (
    <span className={`mb-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium ${s.cls}`}>
      {s.icon}{label ?? s.title}
    </span>
  )
}

/** Catatan buatan (bukan dari server) untuk peringatan analisis lama yang disetujui ke Catatan. */
const noteItem = (title: string): MomItem => ({
  id: `local-${title}`, type: 'note', title, reason: '', url: '', status: 'approved', source: 'ai',
  supersedesId: null, supersedes: null, verifiedBy: null, verifiedAt: null, quote: '',
})

/** Peringatan "Dibahas di transkrip" dari analisis lama: Setujui/Edit = masuk Catatan, Tolak = abaikan. */
function MissingCard({ w, verdict, onVerdict }: { w: AIWarning; verdict: Verdict; onVerdict: (v: Verdict, text?: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(w.message)
  if (editing) {
    return (
      <article className="rounded-2xl border border-ink2 bg-panel px-4 py-3.5">
        <label className="block">
          <span className="mb-1 block text-[12px] text-ink2">Catatan</span>
          <textarea rows={3} className={`${fieldClass} resize-y py-2 text-[13.5px] leading-snug`} value={text}
            onChange={(e) => setText(e.target.value)} autoFocus />
        </label>
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" size="sm" onClick={() => setEditing(false)}>Batal</Button>
          <Button type="button" size="sm" variant="dark" disabled={!text.trim()}
            onClick={() => { onVerdict('approved', text.trim()); setEditing(false) }}>
            <IconCheck size={14} />Simpan & setujui
          </Button>
        </div>
      </article>
    )
  }
  return (
    <ReviewCard verdict={verdict} kind={<KindLabel w="missing_from_mom" />} title={text}
      sub="Disetujui: ditambahkan ke Catatan MoM" quote={w.ref} busy={false}
      onApprove={() => onVerdict('approved', text)} onEdit={() => setEditing(true)}
      onReject={() => onVerdict('rejected')} onUndo={() => onVerdict('pending')} />
  )
}

function WarningRow({ w, hint }: { w: AIWarning; hint?: string }) {
  const s = warningStyle[w.type] ?? warningStyle.no_reason
  return (
    <div className={`mb-2 flex gap-2.5 rounded-[14px] px-3.5 py-3 ${s.cls}`}>
      <span className="mt-0.5">{s.icon}</span>
      <div className="min-w-0">
        <b className="block text-[13.5px] font-medium">{s.title}</b>
        <small className="block text-[12.5px] text-ink2">{w.message}</small>
        {w.type === 'missing_from_mom' && w.ref && <small className="mt-1 block font-mono text-[11.5px] text-ink3">{w.ref}</small>}
        {hint && <small className="mt-1 block text-[12px] text-ink2">{hint}</small>}
      </div>
    </div>
  )
}
