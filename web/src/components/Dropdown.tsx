import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { IconCheck, IconSearch } from './icons'

export interface DropdownOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  hint?: string
}

/**
 * Pengganti <select> bawaan browser supaya tampilan sama di light/dark mode.
 * Pola listbox ARIA: Enter/Spasi/↓ buka, ↑↓ Home End pindah, Enter pilih, Esc/Tab tutup.
 * variant "pill" untuk filter di toolbar, "field" untuk isian form.
 * size "sm" untuk kontrol kecil di dalam baris (mis. role anggota).
 * searchable: kolom cari di atas daftar (untuk daftar panjang seperti karyawan).
 * Daftar otomatis membuka ke atas kalau ruang di bawah tidak cukup (mis. di dasar modal).
 * multiple: pilih banyak (values + onToggle); daftar tetap terbuka setelah memilih.
 */
export default function Dropdown<T extends string>({
  value, options, onChange, label, leading, variant = 'field', size = 'md', className = '',
  placeholder, disabled, title, searchable, emptyText = 'Tidak ada pilihan', menuWidth, hideLabel, alignLeft, multiple,
}: {
  value: T | ''
  options: DropdownOption<T>[]
  onChange: (v: T) => void
  /** Mode pilih banyak: value diabaikan, onChange dipanggil untuk menambah/menghapus pilihan */
  multiple?: { values: T[]; summary: (picked: DropdownOption<T>[]) => string }
  label: string
  leading?: ReactNode
  variant?: 'pill' | 'field'
  size?: 'sm' | 'md'
  className?: string
  placeholder?: string
  disabled?: boolean
  title?: string
  searchable?: boolean
  emptyText?: string
  menuWidth?: number
  /** pill: sembunyikan teks label di tombol (label tetap dibacakan screen reader) */
  hideLabel?: boolean
  /** pill/sm: menu rata kiri tombol (default rata kanan) */
  alignLeft?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [q, setQ] = useState('')
  const [up, setUp] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const isSelected = (v: T) => (multiple ? multiple.values.includes(v) : v === value)
  const picked = multiple ? options.filter((o) => multiple.values.includes(o.value)) : []
  const current = multiple ? undefined : options.find((o) => o.value === value)
  const shownLabel = multiple ? (picked.length ? multiple.summary(picked) : undefined) : current?.label

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return options
    return options.filter((o) => `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(t))
  }, [options, q])

  const openList = () => {
    if (disabled) return
    setQ('')
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const close = (focusBtn = true) => {
    setOpen(false)
    if (focusBtn) btnRef.current?.focus()
  }
  const choose = (o: DropdownOption<T> | undefined) => {
    if (!o) return
    onChange(o.value)
    if (multiple) searchRef.current?.focus()
    else close()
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

  // Posisi menu supaya tidak terpotong oleh wadah yang memotong isi (side peek, modal) atau layar:
  // buka ke atas kalau ruang bawah kurang, batasi lebar ke wadah, geser kiri/kanan kalau melewati tepi.
  const menuRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ top: number; bottom: number; left: number; right: number } | null>(null)
  const [shift, setShift] = useState(0)

  // 1) Cari wadah pemotong & arah buka
  useLayoutEffect(() => {
    if (!open || !rootRef.current) { setBox(null); setShift(0); return }
    const r = rootRef.current.getBoundingClientRect()
    let b = { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }
    for (let el = rootRef.current.parentElement; el; el = el.parentElement) {
      const cs = getComputedStyle(el)
      const clips = [cs.overflowX, cs.overflowY].some((o) => o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip')
      if (clips || el.tagName === 'DIALOG') {
        const e = el.getBoundingClientRect()
        b = { top: Math.max(b.top, e.top), bottom: Math.min(b.bottom, e.bottom), left: Math.max(b.left, e.left), right: Math.min(b.right, e.right) }
        break
      }
    }
    const need = Math.min(300, (listRef.current?.scrollHeight ?? 240) + (searchable ? 52 : 0)) + 8
    setUp(b.bottom - r.bottom < need && r.top - b.top > b.bottom - r.bottom)
    setShift(0)
    setBox(b)
  }, [open, searchable])

  // 2) Setelah lebar maksimum diterapkan, ukur menu dan dorong masuk ke dalam wadah
  useLayoutEffect(() => {
    if (!open || !box || !menuRef.current) return
    const pad = 8
    const m = menuRef.current.getBoundingClientRect()
    let dx = 0
    if (m.right > box.right - pad) dx = box.right - pad - m.right
    if (m.left + dx < box.left + pad) dx = box.left + pad - m.left
    setShift(dx)
  }, [open, box])

  const maxW = box ? Math.max(160, box.right - box.left - 16) : undefined
  const minW = menuWidth ?? (variant === 'pill' || size === 'sm' ? 200 : undefined)

  useEffect(() => {
    if (!open) return
    if (searchable) searchRef.current?.focus()
    else listRef.current?.focus()
  }, [open, searchable])

  // Opsi aktif tetap terlihat saat navigasi keyboard
  useEffect(() => {
    if (open) document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open, id])

  const onKey = (e: React.KeyboardEvent) => {
    const last = shown.length - 1
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive((a) => Math.min(a + 1, last)); break
      case 'ArrowUp': e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); break
      case 'Home': if (!searchable) { e.preventDefault(); setActive(0) } break
      case 'End': if (!searchable) { e.preventDefault(); setActive(last) } break
      case 'Enter': e.preventDefault(); choose(shown[active]); break
      case ' ': if (!searchable) { e.preventDefault(); choose(shown[active]) } break
      // preventDefault juga mencegah <dialog> induk ikut tertutup oleh Esc
      case 'Escape': e.preventDefault(); e.stopPropagation(); close(); break
      case 'Tab': close(false); break
    }
  }

  const sm = size === 'sm'
  const trigger = variant === 'pill'
    ? `rounded-full border border-line bg-panel text-ink2 hover:border-ink3 ${sm ? 'px-3 py-1.5 text-[13px]' : 'px-4 py-2.5 text-sm'}`
    : `w-full border border-line bg-panel text-ink hover:border-ink3 ${sm ? 'rounded-full px-3 py-1.5 text-[13px]' : 'rounded-2xl px-4 py-2.5 text-sm'}`

  return (
    <div ref={rootRef} className={`relative ${variant === 'field' && !sm ? 'w-full' : ''} ${className}`}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${shownLabel ?? placeholder ?? ''}`}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openList() }
        }}
        className={`flex w-full items-center gap-2 outline-none transition-colors focus-visible:border-ink2 focus-visible:ring-2 focus-visible:ring-ink3/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line ${trigger} ${open ? 'border-ink2' : ''}`}
      >
        {leading}
        {variant === 'pill' && !hideLabel && <span>{label}</span>}
        <span className={`flex min-w-0 flex-1 items-center gap-2 text-left ${variant === 'pill' ? 'font-medium' : ''} ${shownLabel ? 'text-ink' : 'text-ink3'}`}>
          {/* Ikon opsi (mis. avatar 28px) dibatasi setinggi teks supaya tinggi tombol tetap sama dengan field lain */}
          {variant === 'field' && current?.icon && (
            <span className="-my-1 flex shrink-0 items-center [&>*]:!h-6 [&>*]:!w-6 [&>*]:!text-[10px]">{current.icon}</span>
          )}
          <span className="truncate">{shownLabel ?? placeholder ?? '—'}</span>
        </span>
        <svg width={sm ? 12 : 14} height={sm ? 12 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
          className={`shrink-0 text-ink3 transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          ref={menuRef}
          className={`absolute z-30 rounded-2xl border border-line bg-panel p-1.5 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.35)] ${
            up ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${variant === 'pill' || sm ? `${alignLeft ? 'left-0' : 'right-0'} w-max` : 'left-0 w-full'}`}
          style={{
            minWidth: minW !== undefined && maxW !== undefined ? Math.min(minW, maxW) : minW,
            maxWidth: maxW,
            transform: shift ? `translateX(${shift}px)` : undefined,
          }}
        >
          {searchable && (
            <div className="mb-1 flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-ink3 focus-within:border-ink2">
              <IconSearch size={15} />
              <input
                ref={searchRef}
                value={q}
                onChange={(e) => { setQ(e.target.value); setActive(0) }}
                onKeyDown={onKey}
                placeholder="Cari nama atau email"
                aria-label={`Cari ${label.toLowerCase()}`}
                aria-controls={`${id}-list`}
                aria-activedescendant={shown.length ? `${id}-opt-${active}` : undefined}
                className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink3"
              />
            </div>
          )}
          <ul
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-multiselectable={multiple ? true : undefined}
            aria-activedescendant={!searchable && shown.length ? `${id}-opt-${active}` : undefined}
            onKeyDown={searchable ? undefined : onKey}
            className="max-h-64 overflow-auto outline-none"
          >
            {shown.length === 0 && <li className="px-3 py-2.5 text-sm text-ink3">{emptyText}</li>}
            {shown.map((o, i) => {
              const selected = isSelected(o.value)
              return (
                <li
                  key={o.value}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={selected}
                  onPointerEnter={() => setActive(i)}
                  // preventDefault: kalau Dropdown ada di dalam <label>, klik opsi tidak ikut "mengklik" tombol (menu terbuka lagi)
                  onClick={(e) => { e.preventDefault(); choose(o) }}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm ${
                    i === active ? 'bg-soft text-ink' : 'text-ink2'
                  }`}
                >
                  {o.icon !== undefined && <span className="flex w-auto shrink-0 items-center text-ink3">{o.icon}</span>}
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${selected ? 'font-medium text-ink' : ''}`}>{o.label}</span>
                    {o.hint && <span className="block truncate text-[12px] text-ink3">{o.hint}</span>}
                  </span>
                  {multiple ? (
                    <span aria-hidden className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border ${selected ? 'border-ink bg-ink text-panel' : 'border-ink3'}`}>
                      {selected && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m5 12 5 5 9-10" /></svg>}
                    </span>
                  ) : (
                    <span className="w-4 shrink-0 text-ink">{selected && <IconCheck size={15} />}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
