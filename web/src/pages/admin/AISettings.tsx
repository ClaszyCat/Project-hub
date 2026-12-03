import { Fragment, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAdminAIRuns, useLLMSettings, useSaveLLMSettings, useTestLLM } from '../../api/hooks'
import type { AIRunRow, AIRunStats, LLMSettings } from '../../api/types'
import { fieldClass } from '../../components/Modal'
import { Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconCheck, IconLock, IconWarn } from '../../components/icons'
import { timeAgo } from '../../lib/format'
import Dropdown from '../../components/Dropdown'

const AUTO = '__auto'

/** /dashboard/admin/ai — kiri: koneksi + riwayat analisis; kanan: kesehatan AI. */
export default function AISettingsPage() {
  const settings = useLLMSettings(true)
  const [onlyFailed, setOnlyFailed] = useState(false)
  const runs = useAdminAIRuns(onlyFailed)

  return (
    <div className="grid grid-cols-1 items-start gap-[22px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-[22px]">
        {settings.isLoading && <Card className="grid place-items-center py-16"><Spinner /></Card>}
        {settings.error && <ErrorBox message={settings.error.message} />}
        {/* key: form diisi ulang setelah simpan */}
        {settings.data && <LLMForm key={settings.data.updatedAt ?? settings.data.source} current={settings.data} />}

        <RunHistory
          runs={runs.data?.runs}
          loading={runs.isLoading}
          error={runs.error?.message}
          onlyFailed={onlyFailed}
          setOnlyFailed={setOnlyFailed}
        />
      </div>

      <aside className="flex flex-col gap-[18px] xl:sticky xl:top-[84px]">
        <HealthCard stats={runs.data?.stats} settings={settings.data} />
        <SevenDayCard stats={runs.data?.stats} />
        <LastErrorCard stats={runs.data?.stats} />
        <Card className="px-6 py-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium"><IconLock size={15} />Penyimpanan API key</div>
          <p className="text-[12.5px] leading-relaxed text-ink2">
            Key yang diatur di sini disimpan di database <b className="font-medium text-ink">tanpa enkripsi</b> dan tidak
            pernah dikirim ke browser (hanya 4 karakter terakhir). Untuk production, simpan di <code>.env</code> atau secret
            manager.
          </p>
        </Card>
      </aside>
    </div>
  )
}

