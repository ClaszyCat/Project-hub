import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useLLMSettings, useMe, useSaveLLMSettings, useTestLLM } from '../api/hooks'
import type { LLMSettings } from '../api/types'
import { Field, fieldClass } from '../components/Modal'
import { Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../components/ui'
import { IconCheck } from '../components/icons'
import { timeAgo } from '../lib/format'

/** /pengaturan — khusus Admin. */
export default function Settings() {
  const { data: me } = useMe()
  const isAdmin = me?.role === 'admin'
  const { data, isLoading, error } = useLLMSettings(isAdmin)

  if (me && !isAdmin) return <Navigate to="/proyek" replace />

  return (
    <>
      <div className="mb-6">
        <div className="eyebrow">Admin</div>
        <h1 className="mb-1.5 mt-2.5 text-[42px] font-semibold tracking-tight">Pengaturan</h1>
        <div className="text-ink2">Perubahan langsung berlaku tanpa restart.</div>
      </div>
      {isLoading && <div className="grid place-items-center py-16"><Spinner /></div>}
      {error && <ErrorBox message={error.message} />}
      {/* key: form diisi ulang setelah simpan */}
      {data && <LLMForm key={data.updatedAt ?? data.source} current={data} />}
    </>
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
    <Card className="max-w-[760px] px-[34px] py-[30px]">
      <SectionLabel
        right={
          current.source === 'database' ? <Pill tone="info">Diatur Admin</Pill>
          : current.source === 'env' ? <Pill>Dari .env</Pill>
          : <Pill tone="warn">Belum diatur</Pill>
        }
      >
        Koneksi AI (OpenAI-compatible)
      </SectionLabel>

      <form onSubmit={submit}>
        <Field label="Base URL">
          <input className={fieldClass} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://localhost:20128/v1" />
        </Field>
        <p className="-mt-2.5 mb-4 text-[12.5px] text-ink3">
          Sampai <code>/v1</code>. Kalau server LLM jalan di laptop yang sama, <code>localhost</code> otomatis
          diarahkan ke <code>host.docker.internal</code>. Kosongkan untuk kembali memakai <code>.env</code>.
        </p>

        <Field label="API key">
          {changeKey ? (
            <input type="password" className={fieldClass} value={apiKey} autoComplete="off"
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={current.hasApiKey ? 'Key baru (kosongkan untuk menghapus)' : 'Kosongkan kalau server tidak butuh key'} />
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex-1 rounded-2xl border border-line bg-soft px-4 py-2.5 text-sm text-ink2">
                Tersimpan ••••{current.apiKeyHint}
              </span>
              <Button type="button" size="sm" onClick={() => setChangeKey(true)}>Ganti</Button>
            </div>
          )}
        </Field>

        <Field label="Model">
          <div className="flex gap-2.5">
            <select className={`${fieldClass} flex-1`} value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Otomatis (model pertama dari server)</option>
              {model && !models.includes(model) && <option value={model}>{model}</option>}
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <Button type="button" onClick={runTest} disabled={!baseUrl.trim() || test.isPending}>
              {test.isPending ? 'Menghubungi…' : 'Tes koneksi'}
            </Button>
          </div>
        </Field>

        {test.data && (
          <div className="mb-4 rounded-2xl bg-okbg px-4 py-3 text-[13px] text-ok">
            <span className="flex items-center gap-1.5 font-medium"><IconCheck size={15} />Terhubung · {models.length} model tersedia</span>
            {test.data.note && <span className="mt-0.5 block text-ink2">{test.data.note}</span>}
            <span className="mt-0.5 block text-ink2">
              Tes ini hanya mengambil daftar model. Kalau server butuh API key untuk analisis, pastikan key sudah diisi.
            </span>
          </div>
        )}
        {test.error && <div className="mb-4"><ErrorBox message={`Tidak bisa terhubung: ${test.error.message}`} /></div>}
        {save.error && <div className="mb-4"><ErrorBox message={save.error.message} /></div>}

        <div className="flex items-center justify-end gap-3">
          {saved && !save.isPending && (
            <span className="text-sm text-ok">Tersimpan{save.data?.note ? `. ${save.data.note}` : ''}</span>
          )}
          <Button type="submit" variant="dark" disabled={save.isPending}>
            {save.isPending ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </div>
      </form>

      {current.updatedBy && current.updatedAt && (
        <p className="mt-5 text-[12.5px] text-ink3">
          Terakhir diubah oleh {current.updatedBy} · {timeAgo(current.updatedAt)}
        </p>
      )}
    </Card>
  )
}
