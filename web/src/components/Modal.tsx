import { useEffect, useRef, type ReactNode } from 'react'

/** Modal pakai <dialog> native: fokus, Esc, dan backdrop sudah ditangani browser. */
export default function Modal({
  open, onClose, title, children, width = 560,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  width?: number
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto max-h-[90vh] w-[calc(100%-32px)] rounded-3xl border border-line bg-panel p-0 text-ink backdrop:bg-black/40"
      style={{ maxWidth: width }}
    >
      {open && (
        <div className="px-5 py-6 sm:px-8 sm:py-7">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
            <button onClick={onClose} aria-label="Tutup" className="rounded-full px-2 text-xl text-ink3 hover:text-ink">
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}

export const fieldClass =
  'w-full rounded-2xl border border-line bg-panel px-4 py-2.5 text-sm text-ink outline-none placeholder:text-ink3 focus:border-ink2'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink2">{label}</span>
      {children}
    </label>
  )
}
