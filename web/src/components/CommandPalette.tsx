import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGlobalSearch, useMe } from '../api/hooks'
import type { GlobalHit } from '../api/types'
import { shortDate } from '../lib/format'
import {
  IconArrow, IconCheck, IconDoc, IconFolder, IconMoon, IconSearch, IconShield, IconSpark, IconUser,
} from './icons'
import { Spinner } from './ui'

type Item = {
  key: string
  group: string
  title: string
  subtitle?: string
  icon: ReactNode
  hint?: string
  superseded?: boolean
  run: () => void
}

const kindMeta: Record<GlobalHit['kind'], { group: string; icon: ReactNode }> = {
  project: { group: 'Proyek', icon: <IconFolder size={18} /> },
  mom: { group: 'MoM', icon: <IconDoc size={18} /> },
  decision: { group: 'Keputusan', icon: <IconSpark size={18} /> },
  action: { group: 'Action item', icon: <IconCheck size={18} /> },
}

/**
 * Palet perintah ala Spotlight. Buka: Ctrl+K / ⌘K atau klik kolom cari di topbar.
 * Panah atas/bawah memilih, Enter membuka, Esc menutup.
 */
export default function CommandPalette({
  open, onClose, onToggleTheme,
}: {
  open: boolean
  onClose: () => void
  onToggleTheme: () => void
}) {
  const navigate = useNavigate()
  const { data: me } = useMe()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setQ('')
    setDebounced('')
    setActive(0)
    // Tunggu dialog tampil sebelum fokus
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [open])

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 180)
    return () => clearTimeout(t)
  }, [q])

  const { data: hits, isFetching } = useGlobalSearch(open ? debounced : '')

  const go = (to: string) => () => {
    onClose()
    navigate(to)
  }

  // Halaman & aksi cepat; disaring dengan pencocokan teks sederhana.
  const actions: Item[] = useMemo(() => {
    const list: Item[] = [
      { key: 'a-proyek', group: 'Halaman', title: 'Daftar proyek', icon: <IconFolder size={18} />, run: go('/proyek') },
      { key: 'a-profil', group: 'Halaman', title: 'Pengaturan profil', icon: <IconUser size={18} />, run: go('/profil') },
      {
        key: 'a-tema', group: 'Aksi', title: 'Ganti tema terang / gelap', icon: <IconMoon size={18} />,
        run: () => { onClose(); onToggleTheme() },
      },
    ]
    if (me?.role === 'admin' || me?.role === 'pm') {
      list.splice(1, 0, {
        key: 'a-buat', group: 'Aksi', title: 'Buat proyek baru', icon: <IconFolder size={18} />,
        run: go('/proyek?buat=1'),
      })
    }
    if (me?.role === 'admin') {
      list.push(
        { key: 'a-admin', group: 'Halaman', title: 'Dashboard Admin', icon: <IconShield size={18} />, run: go('/dashboard/admin') },
        { key: 'a-ai', group: 'Halaman', title: 'Koneksi AI', subtitle: 'Dashboard Admin', icon: <IconSpark size={18} />, run: go('/dashboard/admin/ai') },
        { key: 'a-user', group: 'Halaman', title: 'User & Role', subtitle: 'Dashboard Admin', icon: <IconUser size={18} />, run: go('/dashboard/admin/user') },
      )
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.role])

  const items: Item[] = useMemo(() => {
    const term = q.trim().toLowerCase()
    const matchedActions = term
      ? actions.filter((a) => `${a.title} ${a.subtitle ?? ''}`.toLowerCase().includes(term))
      : actions
    const results: Item[] = (term.length >= 2 ? hits ?? [] : []).map((h) => {
      const meta = kindMeta[h.kind]
      const to = h.kind === 'project' ? `/proyek/${h.projectId}` : `/proyek/${h.projectId}/mom/${h.momId}`
      const sub = h.kind === 'project' ? `Client · ${h.subtitle}` : `${h.projectName} · ${h.kind === 'mom' ? h.subtitle : shortDate(h.date)}`
      return {
        key: `${h.kind}-${h.id}`, group: meta.group, title: h.title, subtitle: sub, icon: meta.icon,
        superseded: h.superseded, run: go(to),
      }
    })
    // Hasil data dulu kalau ada kata kunci, aksi di bawah; tanpa kata kunci hanya aksi.
    return term ? [...results, ...matchedActions] : matchedActions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, hits, actions])

  useEffect(() => setActive(0), [items.length, debounced])

  // Gulir item aktif ke dalam pandangan
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[active]?.run()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  let lastGroup = ''
  const term = q.trim()

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-[3px] palette-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cari"
        className="w-full max-w-[640px] overflow-hidden rounded-[22px] border border-line bg-panel/95 shadow-[0_24px_80px_-12px_rgba(0,0,0,.45)] backdrop-blur-xl palette-panel"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-line px-5">
          <span className="text-ink3"><IconSearch size={20} /></span>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari proyek, MoM, keputusan, atau halaman…"
            className="h-[58px] flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink3"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `pi-${items[active].key}` : undefined}
          />
          {isFetching && term.length >= 2 && <span className="scale-75"><Spinner /></span>}
          <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-ink3">Esc</kbd>
        </div>

        <div ref={listRef} id="palette-list" role="listbox" className="max-h-[min(60vh,440px)] overflow-y-auto p-2">
          {items.length === 0 && (
            <div className="px-4 py-10 text-center text-sm text-ink3">
              {term.length < 2 ? 'Ketik minimal 2 huruf' : isFetching ? 'Mencari…' : `Tidak ada hasil untuk “${term}”`}
            </div>
          )}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null
            lastGroup = it.group
            return (
              <div key={it.key}>
                {header && (
                  <div className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-ink3 first:pt-1">
                    {header}
                  </div>
                )}
                <div
                  id={`pi-${it.key}`}
                  data-idx={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => i !== active && setActive(i)}
                  onClick={it.run}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 ${
                    i === active ? 'bg-ink text-bg' : 'text-ink'
                  }`}
                >
                  <span className={i === active ? 'text-bg' : 'text-ink2'}>{it.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-[14.5px] ${it.superseded ? 'line-through opacity-60' : ''}`}>{it.title}</div>
                    {it.subtitle && (
                      <div className={`truncate text-[12.5px] ${i === active ? 'text-bg/70' : 'text-ink3'}`}>{it.subtitle}</div>
                    )}
                  </div>
                  {it.superseded && (
                    <span className={`text-[11.5px] ${i === active ? 'text-bg/70' : 'text-ink3'}`}>digantikan</span>
                  )}
                  {i === active && <IconArrow size={16} />}
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex items-center gap-4 border-t border-line px-5 py-2.5 text-[12px] text-ink3">
          <span><kbd className="font-sans">↑</kbd> <kbd className="font-sans">↓</kbd> pilih</span>
          <span><kbd className="font-sans">↵</kbd> buka</span>
          <span><kbd className="font-sans">esc</kbd> tutup</span>
          <span className="ml-auto">Hanya data yang boleh Anda lihat</span>
        </div>
      </div>
    </div>
  )
}
