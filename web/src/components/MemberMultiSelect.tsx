import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Avatar } from './ui'
import { IconCheck, IconSearch, IconX } from './icons'

export type MemberOption = { id: string; name: string; initials: string; role?: string }

/**
 * Pilih banyak anggota dengan dropdown + pencarian.
 * Terpilih tampil sebagai chip (bisa dihapus); daftar dibuka lewat tombol.
 * Keyboard: ↑↓ pilih, Enter/Spasi centang, Esc tutup, Backspace di kolom cari kosong menghapus chip terakhir.
 */
export default function MemberMultiSelect({
  options, value, onChange, label = 'Peserta', placeholder = 'Pilih peserta…',
}: {
  options: MemberOption[]
  value: string[]
  onChange: (ids: string[]) => void
  label?: string
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const selected = useMemo(() => options.filter((o) => value.includes(o.id)), [options, value])
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? options.filter((o) => o.name.toLowerCase().includes(t)) : options
  }, [options, q])

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])

  // Tutup saat klik di luar.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (open) {
      setActive(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    } else {
      setQ('')
    }
  }, [open])
  useEffect(() => setActive(0), [q])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, filtered.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) toggle(filtered[active].id) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    else if (e.key === 'Backspace' && q === '' && value.length) onChange(value.slice(0, -1))
  }

  const allSelected = options.length > 0 && value.length === options.length

  return (
    <div ref={rootRef} className="relative">
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-panel p-1.5 focus-within:border-ink2">
        {selected.map((m) => (
          <span key={m.id} className="flex items-center gap-1.5 rounded-full bg-soft py-0.5 pl-0.5 pr-1 text-[13px]">
            <Avatar text={m.initials} size={22} />
            <span className="max-w-[140px] truncate">{m.name}</span>
            <button type="button" onClick={() => toggle(m.id)} aria-label={`Hapus ${m.name} dari ${label.toLowerCase()}`}
              className="grid h-6 w-6 place-items-center rounded-full text-ink3 hover:bg-soft2 hover:text-ink">
              <IconX size={13} />
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          className="flex h-8 min-w-[120px] flex-1 items-center gap-2 rounded-xl px-2 text-left text-[13.5px] text-ink3 hover:text-ink2"
        >
          {selected.length === 0 ? placeholder : '+ Tambah'}
          <span className="ml-auto text-[12px]">{value.length}/{options.length}</span>
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-2xl border border-line bg-panel shadow-xl" onKeyDown={onKeyDown}>
          <div className="flex items-center gap-2 border-b border-line px-3">
            <span className="text-ink3"><IconSearch size={16} /></span>
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari nama…"
              aria-label={`Cari ${label.toLowerCase()}`}
              role="combobox"
              aria-controls={listId}
              aria-expanded="true"
              aria-activedescendant={filtered[active] ? `${listId}-${filtered[active].id}` : undefined}
              className="h-11 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink3"
            />
            <button type="button" className="shrink-0 rounded-full px-2.5 py-1 text-[12.5px] text-ink2 hover:bg-soft"
              onClick={() => onChange(allSelected ? [] : options.map((o) => o.id))}>
              {allSelected ? 'Kosongkan' : 'Pilih semua'}
            </button>
          </div>
          <ul id={listId} role="listbox" aria-multiselectable="true" aria-label={label}
            className="max-h-[260px] overflow-y-auto p-1.5">
            {filtered.length === 0 && <li className="px-3 py-4 text-center text-sm text-ink3">Tidak ada anggota bernama “{q}”</li>}
            {filtered.map((m, i) => {
              const on = value.includes(m.id)
              return (
                <li
                  key={m.id}
                  id={`${listId}-${m.id}`}
                  role="option"
                  aria-selected={on}
                  onMouseMove={() => i !== active && setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggle(m.id)}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-1.5 ${i === active ? 'bg-soft' : ''}`}
                >
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${on ? 'border-ink bg-ink text-bg' : 'border-line'}`}>
                    {on && <IconCheck size={13} />}
                  </span>
                  <Avatar text={m.initials} size={26} />
                  <span className="min-w-0 flex-1 truncate text-[14px]">{m.name}</span>
                  {m.role && <span className="shrink-0 text-[12px] text-ink3">{m.role === 'pm' ? 'PM pengelola' : 'Anggota'}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
