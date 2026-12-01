import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAdminUsers } from '../../api/hooks'
import type { AdminUser, Role } from '../../api/types'
import { AddUserModal, ManageUserModal } from '../../components/UserModals'
import { Avatar, Button, Card, ErrorBox, Pill, SectionLabel, Spinner } from '../../components/ui'
import { IconCheck, IconPlus, IconSearch, IconX } from '../../components/icons'
import { shortDate } from '../../lib/format'

const roleLabel: Record<Role, string> = { admin: 'Admin', pm: 'PM', staf: 'Staf' }
const roleTone: Record<Role, 'info' | 'ok' | 'soft'> = { admin: 'info', pm: 'ok', staf: 'soft' }

const FILTERS: { value: '' | Role; label: string }[] = [
  { value: '', label: 'Semua' },
  { value: 'admin', label: 'Admin' },
  { value: 'pm', label: 'PM' },
  { value: 'staf', label: 'Staf' },
]

// Matriks hak akses per role global (sesuai api/internal/handler/access.go dan PLAN bagian 2).
const PERMS: { label: string; admin: boolean | string; pm: boolean | string; staf: boolean | string }[] = [
  { label: 'Baca proyek internal', admin: true, pm: true, staf: true },
  { label: 'Baca proyek restricted/client', admin: 'Semua', pm: 'Jika anggota', staf: 'Jika anggota' },
  { label: 'Buat proyek baru', admin: true, pm: true, staf: false },
  { label: 'Buat, verifikasi, terbitkan MoM', admin: 'Semua', pm: 'Sebagai PM proyek', staf: 'Sebagai PM proyek' },
  { label: 'Komentar, link, centang action item', admin: true, pm: 'Jika anggota', staf: 'Jika anggota' },
  { label: 'Halaman Admin & pengaturan AI', admin: true, pm: false, staf: false },
  { label: 'Tambah & kelola user', admin: true, pm: false, staf: false },
]

function Perm({ v }: { v: boolean | string }) {
  if (v === true) return <span className="text-ok" aria-label="Ya"><IconCheck size={17} /></span>
  if (v === false) return <span className="text-ink3" aria-label="Tidak"><IconX size={16} /></span>
  return <span className="text-[12.5px] text-ink2">{v}</span>
}

export default function AdminUsers() {
  const { data, isLoading, error } = useAdminUsers()
  const [role, setRole] = useState<'' | Role>('')
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState<AdminUser | null>(null)

  const users = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data ?? []).filter(
      (u) => (!role || u.role === role) && (!term || u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)),
    )
  }, [data, role, q])

  return (
    <>
      <div className="mb-[18px] flex flex-wrap items-center gap-3">
        <div className="flex w-full items-center gap-2 rounded-full border border-line bg-panel px-[18px] py-2.5 text-ink3 md:w-auto md:min-w-[300px]">
          <IconSearch />
          <input
            className="flex-1 bg-transparent text-ink outline-none placeholder:text-ink3"
            placeholder="Cari nama atau email"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Cari user"
          />
        </div>
        <div className="flex gap-0.5 rounded-full bg-soft p-1">
          {FILTERS.map((f) => {
            const n = f.value ? (data ?? []).filter((u) => u.role === f.value).length : data?.length
            return (
              <button
                key={f.value}
                onClick={() => setRole(f.value)}
                className={`rounded-full px-4 py-2 text-[13.5px] ${
                  role === f.value ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2'
                }`}
              >
                {f.label} <span className="text-ink3">{n ?? ''}</span>
              </button>
            )
          })}
        </div>
        <span className="flex-1" />
        <Button variant="dark" onClick={() => setAdding(true)}>
          <IconPlus />Tambah user
        </Button>
      </div>

      {error && <ErrorBox message={error.message} />}
      {isLoading ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : (
        <Card className="mb-[22px] overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.16em] text-ink2">
                <th className="px-5 py-4 font-medium">User</th>
                <th className="px-5 py-4 font-medium">Role global</th>
                <th className="px-5 py-4 font-medium">Proyek</th>
                <th className="px-5 py-4 font-medium">Status</th>
                <th className="px-5 py-4 font-medium">Bergabung</th>
                <th className="px-5 py-4 font-medium"><span className="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={`border-b border-line align-top last:border-0 ${u.active ? '' : 'bg-soft/40'}`}>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <span className={u.active ? '' : 'opacity-50'}><Avatar text={u.initials} /></span>
                      <div>
                        <div className={`font-medium ${u.active ? '' : 'text-ink2'}`}>
                          {u.name}{u.self && <span className="ml-1.5 text-[12.5px] font-normal text-ink3">(kamu)</span>}
                        </div>
                        <div className="text-[13px] text-ink2">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <Pill tone={roleTone[u.role]}>{roleLabel[u.role]}</Pill>
                  </td>
                  <td className="px-5 py-4">
                    {u.projects.length === 0 ? (
                      <span className="text-[13px] text-ink3">{u.role === 'admin' ? 'Akses semua proyek' : 'Belum ada'}</span>
                    ) : (
                      <div className="flex max-w-[420px] flex-wrap gap-1.5">
                        {u.projects.map((p) => (
                          <Link
                            key={p.id}
                            to={`/proyek/${p.id}`}
                            className="rounded-full bg-soft px-2.5 py-0.5 text-[12.5px] hover:bg-soft2"
                          >
                            {p.name}
                            {p.role === 'pm' && <span className="ml-1 font-medium text-info">PM</span>}
                          </Link>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {!u.active ? <Pill dot>Nonaktif</Pill>
                      : u.mustChangePassword ? <Pill dot tone="warn">Belum ganti password</Pill>
                      : <Pill dot tone="ok">Aktif</Pill>}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-[13px] text-ink2">{shortDate(u.createdAt)}</td>
                  <td className="px-5 py-4 text-right">
                    <Button size="sm" onClick={() => setManaging(u)}>Kelola</Button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-ink3">Tidak ada user yang cocok.</td></tr>
              )}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      <AddUserModal open={adding} onClose={() => setAdding(false)} />
      <ManageUserModal user={managing ? (data?.find((u) => u.id === managing.id) ?? managing) : null} onClose={() => setManaging(null)} />

      <Card className="overflow-hidden">
        <div className="px-6 pt-5"><SectionLabel>Hak akses per role global</SectionLabel></div>
        <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="border-y border-line text-left text-[11.5px] uppercase tracking-[0.16em] text-ink2">
              <th className="px-6 py-3 font-medium">Aksi</th>
              <th className="px-6 py-3 font-medium">Admin</th>
              <th className="px-6 py-3 font-medium">PM</th>
              <th className="px-6 py-3 font-medium">Staf</th>
            </tr>
          </thead>
          <tbody>
            {PERMS.map((p) => (
              <tr key={p.label} className="border-b border-line last:border-0">
                <td className="px-6 py-3">{p.label}</td>
                <td className="px-6 py-3"><Perm v={p.admin} /></td>
                <td className="px-6 py-3"><Perm v={p.pm} /></td>
                <td className="px-6 py-3"><Perm v={p.staf} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="px-6 py-4 text-[12.5px] text-ink2">
          "Sebagai PM proyek" artinya user diangkat jadi PM di proyek itu lewat Kelola anggota, apa pun role globalnya.
        </p>
      </Card>
    </>
  )
}
