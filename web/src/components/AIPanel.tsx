import { useState, type ReactNode } from 'react'
import { useAddItem, useAnalyzeMom, useMe, useMomAnalysis, usePatchItem, usePublishMom } from '../api/hooks'
import type { AIWarning, MomDetail, MomItem, PastDecisionOption, WarningType } from '../api/types'
import { timeAgo } from '../lib/format'
import { IconCheck, IconClock, IconExt, IconInfo, IconPen, IconPlus, IconSpark, IconVideo, IconWarn } from './icons'
import { fieldClass } from './Modal'
import { Button, Card, ErrorBox, Pill, Spinner } from './ui'
import Dropdown from './Dropdown'

const NONE = '__none'

const warningStyle: Record<WarningType, { title: string; icon: ReactNode; cls: string }> = {
  conflict: { title: 'Mungkin bertentangan dengan keputusan lama', icon: <IconWarn size={17} />, cls: 'bg-badbg text-bad' },
  no_due_date: { title: 'Task tanpa tenggat', icon: <IconClock size={17} />, cls: 'bg-warnbg text-warn' },
  no_reason: { title: 'Keputusan tanpa alasan', icon: <IconInfo size={17} />, cls: 'bg-warnbg text-warn' },
  missing_from_mom: { title: 'Dibahas di transkrip, tidak ada di MoM', icon: <IconVideo size={17} />, cls: 'bg-infobg text-info' },
}

/**
 * Panel kanan Editor MoM: analisis AI, review item (Setujui/Edit/Tolak), tambah manual, Terbitkan.
 * `dirty`: form punya perubahan belum disimpan. Analisis & terbit memakai versi tersimpan.
 */
