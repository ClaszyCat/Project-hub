import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { IconX } from './icons'

/** "YYYY-MM-DD" <-> Date lokal tanpa geser zona waktu. */
const parse = (ymd: string | null | undefined) => {
  if (!ymd) return null
  const [y, m, d] = ymd.split('-').map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}
const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const sameDay = (a: Date | null, b: Date | null) => !!a && !!b && fmt(a) === fmt(b)
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] // minggu mulai Senin

/**
 * Pengganti <input type="date"> bawaan browser supaya tampilan sama di light/dark mode.
 * Nilai tetap string "YYYY-MM-DD" (kosong = belum diisi), sama seperti input bawaan.
 * Keyboard di kalender: panah pindah hari/minggu, PageUp/PageDown pindah bulan, Enter pilih, Esc tutup.
 */
export default function DatePicker({
  value, onChange, label, placeholder = 'Pilih tanggal', max, min, required, warn, title, className = '', clearable = true,
}: {
  value: string | null
  onChange: (v: string | null) => void
  label: string
  placeholder?: string
  max?: string
  min?: string
  required?: boolean
  /** Bingkai kuning (mis. task belum punya tenggat) */
  warn?: boolean
  title?: string
  className?: string
  clearable?: boolean
}) {
  const selected = parse(value)
  const maxD = parse(max)
  const minD = parse(min)
  const today = useMemo(() => {
    const t = new Date()
    return new Date(t.getFullYear(), t.getMonth(), t.getDate())
  }, [])
  const [open, setOpen] = useState(false)
  const [focusDay, setFocusDay] = useState<Date>(selected ?? today)
  const [up, setUp] = useState(false)
  const [alignRight, setAlignRight] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const id = useId()

  const disabledDay = (d: Date) => (!!maxD && d > maxD) || (!!minD && d < minD)

  const openCal = () => {
    setFocusDay(selected ?? (maxD && today > maxD ? maxD : today))
    setOpen(true)
  }
  const close = (focus = true) => {
    setOpen(false)
    if (focus) btnRef.current?.focus()
  }
  const pick = (d: Date) => {
    if (disabledDay(d)) return
    onChange(fmt(d))
    close()
  }

  // Tutup saat klik di luar
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // Posisi: buka ke atas kalau ruang bawah kurang; rata kanan kalau melewati tepi kanan layar.
  // Batasnya wadah pemotong terdekat (side peek, modal) atau layar.
  useLayoutEffect(() => {
    if (!open || !rootRef.current) return
    const r = rootRef.current.getBoundingClientRect()
    let box = { top: 0, bottom: window.innerHeight, right: window.innerWidth }
    for (let el = rootRef.current.parentElement; el; el = el.parentElement) {
      const cs = getComputedStyle(el)
      if ([cs.overflowX, cs.overflowY].some((o) => o === 'auto' || o === 'scroll' || o === 'hidden') || el.tagName === 'DIALOG') {
        const e = el.getBoundingClientRect()
        box = { top: Math.max(0, e.top), bottom: Math.min(window.innerHeight, e.bottom), right: Math.min(window.innerWidth, e.right) }
        break
      }
    }
    const need = 360
    const below = box.bottom - r.bottom
    const above = r.top - box.top
    setUp(below < need && above >= need)
    setAlignRight(r.left + 296 > box.right - 8)
  }, [open])

  // Kalender yang tetap tidak muat: gulir wadahnya supaya kalender terlihat utuh.
  const calRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) calRef.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  // Fokus ke hari aktif setiap kali berubah (navigasi keyboard)
  useEffect(() => {
    if (open) gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${fmt(focusDay)}"]`)?.focus()
  }, [open, focusDay])

  // 6 baris x 7 hari, mulai Senin
  const month = new Date(focusDay.getFullYear(), focusDay.getMonth(), 1)
  const offset = (month.getDay() + 6) % 7
  const start = addDays(month, -offset)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))

  const moveMonth = (n: number) => {
    const t = new Date(focusDay.getFullYear(), focusDay.getMonth() + n, 1)
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()
    setFocusDay(new Date(t.getFullYear(), t.getMonth(), Math.min(focusDay.getDate(), last)))
  }

  const onGridKey = (e: KeyboardEvent) => {
    const k = e.key
    if (k === 'ArrowLeft') setFocusDay((d) => addDays(d, -1))
    else if (k === 'ArrowRight') setFocusDay((d) => addDays(d, 1))
    else if (k === 'ArrowUp') setFocusDay((d) => addDays(d, -7))
    else if (k === 'ArrowDown') setFocusDay((d) => addDays(d, 7))
    else if (k === 'PageUp') moveMonth(-1)
    else if (k === 'PageDown') moveMonth(1)
    else if (k === 'Home') setFocusDay((d) => addDays(d, -((d.getDay() + 6) % 7)))
    else if (k === 'End') setFocusDay((d) => addDays(d, 6 - ((d.getDay() + 6) % 7)))
    else if (k === 'Enter' || k === ' ') pick(focusDay)
    else return
    e.preventDefault()
  }

  const shown = selected
    ? selected.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    : placeholder

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div className="relative">
        <button
          ref={btnRef}
          type="button"
          title={title}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={`${id}-cal`}
          aria-label={`${label}: ${selected ? shown : 'belum diisi'}`}
          onClick={() => (open ? close() : openCal())}
          onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openCal() } }}
          className={`flex w-full items-center gap-2 rounded-2xl border bg-panel px-4 py-2.5 text-left text-sm outline-none transition-colors hover:border-ink3 focus-visible:border-ink2 focus-visible:ring-2 focus-visible:ring-ink3/40 ${
            open ? 'border-ink2' : warn ? 'border-warn' : 'border-line'
          } ${clearable && selected ? 'pr-9' : ''}`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden className="shrink-0 text-ink3">
            <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
          <span className={`min-w-0 flex-1 truncate ${selected ? 'text-ink' : 'text-ink3'}`}>{shown}</span>
        </button>
        {clearable && selected && !required && (
          <button type="button" aria-label={`Hapus ${label.toLowerCase()}`} title="Hapus tanggal"
            onClick={() => { onChange(null); btnRef.current?.focus() }}
            className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-ink3 hover:bg-soft hover:text-ink">
            <IconX size={14} />
          </button>
        )}
      </div>

      {open && (
        <div
          ref={calRef}
          id={`${id}-cal`}
          role="dialog"
          aria-label={`Pilih ${label.toLowerCase()}`}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }}
          className={`absolute z-40 w-[288px] rounded-2xl border border-line bg-panel p-3 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.4)] ${
            up ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${alignRight ? 'right-0' : 'left-0'}`}
        >
          <div className="mb-2 flex items-center gap-1">
            <button type="button" onClick={() => moveMonth(-1)} aria-label="Bulan sebelumnya"
              className="grid h-8 w-8 place-items-center rounded-full text-ink2 hover:bg-soft hover:text-ink">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m15 6-6 6 6 6" /></svg>
            </button>
            <div className="flex-1 text-center text-sm font-semibold" aria-live="polite">
              {MONTHS[focusDay.getMonth()]} {focusDay.getFullYear()}
            </div>
            <button type="button" onClick={() => moveMonth(1)} aria-label="Bulan berikutnya"
              className="grid h-8 w-8 place-items-center rounded-full text-ink2 hover:bg-soft hover:text-ink">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[11.5px] font-medium text-ink3" aria-hidden>
            {DAYS.map((d) => <div key={d} className="py-1.5">{d}</div>)}
          </div>
          <div ref={gridRef} role="grid" onKeyDown={onGridKey} className="grid grid-cols-7 gap-y-0.5">
            {days.map((d) => {
              const other = d.getMonth() !== focusDay.getMonth()
              const sel = sameDay(d, selected)
              const isToday = sameDay(d, today)
              const isFocus = sameDay(d, focusDay)
              const dis = disabledDay(d)
              return (
                <button
                  key={fmt(d)}
                  type="button"
                  data-day={fmt(d)}
                  role="gridcell"
                  tabIndex={isFocus ? 0 : -1}
                  aria-selected={sel}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  disabled={dis}
                  onClick={() => pick(d)}
                  className={`mx-auto grid h-9 w-9 place-items-center rounded-full text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ink3/60 disabled:cursor-not-allowed disabled:opacity-30 ${
                    sel ? 'bg-ink font-semibold text-bg'
                      : isToday ? 'font-semibold text-ink ring-1 ring-inset ring-ink3 hover:bg-soft'
                      : other ? 'text-ink3 hover:bg-soft'
                      : 'text-ink hover:bg-soft'
                  }`}
                >
                  {d.getDate()}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
            {clearable && !required ? (
              <button type="button" onClick={() => { onChange(null); close() }}
                className="rounded-full px-3 py-1.5 text-[13px] text-ink2 hover:bg-soft hover:text-ink">Kosongkan</button>
            ) : <span />}
            <button type="button" onClick={() => pick(today)} disabled={disabledDay(today)}
              className="rounded-full px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-soft disabled:opacity-40">Hari ini</button>
          </div>
        </div>
      )}
    </div>
  )
}
