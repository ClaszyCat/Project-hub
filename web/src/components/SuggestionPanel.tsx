import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMomAnalysis, usePatchItem } from '../api/hooks'
import type { AIWarning, MomAnalysis, MomDetail, MomItem, WarningType } from '../api/types'
import { timeAgo } from '../lib/format'
import { IconCheck, IconClock, IconExt, IconInfo, IconSpark, IconVideo, IconWarn } from './icons'
import { Button, Card, ErrorBox, Pill, Spinner } from './ui'

const warningStyle: Record<WarningType, { title: string; icon: ReactNode; cls: string }> = {
  conflict: { title: 'Mungkin bertentangan dengan keputusan lama', icon: <IconWarn size={17} />, cls: 'bg-badbg text-bad' },
  no_due_date: { title: 'Task tanpa tenggat', icon: <IconClock size={17} />, cls: 'bg-warnbg text-warn' },
  no_reason: { title: 'Keputusan tanpa alasan', icon: <IconInfo size={17} />, cls: 'bg-warnbg text-warn' },
  missing_from_mom: { title: 'Dibahas di transkrip, tidak ada di MoM', icon: <IconVideo size={17} />, cls: 'bg-infobg text-info' },
}

/** Yang dipilih PM dari saran AI; editor MoM memasukkannya ke form. */
export interface AppliedSuggestions {
  title: string | null
  tasks: MomItem[]
  decisions: MomItem[]
  links: MomItem[]
  analysis: MomAnalysis
}

/**
 * Langkah 2-3 alur MoM: tombol Analisis AI, lalu checklist saran (judul, task, keputusan, link).
 * "Masukkan ke MoM" memindahkan yang dicentang ke form (langkah 4: PM mengedit di form),
 * lalu Simpan menerbitkan MoM. Saran yang tidak dicentang ditolak saat Simpan.
 */
