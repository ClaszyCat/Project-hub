import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IconArrow, IconLink, IconX } from './icons'

/**
 * Panel dari kanan ala Notion "side peek". Daftar di belakangnya tetap terlihat.
 * Tutup: tombol ×, Esc, atau klik area gelap. Fokus dikembalikan ke elemen pemicu.
 */
export default function SidePeek({
  open, onClose, title, onOpenFull, children,
}: {
  open: boolean
  onClose: () => void
  title: string
  onOpenFull?: () => void
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    returnFocus.current = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      // Esc di dalam palet Ctrl+K atau popup lain ditangani mereka sendiri.
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      returnFocus.current?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard ditolak browser: abaikan */
    }
  }

  return (
    <div className="fixed inset-0 z-40" role="presentation">
      <div className="peek-backdrop absolute inset-0 bg-black/30" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="peek-panel absolute inset-y-0 right-0 flex w-full flex-col border-l border-line bg-bg shadow-[-24px_0_60px_-20px_rgba(0,0,0,.35)] outline-none sm:w-[min(880px,92vw)] lg:w-[min(880px,62vw)]"
      >
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-3">
          <button type="button" onClick={onClose} aria-label="Tutup panel" title="Tutup (Esc)"
            className="grid h-9 w-9 place-items-center rounded-full text-ink2 hover:bg-soft hover:text-ink">
            <IconX size={18} />
          </button>
          {onOpenFull && (
            <button type="button" onClick={onOpenFull} title="Buka halaman penuh"
              className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-ink2 hover:bg-soft hover:text-ink">
              <span className="-rotate-45"><IconArrow size={15} /></span>Halaman penuh
            </button>
          )}
          <span className="min-w-0 flex-1 truncate px-2 text-center text-[13.5px] text-ink3">{title}</span>
          <button type="button" onClick={copyLink} title="Salin link"
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-ink2 hover:bg-soft hover:text-ink">
            <IconLink size={15} />{copied ? 'Tersalin' : 'Salin link'}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">{children}</div>
      </div>
    </div>
  )
}