export default function AIPanel({ mom, dirty, embedded }: { mom?: MomDetail; dirty: boolean; embedded?: boolean }) {
  const momId = mom ? String(mom.id) : ''
  const projectId = mom ? String(mom.projectId) : ''
  const { data: me } = useMe()
  const { data, isLoading } = useMomAnalysis(momId, !!mom)
  const analyze = useAnalyzeMom(momId, projectId)
  const patch = usePatchItem(momId, projectId)
  const add = useAddItem(momId, projectId)
  const publish = usePublishMom(momId, projectId)
  const [adding, setAdding] = useState<null | 'decision' | 'reference'>(null)
  const [published, setPublished] = useState(false)

  const items = data?.items ?? []
  const decisions = items.filter((i) => i.type === 'decision')
  const references = items.filter((i) => i.type === 'reference')
  const pending = items.filter((i) => i.status === 'suggested').length
  const toVerify = items.filter((i) => i.status === 'approved').length
  const hasRun = !!data?.lastRun
  const showList = hasRun || items.length > 0
  const stale = !!mom && !!data?.lastRun && data.lastRun.version !== mom.currentVersion
  const busy = patch.isPending || add.isPending || publish.isPending
  const actionError = patch.error ?? add.error ?? publish.error

  const lockedTitle = !mom ? 'Simpan draf dulu' : dirty ? 'Simpan perubahan dulu' : undefined
  const runButton = (label: string, small = false) => (
    <Button type="button" variant={small ? 'default' : 'dark'} size={small ? 'sm' : 'md'}
      disabled={!mom || dirty || analyze.isPending} title={lockedTitle} onClick={() => analyze.mutate()}>
      <IconSpark size={small ? 15 : 18} />{label}
    </Button>
  )

  // Bisa terbit: tidak ada item AI yang menggantung, dan ada yang perlu diverifikasi,
  // atau MoM memang belum terbit (MoM tanpa keputusan tetap boleh terbit).
  const canPublish = !!mom && !dirty && pending === 0 && (toVerify > 0 || mom.status !== 'published')

  return (
    <Card className={embedded ? 'overflow-hidden border-0' : 'sticky top-[84px] overflow-hidden'}>
      <div className="flex items-center gap-2.5 border-b border-line px-6 py-5">
        <IconSpark /><b className="font-semibold">Analisis AI</b>
        <span className="flex-1" />
        {showList && pending > 0 && <Pill>{pending} belum direview</Pill>}
      </div>

      <div className={embedded ? 'px-5 py-[18px]' : 'max-h-[calc(100vh-300px)] overflow-auto px-5 py-[18px]'}>
        {analyze.isPending ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-ink2">
            <Spinner />Membaca MoM dan transkrip…
            <span className="text-[12px] text-ink3">Bisa sampai 30 detik.</span>
          </div>
        ) : isLoading ? (
          <div className="grid place-items-center py-10"><Spinner /></div>
        ) : !showList ? (
          <div className="px-2.5 py-6 text-center text-ink2">
            <div className="mx-auto mb-3.5 grid h-14 w-14 place-items-center rounded-[18px] bg-soft text-ink"><IconSpark size={26} /></div>
            <b className="font-semibold text-ink">{mom ? 'Belum dianalisis' : 'Simpan draf dulu'}</b>
            <p className="mb-[18px] mt-1.5 text-[13px]">
              AI akan menarik keputusan dan file dari MoM, lalu menandai yang belum lengkap. Anda tetap yang memverifikasi.
            </p>
            {analyze.error && <div className="mb-4 text-left"><ErrorBox message={analyze.error.message} /></div>}
            {runButton(analyze.error ? 'Coba lagi' : 'Analisis dengan AI')}
            {dirty && mom && <p className="mt-3 text-[12px] text-warn">Simpan perubahan dulu sebelum analisis.</p>}
            {mom && (
              <p className="mt-4 text-[12.5px]">
                atau{' '}
                <button type="button" className="font-medium text-ink underline" onClick={() => setAdding('decision')}>
                  tambah keputusan manual
                </button>
              </p>
            )}
          </div>
        ) : (
          <>
            {analyze.error && <div className="mb-3"><ErrorBox message={analyze.error.message} /></div>}
            {!analyze.error && data?.lastRun?.error && (
              <div className="mb-3"><ErrorBox message={`Analisis terakhir gagal: ${data.lastRun.error}`} /></div>
            )}
            {stale && (
              <div className="mb-3 rounded-2xl bg-warnbg px-3.5 py-2.5 text-[12.5px] text-warn">
                Hasil ini dari v{data!.lastRun!.version}. MoM sudah berubah, analisis ulang untuk hasil terbaru.
              </div>
            )}

            {data!.warnings.length > 0 && <Group>Perlu perhatian</Group>}
            {data!.warnings.map((w, i) => <WarningRow key={i} w={w} />)}

            {decisions.length > 0 && <Group>Keputusan</Group>}
            {decisions.map((it) => (
              <ItemRow key={it.id} it={it} past={data!.pastDecisions} busy={busy}
                onPatch={(p) => patch.mutate({ id: it.id, patch: p })} />
            ))}

            {references.length > 0 && <Group>File / referensi</Group>}
            {references.map((it) => (
              <ItemRow key={it.id} it={it} past={[]} busy={busy}
                onPatch={(p) => patch.mutate({ id: it.id, patch: p })} />
            ))}

            {items.length === 0 && (
              <p className="py-3 text-center text-sm text-ink3">AI tidak menemukan keputusan atau link di MoM ini.</p>
            )}
          </>
        )}

        {mom && adding && (
          <AddItemForm type={adding} past={data?.pastDecisions ?? []} busy={add.isPending}
            onCancel={() => setAdding(null)}
            onSubmit={(body) => add.mutate(body, { onSuccess: () => setAdding(null) })} />
        )}
        {mom && showList && !adding && !analyze.isPending && (
          <div className="mt-3 flex gap-2">
            <Button type="button" size="sm" onClick={() => setAdding('decision')}><IconPlus size={15} />Keputusan</Button>
            <Button type="button" size="sm" onClick={() => setAdding('reference')}><IconPlus size={15} />Link</Button>
          </div>
        )}
        {actionError && <div className="mt-3"><ErrorBox message={actionError.message} /></div>}
      </div>

      {mom && (
        <div className="border-t border-line px-6 py-4">
          {published && !publish.isPending ? (
            <div className="flex items-center gap-2 text-sm text-ok">
              <IconCheck size={17} />MoM diterbitkan. Item terverifikasi masuk ke Decision History.
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex-1 text-[12.5px] text-ink2">
                {pending > 0 ? (
                  <>Review {pending} item lagi sebelum terbit.</>
                ) : (
                  <>{toVerify} item akan tercatat sebagai <b className="font-medium text-ink">Diverifikasi oleh {me?.name}</b></>
                )}
              </div>
              <Button type="button" variant="dark" disabled={!canPublish || publish.isPending}
                title={dirty ? 'Simpan perubahan dulu' : pending > 0 ? 'Masih ada item yang belum direview' : undefined}
                onClick={() => publish.mutate(undefined, { onSuccess: () => setPublished(true) })}>
                {publish.isPending ? 'Menerbitkan…' : 'Terbitkan'}
              </Button>
            </div>
          )}
          {showList && hasRun && !analyze.isPending && (
            <div className="mt-3 flex items-center gap-3 text-[12px] text-ink3">
              <span className="flex-1">
                {data!.lastRun!.model} · prompt {data!.lastRun!.promptVersion} · {timeAgo(data!.lastRun!.createdAt)}
              </span>
              {runButton('Analisis ulang', true)}
            </div>
          )}
          {showList && !hasRun && !analyze.isPending && (
            <div className="mt-3 flex justify-end">{runButton('Analisis dengan AI', true)}</div>
          )}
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

type Patch = Parameters<ReturnType<typeof usePatchItem>['mutate']>[0]['patch']

function ItemRow({
  it, past, busy, onPatch,
}: {
  it: MomItem
  past: PastDecisionOption[]
  busy: boolean
  onPatch: (p: Patch) => void
}) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <ItemEditor it={it} past={past} busy={busy} onCancel={() => setEditing(false)}
        onSave={(p) => { onPatch({ ...p, status: 'approved' }); setEditing(false) }} />
    )
  }

  const locked = it.status === 'verified'
  return (
    <div className={`mb-2 rounded-[14px] border px-3.5 py-3 ${
      it.status === 'approved' ? 'border-ok bg-okbg/40' : 'border-line bg-panel'
    } ${it.status === 'rejected' ? 'opacity-50' : ''}`}>
      <div className="flex items-start gap-2">
        <div className={`min-w-0 flex-1 text-sm font-medium ${it.status === 'rejected' ? 'line-through' : ''}`}>{it.title}</div>
        {it.source === 'manual' && <Pill>Manual</Pill>}
      </div>
      {it.type === 'decision' ? (
        <div className={`mt-0.5 text-[12.5px] ${it.reason ? 'text-ink2' : 'text-warn'}`}>
          {it.reason ? `Alasan: ${it.reason}` : 'Alasan tidak disebut di MoM.'}
        </div>
      ) : (
        <a href={it.url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 text-[12.5px] text-info">
          <span className="truncate">{it.url}</span><IconExt size={13} />
        </a>
      )}
      {it.supersedes && <div className="mt-1 text-[12.5px] text-bad">Menggantikan: “{it.supersedes}”</div>}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {locked ? (
          <Pill tone="ok"><IconCheck size={14} />Diverifikasi {it.verifiedBy}</Pill>
        ) : it.status === 'approved' ? (
          <>
            <Pill tone="ok"><IconCheck size={14} />Disetujui</Pill>
            <Button type="button" size="sm" disabled={busy} onClick={() => setEditing(true)}><IconPen size={14} />Edit</Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => onPatch({ status: 'suggested' })}>Batal</Button>
          </>
        ) : it.status === 'rejected' ? (
          <>
            <Pill>Ditolak</Pill>
            <Button type="button" size="sm" disabled={busy} onClick={() => onPatch({ status: 'suggested' })}>Batal</Button>
          </>
        ) : (
          <>
            <Button type="button" size="sm" variant="dark" disabled={busy} onClick={() => onPatch({ status: 'approved' })}>Setujui</Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => setEditing(true)}><IconPen size={14} />Edit</Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => onPatch({ status: 'rejected' })}>Tolak</Button>
          </>
        )}
      </div>
    </div>
  )
}