export default function SuggestionPanel({
  mom, analyzing, analyzeError, onAnalyze, canAnalyze, analyzeHint, onApply, embedded,
}: {
  mom?: MomDetail
  analyzing: boolean
  analyzeError?: string
  onAnalyze: () => void
  canAnalyze: boolean
  analyzeHint?: string
  onApply: (s: AppliedSuggestions) => void
  embedded?: boolean
}) {
  const momId = mom?.id ?? ''
  const { data, isLoading } = useMomAnalysis(momId, !!mom)
  const patch = usePatchItem(momId, mom?.projectId ?? '')

  // Saran yang belum direview = bisa dipilih. Yang sudah dimasukkan (approved) / terverifikasi tampil sebagai riwayat.
  const open = useMemo(() => (data?.items ?? []).filter((i) => i.source === 'ai' && i.status === 'suggested'), [data])
  const done = useMemo(() => (data?.items ?? []).filter((i) => i.status === 'approved' || i.status === 'verified'), [data])
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [useTitle, setUseTitle] = useState(true)
  const [applied, setApplied] = useState(false)

  // Saran baru: semua dicentang dulu (PM tinggal membuang yang tidak perlu).
  const openKey = open.map((i) => i.id).join(',')
  useEffect(() => {
    setChecked(new Set(open.map((i) => i.id)))
    setUseTitle(true)
    setApplied(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, data?.suggestedTitle])

  const toggle = (id: string) =>
    setChecked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const tasks = open.filter((i) => i.type === 'task')
  const decisions = open.filter((i) => i.type === 'decision')
  const links = open.filter((i) => i.type === 'reference')
  const title = data?.suggestedTitle ?? ''
  const nChecked = open.filter((i) => checked.has(i.id)).length + (title && useTitle ? 1 : 0)
  const hasSuggestions = open.length > 0 || !!title

  const apply = async () => {
    if (!data) return
    const pick = (xs: MomItem[]) => xs.filter((i) => checked.has(i.id))
    // Yang dipilih ditandai disetujui (keputusan & link ikut terverifikasi saat Simpan).
    await Promise.all(open.filter((i) => checked.has(i.id)).map((i) =>
      patch.mutateAsync({ id: i.id, patch: { status: 'approved' } })))
    onApply({
      title: title && useTitle ? title : null,
      tasks: pick(tasks), decisions: pick(decisions), links: pick(links), analysis: data,
    })
    setApplied(true)
  }

  const run = data?.lastRun
  const body = (
    <>
      {analyzing ? (
        <div className="flex flex-col items-center gap-3 py-10 text-sm text-ink2">
          <Spinner />Membaca transkrip…
          <span className="text-[12px] text-ink3">Bisa sampai 30 detik.</span>
        </div>
      ) : isLoading && mom ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : !hasSuggestions && !run ? (
        <div className="px-2 py-5 text-center text-ink2">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink"><IconSpark size={22} /></div>
          <b className="font-semibold text-ink">Belum dianalisis</b>
          <p className="mx-auto mb-4 mt-1 max-w-xs text-[13px]">
            AI membaca transkrip lalu menyarankan judul, task, keputusan, dan link. Anda memilih mana yang dipakai.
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
              AI masih mode uji: hanya bisa membaca bagian "Langkah Selanjutnya" dari ringkasan Fathom. Admin bisa
              menyambungkan LLM di Dashboard Admin, Koneksi AI.
            </p>
          )}

          {data!.warnings.length > 0 && <Group>Perlu perhatian</Group>}
          {data!.warnings.map((w, i) => <WarningRow key={i} w={w} />)}

          {hasSuggestions ? (
            <>
              {title && (
                <>
                  <Group>Judul</Group>
                  <Check checked={useTitle} onChange={() => setUseTitle((v) => !v)} title={title} sub="Bisa diubah setelah dimasukkan" />
                </>
              )}
              <Section label="Scope of Work" items={tasks} checked={checked} toggle={toggle}
                sub={(t) => `${t.assigneeName || 'Tanpa PIC'}${t.assigneeId ? '' : t.assigneeName ? ' (tamu)' : ''}${t.dueDate ? ` · tenggat ${t.dueDate}` : ''}`} />
              <Section label="Keputusan" items={decisions} checked={checked} toggle={toggle}
                sub={(d) => [d.reason ? `Alasan: ${d.reason}` : 'Alasan tidak disebut', d.supersedes ? `Menggantikan "${d.supersedes}"` : ''].filter(Boolean).join(' · ')}
                warn={(d) => !d.reason || !!d.supersedes} />
              <Section label="File / link" items={links} checked={checked} toggle={toggle}
                sub={(l) => l.url} />
            </>
          ) : (
            <p className="py-3 text-center text-[13px] text-ink3">
              {applied ? 'Saran sudah dimasukkan ke MoM. Edit di form, lalu Simpan.' : 'Tidak ada saran baru.'}
            </p>
          )}

          {done.length > 0 && (
            <details className="mt-4 text-[12.5px] text-ink2">
              <summary className="cursor-pointer select-none">{done.length} item sudah masuk MoM</summary>
              <ul className="mt-2 space-y-1">
                {done.map((i) => (
                  <li key={i.id} className="flex items-start gap-1.5">
                    <span className="mt-0.5 text-ok"><IconCheck size={13} /></span>
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{i.title}{i.status === 'verified' && <span className="text-ink3"> · terverifikasi</span>}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {patch.error && <div className="mt-3"><ErrorBox message={patch.error.message} /></div>}
    </>
  )

  return (
    <Card className={`flex min-w-0 flex-col overflow-hidden ${embedded ? 'border-0' : 'xl:max-h-[calc(100dvh-84px-24px)]'}`}>
      <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-6 py-5">
        <IconSpark /><b className="font-semibold">Saran AI</b>
        <span className="flex-1" />
        {hasSuggestions && !analyzing && <Pill>{nChecked} dipilih</Pill>}
      </div>
      <div className={`relative min-w-0 px-5 py-[18px] ${embedded ? '' : 'xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:overflow-x-hidden xl:overscroll-contain'}`}>{body}</div>
      {(hasSuggestions || run) && !analyzing && (
        <div className="shrink-0 border-t border-line px-6 py-4">
          {hasSuggestions && (
            <Button type="button" variant="dark" className="mb-3 w-full justify-center" onClick={apply}
              disabled={nChecked === 0 || patch.isPending}>
              {patch.isPending ? 'Memasukkan…' : `Masukkan ${nChecked} ke MoM`}
            </Button>
          )}
          <div className="flex items-center gap-3 text-[12px] text-ink3">
            <span className="flex-1">{run && <>{run.model} · {timeAgo(run.createdAt)}</>}</span>
            <Button type="button" size="sm" onClick={onAnalyze} disabled={!canAnalyze} title={analyzeHint}>
              <IconSpark size={15} />Analisis ulang
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

function Section({
  label, items, checked, toggle, sub, warn,
}: {
  label: string
  items: MomItem[]
  checked: Set<string>
  toggle: (id: string) => void
  sub: (i: MomItem) => string
  warn?: (i: MomItem) => boolean
}) {
  if (items.length === 0) return null
  return (
    <>
      <Group>{label}</Group>
      {items.map((i) => (
        <Check key={i.id} checked={checked.has(i.id)} onChange={() => toggle(i.id)} title={i.title} sub={sub(i)}
          warn={warn?.(i)} link={i.type === 'reference' ? i.url : undefined} />
      ))}
    </>
  )
}

function Check({
  checked, onChange, title, sub, warn, link,
}: {
  checked: boolean
  onChange: () => void
  title: string
  sub?: string
  warn?: boolean
  link?: string
}) {
  return (
    // relative: checkbox sr-only (absolute) tetap di dalam area gulir panel, tidak memanjangkan halaman
    <label className={`relative mb-1.5 flex min-w-0 cursor-pointer items-start gap-3 rounded-[14px] border px-3.5 py-2.5 transition-colors ${
      checked ? 'border-ink2 bg-panel' : 'border-line bg-soft/40'
    }`}>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border peer-focus-visible:ring-2 peer-focus-visible:ring-ink3/50 ${
        checked ? 'border-ink bg-ink text-bg' : 'border-ink3'
      }`}>{checked && <IconCheck size={12} />}</span>
      <span className="min-w-0 flex-1">
        <span className={`block break-words text-[13.5px] [overflow-wrap:anywhere] ${checked ? 'font-medium text-ink' : 'text-ink2'}`}>{title}</span>
        {sub && (
          <span className={`mt-0.5 flex items-center gap-1 text-[12px] ${warn ? 'text-warn' : 'text-ink3'}`}>
            <span className="truncate">{sub}</span>
            {link && <a href={link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="shrink-0 text-info" aria-label="Buka link"><IconExt size={12} /></a>}
          </span>
        )}
      </span>
    </label>
  )
}

function Group({ children }: { children: ReactNode }) {
  return <div className="mb-2 mt-4 text-[11.5px] uppercase tracking-[0.18em] text-ink2 first:mt-0">{children}</div>
}

function WarningRow({ w }: { w: AIWarning }) {
  const s = warningStyle[w.type] ?? warningStyle.no_reason
  return (
    <div className={`mb-2 flex gap-2.5 rounded-[14px] px-3.5 py-3 ${s.cls}`}>
      <span className="mt-0.5">{s.icon}</span>
      <div className="min-w-0">
        <b className="block text-[13.5px] font-medium">{s.title}</b>
        <small className="block text-[12.5px] text-ink2">{w.message}</small>
        {w.type === 'missing_from_mom' && w.ref && <small className="mt-1 block font-mono text-[11.5px] text-ink3">{w.ref}</small>}
      </div>
    </div>
  )
}
