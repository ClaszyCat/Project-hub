import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './ui'
import { IconInfo, IconTrash, IconWarn } from './icons'

type Tone = 'danger' | 'warn' | 'info'

export interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: Tone
}

export interface AlertOptions {
  title: string
  message?: ReactNode
  tone?: Tone
}

/** Input teks (pengganti window.prompt). validate mengembalikan pesan error atau null. */
export interface PromptOptions {
  title: string
  message?: ReactNode
  label?: string
  defaultValue?: string
  placeholder?: string
  confirmLabel?: string
  type?: 'text' | 'url'
  validate?: (v: string) => string | null
}

type Req = { id: number } & (
  | { kind: 'confirm'; o: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'alert'; o: AlertOptions; resolve: () => void }
  | { kind: 'prompt'; o: PromptOptions; resolve: (v: string | null) => void }
)

let nextId = 0

interface Api {
  confirm: (o: ConfirmOptions) => Promise<boolean>
  alert: (o: AlertOptions) => Promise<void>
  prompt: (o: PromptOptions) => Promise<string | null>
}

const Ctx = createContext<Api | null>(null)

/** Pengganti confirm()/alert()/prompt() bawaan browser, tampil sesuai tema app. */
export function useDialog(): Api {
  const api = useContext(Ctx)
  if (!api) throw new Error('useDialog harus di dalam <DialogProvider>')
  return api
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<Req | null>(null)

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setReq({ id: ++nextId, kind: 'confirm', o, resolve })), [])
  const alert = useCallback((o: AlertOptions) => new Promise<void>((resolve) => setReq({ id: ++nextId, kind: 'alert', o, resolve })), [])
  const prompt = useCallback((o: PromptOptions) => new Promise<string | null>((resolve) => setReq({ id: ++nextId, kind: 'prompt', o, resolve })), [])

  const close = (value?: boolean | string | null) => {
    if (!req) return
    if (req.kind === 'confirm') req.resolve(value === true)
    else if (req.kind === 'alert') req.resolve()
    else req.resolve(typeof value === 'string' ? value : null)
    setReq(null)
  }

  return (
    <Ctx.Provider value={{ confirm, alert, prompt }}>
      {children}
      {req && <DialogView key={req.id} req={req} onClose={close} />}
    </Ctx.Provider>
  )
}

const toneStyle: Record<Tone, { icon: ReactNode; cls: string; btn: string }> = {
  danger: { icon: <IconTrash size={20} />, cls: 'bg-badbg text-bad', btn: '!border-bad !bg-bad !text-white hover:opacity-90' },
  warn: { icon: <IconWarn size={20} />, cls: 'bg-warnbg text-warn', btn: '' },
  info: { icon: <IconInfo size={20} />, cls: 'bg-infobg text-info', btn: '' },
}

function DialogView({ req, onClose }: { req: Req; onClose: (v?: boolean | string | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(req.kind === 'prompt' ? req.o.defaultValue ?? '' : '')
  const [error, setError] = useState<string | null>(null)
  const tone: Tone = req.kind === 'prompt' ? 'info' : req.o.tone ?? (req.kind === 'confirm' ? 'danger' : 'info')
  const s = toneStyle[tone]

  useEffect(() => {
    const d = ref.current
    if (!d) return
    const prev = document.activeElement as HTMLElement | null
    d.showModal()
    // Fokus awal: kolom isian, atau tombol Batal untuk aksi berbahaya (Enter tidak langsung menghapus).
    if (req.kind === 'prompt') { inputRef.current?.focus(); inputRef.current?.select() }
    else if (req.kind === 'confirm' && tone === 'danger') cancelRef.current?.focus()
    else confirmRef.current?.focus()
    // Esc ditangani di sini (fase capture) supaya tidak ikut menutup side peek di belakangnya.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(req.kind === 'confirm' ? false : null) }
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true); if (d.open) d.close(); prev?.focus?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = () => {
    if (req.kind !== 'prompt') return onClose(true)
    const err = req.o.validate?.(value) ?? null
    if (err) { setError(err); inputRef.current?.focus(); return }
    onClose(value)
  }

  const confirmLabel = req.kind === 'alert' ? 'Mengerti' : req.o.confirmLabel ?? (req.kind === 'confirm' ? 'Hapus' : 'Simpan')
  const cancelLabel = req.kind === 'confirm' ? req.o.cancelLabel ?? 'Batal' : 'Batal'
  const titleId = 'dlg-title'
  const descId = 'dlg-desc'

  return (
    <dialog
      ref={ref}
      role={req.kind === 'alert' ? 'alertdialog' : 'dialog'}
      aria-labelledby={titleId}
      aria-describedby={req.o.message ? descId : undefined}
      onCancel={(e) => e.preventDefault()}
      onClick={(e) => e.target === ref.current && onClose(req.kind === 'confirm' ? false : null)}
      className="m-auto w-[calc(100%-32px)] max-w-[440px] rounded-3xl border border-line bg-panel p-0 text-ink shadow-[0_24px_60px_-12px_rgba(0,0,0,0.45)] backdrop:bg-black/45 dlg"
    >
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); submit() }} className="px-6 pb-5 pt-6 sm:px-7">
        <div className="flex gap-4">
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${s.cls}`} aria-hidden>{s.icon}</span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id={titleId} className="text-[17px] font-semibold leading-snug">{req.o.title}</h2>
            {req.o.message && <div id={descId} className="mt-1.5 text-[14px] leading-relaxed text-ink2">{req.o.message}</div>}
            {req.kind === 'prompt' && (
              <label className="mt-4 block">
                {req.o.label && <span className="mb-1.5 block text-[13px] font-medium text-ink2">{req.o.label}</span>}
                <input
                  ref={inputRef}
                  type={req.o.type ?? 'text'}
                  value={value}
                  placeholder={req.o.placeholder}
                  aria-invalid={!!error}
                  onChange={(e) => { setValue(e.target.value); setError(null) }}
                  className={`w-full rounded-2xl border bg-panel px-4 py-2.5 text-sm text-ink outline-none placeholder:text-ink3 focus:border-ink2 ${error ? 'border-bad' : 'border-line'}`}
                />
                {error && <span className="mt-1.5 block text-[12.5px] text-bad" role="alert">{error}</span>}
              </label>
            )}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          {req.kind !== 'alert' && (
            <Button ref={cancelRef} type="button" onClick={() => onClose(req.kind === 'confirm' ? false : null)}>{cancelLabel}</Button>
          )}
          <Button ref={confirmRef} type="submit" variant="dark" className={req.kind === 'confirm' ? s.btn : ''}>{confirmLabel}</Button>
        </div>
      </form>
    </dialog>
  )
}
