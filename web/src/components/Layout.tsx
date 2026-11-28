import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { useMe } from '../api/hooks'
import { IconBell, IconBook, IconFolder, IconLogout, IconMoon, IconSearch, IconSettings, IconSun } from './icons'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] ${
    isActive ? 'bg-soft font-medium text-ink' : 'text-ink2 hover:bg-soft'
  }`

export default function Layout() {
  const { data: me } = useMe()
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  const navigate = useNavigate()
  const qc = useQueryClient()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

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
        </div>
        <nav className="flex flex-col gap-1 p-3">
          <NavLink to="/proyek" className={navClass}>
            <IconFolder /> Proyek
          </NavLink>
          <NavLink to="/panduan" className={navClass}>
            <IconBook /> Panduan
          </NavLink>
          {me?.role === 'admin' && (
            <NavLink to="/pengaturan" className={navClass}>
              <IconSettings /> Pengaturan
            </NavLink>
          )}
        </nav>
        <div className="mt-auto border-t border-line p-3">
          <div className="flex gap-0.5 rounded-full bg-soft p-1">
            {[
              { on: !dark, label: 'Light', icon: <IconSun size={16} />, val: false },
              { on: dark, label: 'Dark', icon: <IconMoon size={16} />, val: true },
            ].map((t) => (
              <button
                key={t.label}
                onClick={() => setDark(t.val)}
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
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3.5 border-b border-line bg-bg px-7">
          <div className="flex-1" />
          <div className="flex w-[280px] items-center gap-2 rounded-full border border-line bg-panel px-3.5 py-2 text-ink3">
            <IconSearch size={16} />
            <span className="text-sm">Cari halaman, aksi…</span>
            <span className="ml-auto rounded-md bg-soft px-1.5 text-[11px]">⌘K</span>
          </div>
          <button className="grid h-9 w-9 place-items-center rounded-full text-ink2 hover:bg-soft" title="Notifikasi">
            <IconBell />
          </button>
          <NavLink
            to="/profil"
            className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-ink text-xs font-semibold text-bg ring-offset-2 ring-offset-bg hover:ring-2 hover:ring-line"
            title={me ? `${me.name} · Pengaturan profil` : 'Pengaturan profil'}
            aria-label="Pengaturan profil"
          >
            {me?.avatarUrl ? <img src={me.avatarUrl} alt="" className="h-full w-full object-cover" /> : me?.initials}
          </NavLink>
          <button
            className="grid h-9 w-9 place-items-center rounded-full text-ink2 hover:bg-soft"
            title="Keluar"
            onClick={() => logout.mutate()}
          >
            <IconLogout />
          </button>
        </header>
        <main className="px-[52px] pb-16 pt-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