function SupersedesSelect({
  past, value, onChange,
}: {
  past: PastDecisionOption[]
  value: string | null
  onChange: (v: string | null) => void
}) {
  if (past.length === 0) return null
  return (
    <div className="mb-2">
      <span className="mb-1 block text-[12px] text-ink2">Menggantikan keputusan lama (opsional)</span>
      <Dropdown
        label="Menggantikan keputusan lama"
        value={value ?? NONE}
        onChange={(v) => onChange(v === NONE ? null : v)}
        searchable={past.length > 6}
        options={[
          { value: NONE, label: 'Tidak menggantikan' },
          ...past.map((p) => ({ value: p.id, label: p.title, hint: p.momTitle })),
        ]}
      />
    </div>
  )
}

function ItemEditor({
  it, past, busy, onCancel, onSave,
}: {
  it: MomItem
  past: PastDecisionOption[]
  busy: boolean
  onCancel: () => void
  onSave: (p: Patch) => void
}) {
  const [title, setTitle] = useState(it.title)
  const [reason, setReason] = useState(it.reason)
  const [url, setUrl] = useState(it.url)
  const [supersedes, setSupersedes] = useState<string | null>(it.supersedesId)

  const save = () => {
    const p: Patch = { title }
    if (it.type === 'decision') {
      p.reason = reason
      if (supersedes) p.supersedesId = supersedes
      else if (it.supersedesId) p.clearSupersedes = true
    } else {
      p.url = url
    }
    onSave(p)
  }

  return (
    <div className="mb-2 rounded-[14px] border border-ink2 bg-panel px-3.5 py-3">
      <input className={`${fieldClass} mb-2 py-2 text-[13.5px]`} value={title} aria-label="Judul"
        onChange={(e) => setTitle(e.target.value)} autoFocus />
      {it.type === 'decision' ? (
        <>
          <textarea className={`${fieldClass} mb-2 min-h-[60px] py-2 text-[13px]`} value={reason} placeholder="Alasan"
            aria-label="Alasan" onChange={(e) => setReason(e.target.value)} />
          <SupersedesSelect past={past} value={supersedes} onChange={setSupersedes} />
        </>
      ) : (
        <input type="url" className={`${fieldClass} mb-2 py-2 text-[13px]`} value={url} aria-label="URL"
          onChange={(e) => setUrl(e.target.value)} />
      )}
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" onClick={onCancel}>Batal</Button>
        <Button type="button" size="sm" variant="dark" disabled={busy || !title.trim()} onClick={save}>Simpan & setujui</Button>
      </div>
    </div>
  )
}

