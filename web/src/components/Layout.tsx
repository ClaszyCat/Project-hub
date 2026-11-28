import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { useMe } from '../api/hooks'
import { originOf, switchTheme } from '../lib/theme'
import { ADMIN_MENU } from '../lib/adminMenu'
import CommandPalette from './CommandPalette'
import { IconArrow, IconBell, IconBook, IconFolder, IconLogout, IconMoon, IconSearch, IconShield, IconSun } from './icons'
import { Pill } from './ui'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] ${
    isActive ? 'bg-soft font-medium text-ink' : 'text-ink2 hover:bg-soft'
  }`

export default function Layout() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  const adminMode = me?.role === 'admin' && pathname.startsWith('/dashboard/admin')
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const isMac = navigator.platform.toLowerCase().includes('mac')

  // Ctrl+K / ⌘K membuka palet di halaman mana pun (juga saat fokus di input).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const navigate = useNavigate()
  const qc = useQueryClient()

  // Kelas .dark dipasang langsung saat klik (lihat setTheme), effect ini menjaga sinkron saat pertama render.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  const setTheme = (next: boolean, el: HTMLElement) => {
    if (next === dark) return
    switchTheme(() => {
      document.documentElement.classList.toggle('dark', next)
      setDark(next)
    }, originOf(el))
  }

  const logout = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      qc.clear()
      navigate('/login', { replace: true })
    },
  })

  return (
    <div className="grid min-h-screen grid-cols-[248px_1fr]">
      <aside className="sticky top-0 flex h-screen flex-col border-r border-line">
        <div className="flex h-16 items-center gap-2.5 border-b border-line px-[22px] text-lg font-semibold">
          <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-ink text-sm text-bg">P</span>
          Project Hub
          {adminMode && <span className="ml-auto rounded-md bg-soft px-2 py-0.5 text-[11px] font-medium text-ink2">Admin</span>}
        </div>
        {adminMode ? (
          <>
            <div className="p-3 pb-0">
              <NavLink to="/proyek" className={`${navClass({ isActive: false })} text-[14px]`}>
                <span className="rotate-180"><IconArrow size={16} /></span> Kembali ke Project Hub
              </NavLink>
            </div>
            <nav className="flex flex-col gap-1 p-3" aria-label="Menu admin">
              <span className="px-3.5 pb-1 pt-2 text-[11px] uppercase tracking-[0.18em] text-ink3">Admin</span>
              {ADMIN_MENU.map((m) => (
                <NavLink key={m.to} to={m.to} end={m.end} className={navClass}>
                  {m.icon}
                  <span className="flex-1">{m.label}</span>
                  {m.soon && <Pill tone="info">Segera</Pill>}
                </NavLink>
              ))}
            </nav>
          </>
        ) : (
          <>
            <nav className="flex flex-col gap-1 p-3">
              <NavLink to="/proyek" className={navClass}>
                <IconFolder /> Proyek
              </NavLink>
              <NavLink to="/panduan" className={navClass}>
                <IconBook /> Panduan
              </NavLink>
            </nav>
            {me?.role === 'admin' && (
              <nav className="flex flex-col gap-1 border-t border-line p-3" aria-label="Admin">
                <span className="px-3.5 pb-1 pt-1 text-[11px] uppercase tracking-[0.18em] text-ink3">Admin</span>
                <NavLink to="/dashboard/admin" className={navClass}>
                  <IconShield /> Dashboard Admin
                </NavLink>
              </nav>
            )}
          </>
        )}
        <div className="mt-auto border-t border-line p-3">
          <div className="flex gap-0.5 rounded-full bg-soft p-1">
            {[
              { on: !dark, label: 'Light', icon: <IconSun size={16} />, val: false },
              { on: dark, label: 'Dark', icon: <IconMoon size={16} />, val: true },
            ].map((t) => (
              <button
                key={t.label}
                onClick={(e) => setTheme(t.val, e.currentTarget)}
                aria-pressed={t.on}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-[13.5px] ${
                  t.on ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-2 border-b border-line bg-bg px-4 sm:gap-3 sm:px-7">
          <div className="flex-1" />
          {/* Melebar sampai 360px; di layar sempit hanya ikon. Teks tidak pernah turun baris. */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-10 min-w-0 shrink items-center gap-2.5 rounded-full border border-line bg-panel px-3 text-ink3 transition-colors hover:border-ink2 hover:text-ink2 md:w-[360px] md:px-4"
            aria-label={`Cari (${isMac ? '⌘K' : 'Ctrl+K'})`}
          >
            <IconSearch size={17} />
            <span className="hidden min-w-0 flex-1 truncate whitespace-nowrap text-left text-sm md:block">
              Cari proyek, MoM, keputusan…
            </span>
            <kbd className="hidden shrink-0 whitespace-nowrap rounded-md border border-line bg-soft px-1.5 py-0.5 font-sans text-[11px] leading-none text-ink3 lg:inline-block">
              {isMac ? '⌘ K' : 'Ctrl K'}
            </kbd>
          </button>
          <button
            type="button"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink2 hover:bg-soft hover:text-ink"
            title="Notifikasi"
            aria-label="Notifikasi"
          >
            <IconBell />
          </button>
          <NavLink
            to="/profil"
            className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-ink text-xs font-semibold text-bg ring-offset-2 ring-offset-bg hover:ring-2 hover:ring-line"
            title={me ? `${me.name} · Pengaturan profil` : 'Pengaturan profil'}
            aria-label="Pengaturan profil"
          >
            {me?.avatarUrl ? <img src={me.avatarUrl} alt="" className="h-full w-full object-cover" /> : me?.initials}
          </NavLink>
          <button
            type="button"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink2 hover:bg-soft hover:text-ink"
            title="Keluar"
            aria-label="Keluar"
            onClick={() => logout.mutate()}
          >
            <IconLogout />
          </button>
        </header>
        <main className="px-[52px] pb-16 pt-10">
          <Outlet />
        </main>
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onToggleTheme={() => {
            // Tanpa titik klik: animasi lingkaran dimulai dari tengah layar.
            switchTheme(() => {
              document.documentElement.classList.toggle('dark', !dark)
              setDark(!dark)
            }, { x: window.innerWidth / 2, y: window.innerHeight / 2 })
          }}
        />
      </div>
    </div>
  )
}
