import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { IconCheck } from './icons'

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
 */
export default function Dropdown<T extends string>({
  value, options, onChange, label, leading, variant = 'field', className = '',
}: {
  value: T
  options: DropdownOption<T>[]
  onChange: (v: T) => void
  label: string
  leading?: ReactNode
  variant?: 'pill' | 'field'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value) ?? options[0]

  const openList = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const choose = (i: number) => {
    onChange(options[i].value)
    setOpen(false)
    btnRef.current?.focus()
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

  useEffect(() => {
    if (open) listRef.current?.focus()
  }, [open])

  const onListKey = (e: React.KeyboardEvent) => {
    const last = options.length - 1
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive((a) => Math.min(a + 1, last)); break
      case 'ArrowUp': e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); break
      case 'Home': e.preventDefault(); setActive(0); break
      case 'End': e.preventDefault(); setActive(last); break
      case 'Enter':
      case ' ': e.preventDefault(); choose(active); break
      case 'Escape': e.preventDefault(); e.stopPropagation(); setOpen(false); btnRef.current?.focus(); break
      case 'Tab': setOpen(false); break
    }
  }

  const trigger = variant === 'pill'
    ? 'rounded-full border border-line bg-panel px-4 py-2.5 text-sm text-ink2 hover:border-ink3'
    : 'w-full rounded-2xl border border-line bg-panel px-4 py-2.5 text-sm text-ink hover:border-ink3'

  return (
    <div ref={rootRef} className={`relative ${variant === 'field' ? 'w-full' : ''} ${className}`}>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${current.label}`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openList() }
        }}
        className={`flex items-center gap-2 outline-none focus-visible:border-ink2 focus-visible:ring-2 focus-visible:ring-ink3/40 ${trigger} ${open ? 'border-ink2' : ''}`}
      >
        {leading}
        {variant === 'pill' && <span>{label}</span>}
        <span className={`flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium text-ink ${variant === 'field' ? 'font-normal' : ''}`}>
          {variant === 'field' && current.icon}
          <span className="truncate">{current.label}</span>
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
          className={`shrink-0 text-ink3 transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-opt-${active}`}
          onKeyDown={onListKey}
          className={`absolute z-30 mt-1.5 max-h-72 min-w-full overflow-auto rounded-2xl border border-line bg-panel p-1.5 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.35)] outline-none ${
            variant === 'pill' ? 'right-0 w-max min-w-[220px]' : 'left-0'
          }`}
        >
          {options.map((o, i) => {
            const selected = o.value === value
            return (
              <li
                key={o.value}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={selected}
                onPointerEnter={() => setActive(i)}
                onClick={() => choose(i)}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2 text-sm ${
                  i === active ? 'bg-soft text-ink' : 'text-ink2'
                }`}
              >
                <span className="mt-0.5 w-4 shrink-0 text-ink3">{o.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block ${selected ? 'font-medium text-ink' : ''}`}>{o.label}</span>
                  {o.hint && <span className="block text-[12px] text-ink3">{o.hint}</span>}
                </span>
                <span className="mt-0.5 w-4 shrink-0 text-ink">{selected && <IconCheck size={15} />}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
