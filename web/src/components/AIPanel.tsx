import type { ReactNode } from 'react'
import { useAnalyzeMom, useMomAnalysis } from '../api/hooks'
import type { AIWarning, MomDetail, MomItem, WarningType } from '../api/types'
import { timeAgo } from '../lib/format'
import { IconClock, IconExt, IconInfo, IconSpark, IconVideo, IconWarn } from './icons'
import { Button, Card, ErrorBox, Pill, Spinner } from './ui'

const warningStyle: Record<WarningType, { title: string; icon: ReactNode; cls: string }> = {
  conflict: { title: 'Mungkin bertentangan dengan keputusan lama', icon: <IconWarn size={17} />, cls: 'bg-badbg text-bad' },
  no_due_date: { title: 'Task tanpa tenggat', icon: <IconClock size={17} />, cls: 'bg-warnbg text-warn' },
  no_reason: { title: 'Keputusan tanpa alasan', icon: <IconInfo size={17} />, cls: 'bg-warnbg text-warn' },
  missing_from_mom: { title: 'Dibahas di transkrip, tidak ada di MoM', icon: <IconVideo size={17} />, cls: 'bg-infobg text-info' },
}

/**
 * Panel kanan Editor MoM.
 * `dirty`: form punya perubahan yang belum disimpan. Analisis memakai versi tersimpan,
 * jadi tombol dikunci sampai PM menyimpan.
 */
export default function AIPanel({ mom, dirty }: { mom?: MomDetail; dirty: boolean }) {
  const momId = mom ? String(mom.id) : ''
  const { data, isLoading } = useMomAnalysis(momId, !!mom)
  const analyze = useAnalyzeMom(momId, mom ? String(mom.projectId) : '')

  const decisions = data?.items.filter((i) => i.type === 'decision') ?? []
  const references = data?.items.filter((i) => i.type === 'reference') ?? []
  const pending = data?.items.filter((i) => i.status === 'suggested').length ?? 0
  const hasResult = !!data?.lastRun && (data.items.length > 0 || data.warnings.length > 0 || !data.lastRun.error)
  const stale = !!mom && !!data?.lastRun && data.lastRun.version !== mom.currentVersion

  const runButton = (label: string, variant: 'dark' | 'default' = 'dark') => (
    <Button
      type="button"
      variant={variant}
      size={variant === 'dark' ? 'md' : 'sm'}
      disabled={!mom || dirty || analyze.isPending}
      title={!mom ? 'Simpan draf dulu' : dirty ? 'Simpan perubahan dulu' : undefined}
      onClick={() => analyze.mutate()}
    >
      <IconSpark size={variant === 'dark' ? 18 : 15} />{label}
    </Button>
  )

  return (
    <Card className="sticky top-[84px] overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-line px-6 py-5">
        <IconSpark /><b className="font-semibold">Analisis AI</b>
        <span className="flex-1" />
        {hasResult && pending > 0 && <Pill>{pending} belum direview</Pill>}
      </div>

      <div className="max-h-[calc(100vh-260px)] overflow-auto px-5 py-[18px]">
        {analyze.isPending ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-ink2">
            <Spinner />Membaca MoM dan transkrip…
            <span className="text-[12px] text-ink3">Bisa sampai 30 detik.</span>
          </div>
        ) : isLoading ? (
          <div className="grid place-items-center py-10"><Spinner /></div>
        ) : !hasResult ? (
          <div className="px-2.5 py-6 text-center text-ink2">
            <div className="mx-auto mb-3.5 grid h-14 w-14 place-items-center rounded-[18px] bg-soft text-ink"><IconSpark size={26} /></div>
            <b className="font-semibold text-ink">{mom ? 'Belum dianalisis' : 'Simpan draf dulu'}</b>
            <p className="mb-[18px] mt-1.5 text-[13px]">
              AI akan menarik keputusan dan file dari MoM, lalu menandai yang belum lengkap. Anda tetap yang memverifikasi.
            </p>
            {analyze.error && <div className="mb-4 text-left"><ErrorBox message={analyze.error.message} /></div>}
            {data?.lastRun?.error && !analyze.error && (
              <div className="mb-4 text-left"><ErrorBox message={`Analisis terakhir gagal: ${data.lastRun.error}`} /></div>
            )}
            {runButton(data?.lastRun?.error || analyze.error ? 'Coba lagi' : 'Analisis dengan AI')}
            {dirty && mom && <p className="mt-3 text-[12px] text-warn">Simpan perubahan dulu sebelum analisis.</p>}
          </div>
        ) : (
          <>
            {analyze.error && <div className="mb-3"><ErrorBox message={analyze.error.message} /></div>}
            {stale && (
              <div className="mb-3 rounded-2xl bg-warnbg px-3.5 py-2.5 text-[12.5px] text-warn">
                Hasil ini dari v{data!.lastRun!.version}. MoM sudah berubah, analisis ulang untuk hasil terbaru.
              </div>
            )}

            {data!.warnings.length > 0 && <Group>Perlu perhatian</Group>}
            {data!.warnings.map((w, i) => <WarningRow key={i} w={w} />)}

            {decisions.length > 0 && <Group>Keputusan</Group>}
            {decisions.map((it) => <ItemRow key={it.id} it={it} />)}

            {references.length > 0 && <Group>File / referensi</Group>}
            {references.map((it) => <ItemRow key={it.id} it={it} />)}

            {data!.items.length === 0 && (
              <p className="py-4 text-center text-sm text-ink3">AI tidak menemukan keputusan atau link di MoM ini.</p>
            )}
          </>
        )}
      </div>

      {hasResult && !analyze.isPending && (
        <div className="flex items-center gap-3 border-t border-line px-6 py-4 text-[12.5px] text-ink3">
          <span className="flex-1">
            {data!.lastRun!.model} · prompt {data!.lastRun!.promptVersion} · {timeAgo(data!.lastRun!.createdAt)}
          </span>
          {runButton('Analisis ulang', 'default')}
        </div>
      )}
    </Card>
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
        {w.type === 'missing_from_mom' && w.ref && (
          <small className="mt-1 block font-mono text-[11.5px] text-ink3">{w.ref}</small>
        )}
      </div>
    </div>
  )
}

function ItemRow({ it }: { it: MomItem }) {
  const statusPill =
    it.status === 'verified' ? <Pill tone="ok">Disetujui</Pill>
    : it.status === 'rejected' ? <Pill>Ditolak</Pill>
    : null
  return (
    <div className={`mb-2 rounded-[14px] border border-line bg-panel px-3.5 py-3 ${it.status === 'rejected' ? 'opacity-50' : ''}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 text-sm font-medium">{it.title}</div>
        {statusPill}
      </div>
      {it.type === 'decision' ? (
        <div className={`mt-0.5 text-[12.5px] ${it.reason ? 'text-ink2' : 'text-warn'}`}>
          {it.reason ? `Alasan: ${it.reason}` : 'Alasan tidak disebut di MoM.'}
        </div>
      ) : (
        <a href={it.url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 truncate text-[12.5px] text-info">
          <span className="truncate">{it.url}</span><IconExt size={13} />
        </a>
      )}
      {it.supersedes && <div className="mt-1 text-[12.5px] text-bad">Menggantikan: “{it.supersedes}”</div>}
    </div>
  )
}