function LLMForm({ current }: { current: LLMSettings }) {
  const save = useSaveLLMSettings()
  const test = useTestLLM()
  const [baseUrl, setBaseUrl] = useState(current.baseUrl === 'mock' ? '' : current.baseUrl)
  const [model, setModel] = useState(current.model)
  const [apiKey, setApiKey] = useState('')
  const [changeKey, setChangeKey] = useState(!current.hasApiKey)
  const [saved, setSaved] = useState(false)

  // Key yang dipakai saat tes: yang baru diketik, atau (undefined) key tersimpan.
  const keyForRequest = changeKey ? apiKey : undefined
  const runTest = () => test.mutate({ baseUrl, apiKey: keyForRequest })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    save.mutate({ baseUrl, model, apiKey: keyForRequest }, { onSuccess: () => setSaved(true) })
  }

  const models = test.data?.models ?? []

  return (
    <Card className="px-5 py-5 sm:px-[30px] sm:py-[26px]">
      <SectionLabel
        right={
          current.source === 'database' ? <Pill tone="info">Diatur Admin</Pill>
          : current.source === 'env' ? <Pill>Dari .env</Pill>
          : <Pill tone="warn">Belum diatur</Pill>
        }
      >
        Koneksi · OpenAI-compatible
      </SectionLabel>

      <form onSubmit={submit}>
        <div className="grid grid-cols-1 gap-x-5 gap-y-4 lg:grid-cols-2">
          <FieldBlock label="Base URL" hint={<>Sampai <code>/v1</code>. Kosongkan untuk memakai <code>.env</code>.</>}>
            <input className={fieldClass} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://localhost:20128/v1" spellCheck={false} />
          </FieldBlock>

          <FieldBlock label="API key" hint={changeKey ? 'Kosongkan kalau server tidak butuh key.' : undefined}>
            {changeKey ? (
              <input type="password" className={fieldClass} value={apiKey} autoComplete="off"
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={current.hasApiKey ? 'Key baru (kosongkan untuk menghapus)' : 'sk-…'} />
            ) : (
              <div className="flex items-center gap-2.5">
                <span className="flex-1 truncate rounded-2xl border border-line bg-soft px-4 py-2.5 text-sm text-ink2">
                  Tersimpan ••••{current.apiKeyHint}
                </span>
                <Button type="button" size="sm" onClick={() => setChangeKey(true)}>Ganti</Button>
              </div>
            )}
          </FieldBlock>

          <div className="lg:col-span-2">
            <FieldBlock label="Model" hint="Otomatis = model pertama dari GET /models. Tes koneksi untuk memuat daftar.">
              <div className="flex flex-wrap gap-2.5">
                <Dropdown
                  className="min-w-0 flex-1 basis-[220px]"
                  label="Model"
                  searchable={models.length > 8}
                  value={model || AUTO}
                  onChange={(v) => setModel(v === AUTO ? '' : v)}
                  options={[
                    { value: AUTO, label: 'Otomatis', hint: 'Model pertama dari GET /models' },
                    ...(model && !models.includes(model) ? [{ value: model, label: model, hint: 'Tersimpan' }] : []),
                    ...models.map((m) => ({ value: m, label: m })),
                  ]}
                />
                <Button type="button" onClick={runTest} disabled={!baseUrl.trim() || test.isPending}>
                  {test.isPending ? 'Menghubungi…' : 'Tes koneksi'}
                </Button>
              </div>
            </FieldBlock>
          </div>
        </div>

        {test.data && (
          <div className="mt-4 rounded-2xl bg-okbg px-4 py-3 text-[13px]">
            <span className="flex items-center gap-1.5 font-medium text-ok"><IconCheck size={15} />Terhubung · {models.length} model tersedia</span>
            {test.data.note && <span className="mt-0.5 block text-ink2">{test.data.note}</span>}
            <span className="mt-0.5 block text-ink2">Tes ini hanya membaca daftar model, belum menguji API key untuk analisis.</span>
          </div>
        )}
        {test.error && <div className="mt-4"><ErrorBox message={`Tidak bisa terhubung: ${test.error.message}`} /></div>}
        {save.error && <div className="mt-4"><ErrorBox message={save.error.message} /></div>}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          <span className="mr-auto text-[12.5px] text-ink3">
            {current.updatedBy && current.updatedAt
              ? `Diubah ${current.updatedBy} · ${timeAgo(current.updatedAt)} · berlaku tanpa restart`
              : 'Perubahan berlaku tanpa restart'}
          </span>
          {saved && !save.isPending && (
            <span className="text-sm text-ok">Tersimpan{save.data?.note ? `. ${save.data.note}` : ''}</span>
          )}
          <Button type="submit" variant="dark" disabled={save.isPending}>
            {save.isPending ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function FieldBlock({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink2">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[12px] text-ink3">{hint}</span>}
    </label>
  )
}

function fmtMs(ms: number | null | undefined) {
  if (ms == null) return '—'
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} dtk`
}

function RunHistory({
  runs, loading, error, onlyFailed, setOnlyFailed,
}: {
  runs?: AIRunRow[]
  loading: boolean
  error?: string
  onlyFailed: boolean
  setOnlyFailed: (v: boolean) => void
}) {
  const [open, setOpen] = useState<string | null>(null)

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-6 pt-5">
        <div className="flex-1"><SectionLabel>Riwayat analisis · 50 terakhir</SectionLabel></div>
        <div className="-mt-3.5 flex gap-0.5 rounded-full bg-soft p-1" role="group" aria-label="Filter riwayat">
          {[{ v: false, l: 'Semua' }, { v: true, l: 'Hanya gagal' }].map((f) => (
            <button key={f.l} type="button" aria-pressed={onlyFailed === f.v} onClick={() => setOnlyFailed(f.v)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] ${onlyFailed === f.v ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2'}`}>
              {f.l}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="px-6 pb-5"><ErrorBox message={error} /></div>}
      {loading ? (
        <div className="grid place-items-center py-12"><Spinner /></div>
      ) : runs && runs.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-ink3">
          {onlyFailed
            ? 'Tidak ada analisis yang gagal.'
            : 'Belum ada analisis. Riwayat muncul setelah PM menekan "Analisis dengan AI" di editor MoM.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-y border-line text-left text-[11.5px] uppercase tracking-[0.14em] text-ink2">
                <th className="px-6 py-3 font-medium">Waktu</th>
                <th className="px-3 py-3 font-medium">MoM</th>
                <th className="px-3 py-3 font-medium">Hasil</th>
                <th className="px-3 py-3 text-right font-medium">Lama</th>
                <th className="px-6 py-3 font-medium">Model</th>
              </tr>
            </thead>
            <tbody>
              {runs?.map((r) => {
                const key = r.createdAt + r.momId
                const isOpen = open === key
                return (
                  <Fragment key={key}>
                    <tr className={`border-b border-line align-top last:border-0 ${r.error ? 'cursor-pointer hover:bg-soft' : ''}`}
                      onClick={() => r.error && setOpen(isOpen ? null : key)}>
                      <td className="whitespace-nowrap px-6 py-3">
                        <div>{timeAgo(r.createdAt)}</div>
                        <div className="text-[12px] text-ink3">{r.by || '—'}</div>
                      </td>
                      <td className="max-w-[280px] px-3 py-3">
                        <Link to={`/proyek/${r.projectId}/mom/${r.momId}`} onClick={(e) => e.stopPropagation()}
                          className="block truncate font-medium hover:underline">{r.momTitle}</Link>
                        <div className="truncate text-[12px] text-ink3">{r.projectName} · v{r.momVersion}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {r.error ? (
                          <button type="button" aria-expanded={isOpen} className="inline-flex items-center gap-1 text-bad">
                            <IconWarn size={14} />Gagal <span className="text-[12px] text-ink3">{isOpen ? 'tutup' : 'lihat'}</span>
                          </button>
                        ) : (
                          <span className="text-ok">{r.decisions} keputusan · {r.warnings} peringatan</span>
                        )}
                      </td>
                      <td className={`whitespace-nowrap px-3 py-3 text-right tabular-nums ${r.latencyMs != null && r.latencyMs > 20000 ? 'text-warn' : ''}`}>
                        {fmtMs(r.latencyMs)}
                      </td>
                      <td className="max-w-[200px] px-6 py-3">
                        <div className="truncate">{r.model}</div>
                        <div className="text-[12px] text-ink3">prompt {r.promptVersion}</div>
                      </td>
                    </tr>
                    {isOpen && r.error && (
                      <tr className="border-b border-line bg-badbg/40">
                        <td colSpan={5} className="px-6 py-3">
                          <pre className="whitespace-pre-wrap break-words font-mono text-[12px] text-bad">{r.error}</pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function HealthCard({ stats, settings }: { stats?: AIRunStats; settings?: LLMSettings }) {
  const configured = !!settings?.baseUrl
  let tone: 'ok' | 'warn' | 'bad' = 'ok'
  let title = 'Siap dipakai'
  let body = 'Analisis terakhir berhasil.'
  if (!configured) {
    tone = 'warn'; title = 'Belum diatur'; body = 'Isi Base URL supaya PM bisa menjalankan analisis.'
  } else if (settings?.baseUrl === 'mock') {
    tone = 'warn'; title = 'Mode mock'; body = 'Hasil analisis buatan, bukan dari LLM.'
  } else if (!stats || stats.lastOk === null) {
    tone = 'warn'; title = 'Belum pernah dipakai'; body = 'Belum ada analisis. Coba jalankan satu dari editor MoM.'
  } else if (!stats.lastOk) {
    tone = 'bad'; title = 'Analisis terakhir gagal'; body = 'Cek error di bawah, lalu Tes koneksi.'
  }
  const cls = { ok: 'bg-okbg text-ok', warn: 'bg-warnbg text-warn', bad: 'bg-badbg text-bad' }[tone]

  return (
    <Card className="overflow-hidden">
      <div className={`flex items-center gap-2.5 px-6 py-4 ${cls}`}>
        {tone === 'ok' ? <IconCheck size={18} /> : <IconWarn size={18} />}
        <b className="font-semibold">{title}</b>
      </div>
      <div className="px-6 py-4">
        <p className="mb-3 text-[13px] text-ink2">{body}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
          <dt className="text-ink3">Model</dt>
          <dd className="truncate text-right">{settings?.model || 'Otomatis'}</dd>
          <dt className="text-ink3">Server</dt>
          <dd className="truncate text-right" title={settings?.baseUrl}>{settings?.baseUrl ? hostOf(settings.baseUrl) : '—'}</dd>
          <dt className="text-ink3">Terakhir dipakai</dt>
          <dd className="text-right">{stats?.lastRunAt ? timeAgo(stats.lastRunAt) : '—'}</dd>
        </dl>
      </div>
    </Card>
  )
}

function hostOf(url: string) {
  try { return new URL(url).host } catch { return url }
}

function SevenDayCard({ stats }: { stats?: AIRunStats }) {
  const ok = stats ? stats.runs7d - stats.failed7d : 0
  const rate = stats && stats.runs7d > 0 ? Math.round((ok / stats.runs7d) * 100) : null
  const avgPct = stats?.avgLatencyMs != null ? Math.min(100, (stats.avgLatencyMs / stats.timeoutMs) * 100) : 0

  return (
    <Card className="px-6 py-5">
      <SectionLabel>7 hari terakhir</SectionLabel>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div>
          <div className="text-[28px] font-semibold leading-none tabular-nums">{stats?.runs7d ?? '—'}</div>
          <div className="mt-1 text-[12.5px] text-ink2">analisis</div>
        </div>
        <div>
          <div className="text-[28px] font-semibold leading-none tabular-nums">{rate == null ? '—' : `${rate}%`}</div>
          <div className="mt-1 text-[12.5px] text-ink2">berhasil{stats && stats.failed7d > 0 ? ` · ${stats.failed7d} gagal` : ''}</div>
        </div>
      </div>
      <div className="text-[12.5px] text-ink2">
        <div className="mb-1.5 flex justify-between">
          <span>Rata-rata lama (sukses)</span>
          <span className="tabular-nums text-ink">{fmtMs(stats?.avgLatencyMs)} / batas {fmtMs(stats?.timeoutMs)}</span>
        </div>
        {/* Meter terhadap batas timeout analisis */}
        <div className="h-2 overflow-hidden rounded-full bg-soft" role="meter" aria-valuemin={0}
          aria-valuemax={stats?.timeoutMs ?? 30000} aria-valuenow={stats?.avgLatencyMs ?? 0} aria-label="Rata-rata lama analisis">
          <div className={`h-full rounded-full ${avgPct > 66 ? 'bg-warn' : 'bg-ink'}`} style={{ width: `${avgPct}%` }} />
        </div>
        {stats?.maxLatencyMs != null && (
          <div className="mt-1.5 text-ink3">Paling lama {fmtMs(stats.maxLatencyMs)}</div>
        )}
      </div>
    </Card>
  )
}

function LastErrorCard({ stats }: { stats?: AIRunStats }) {
  if (!stats?.lastError) return null
  return (
    <Card className="px-6 py-5">
      <SectionLabel right={<span className="text-[12px] text-ink3">{stats.lastErrorAt ? timeAgo(stats.lastErrorAt) : ''}</span>}>
        Error terakhir
      </SectionLabel>
      <p className="break-words font-mono text-[12px] leading-relaxed text-bad">{stats.lastError}</p>
    </Card>
  )
}