function AddItemForm({
  type, past, busy, onCancel, onSubmit,
}: {
  type: 'decision' | 'reference'
  past: PastDecisionOption[]
  busy: boolean
  onCancel: () => void
  onSubmit: (body: { type: 'decision' | 'reference'; title: string; reason?: string; url?: string; supersedesId?: string | null }) => void
}) {
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [url, setUrl] = useState('')
  const [supersedes, setSupersedes] = useState<string | null>(null)

  // Sengaja bukan <form>: panel ini ada di dalam <form> editor MoM (form bersarang tidak valid).
  const submit = () => {
    onSubmit(type === 'decision' ? { type, title, reason, supersedesId: supersedes } : { type, title, url })
  }

  return (
    <div className="mt-3 rounded-[14px] border border-ink2 bg-panel px-3.5 py-3">
      <div className="mb-2 text-[12.5px] font-medium text-ink2">
        {type === 'decision' ? 'Tambah keputusan' : 'Tambah link'} · langsung disetujui
      </div>
      {type === 'decision' ? (
        <>
          <input className={`${fieldClass} mb-2 py-2 text-[13.5px]`} value={title} placeholder="Keputusan"
            aria-label="Keputusan" onChange={(e) => setTitle(e.target.value)} autoFocus />
          <textarea className={`${fieldClass} mb-2 min-h-[60px] py-2 text-[13px]`} value={reason} placeholder="Alasan"
            aria-label="Alasan" onChange={(e) => setReason(e.target.value)} />
          <SupersedesSelect past={past} value={supersedes} onChange={setSupersedes} />
        </>
      ) : (
        <>
          <input className={`${fieldClass} mb-2 py-2 text-[13.5px]`} value={title} placeholder="Label, mis. Figma · Iconography v3"
            aria-label="Label" onChange={(e) => setTitle(e.target.value)} autoFocus />
          <input type="url" className={`${fieldClass} mb-2 py-2 text-[13px]`} value={url} placeholder="https://"
            aria-label="URL" onChange={(e) => setUrl(e.target.value)} />
        </>
      )}
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" onClick={onCancel}>Batal</Button>
        <Button type="button" size="sm" variant="dark"
          disabled={busy || (type === 'decision' ? !title.trim() : !url.trim())}
          onClick={submit}>
          Tambah
        </Button>
      </div>
    </div>
  )
}
