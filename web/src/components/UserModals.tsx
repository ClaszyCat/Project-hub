import { useState, type FormEvent } from 'react'
import { useCreateUser, useResetPassword, useUpdateUser } from '../api/hooks'
import type { AdminUser, Role } from '../api/types'
import Modal, { Field, fieldClass } from './Modal'
import Dropdown, { type DropdownOption } from './Dropdown'
import { Avatar, Button, ErrorBox } from './ui'
import { IconCheck, IconLock, IconShield } from './icons'
import { useDialog } from './ConfirmDialog'

export const ROLE_OPTIONS: DropdownOption<Role>[] = [
  { value: 'staf', label: 'Staf', hint: 'Akses proyek tempat dia jadi anggota' },
  { value: 'pm', label: 'PM', hint: 'Bisa membuat proyek baru' },
  { value: 'admin', label: 'Admin', hint: 'Akses semua proyek & halaman Admin' },
]

/** Password sementara: tampil sekali, tombol Salin. */
function TempPassword({ email, password }: { email: string; password: string }) {
  const [copied, setCopied] = useState<'pw' | 'all' | null>(null)
  const copy = async (text: string, kind: 'pw' | 'all') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
    } catch {
      setCopied(null)
    }
  }
  const message = `Akun Project Hub kamu:\n${window.location.origin}/login\nEmail: ${email}\nPassword sementara: ${password}\nSetelah login, kamu akan diminta membuat password baru.`
  return (
    <div className="rounded-2xl border border-line bg-soft px-4 py-4">
      <div className="mb-1 text-[12.5px] font-medium text-ink2">Password sementara</div>
      <div className="flex flex-wrap items-center gap-2.5">
        <code className="select-all rounded-xl bg-panel px-3 py-2 font-mono text-[17px] tracking-wider text-ink" aria-label="Password sementara">
          {password}
        </code>
        <Button type="button" size="sm" onClick={() => copy(password, 'pw')}>
          {copied === 'pw' ? <><IconCheck size={14} />Tersalin</> : 'Salin password'}
        </Button>
        <Button type="button" size="sm" variant="dark" onClick={() => copy(message, 'all')}>
          {copied === 'all' ? <><IconCheck size={14} />Tersalin</> : 'Salin pesan untuk user'}
        </Button>
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-[12.5px] text-warn">
        <span className="mt-0.5"><IconLock size={14} /></span>
        Hanya ditampilkan sekali. Kirim ke user lewat Telegram/WA; user wajib menggantinya saat login pertama.
      </p>
    </div>
  )
}

export function AddUserModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Tambah user" width={520}>
      {open && <AddUserForm onDone={onClose} />}
    </Modal>
  )
}

function AddUserForm({ onDone }: { onDone: () => void }) {
  const create = useCreateUser()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('staf')
  const [result, setResult] = useState<{ email: string; password: string; name: string } | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    create.mutate({ name, email, role }, {
      onSuccess: (r) => setResult({ email: r.user.email, password: r.tempPassword, name: r.user.name }),
    })
  }

  if (result) {
    return (
      <div>
        <p className="mb-4 flex items-center gap-2 text-sm text-ok" aria-live="polite">
          <IconCheck size={17} /><span><b className="font-medium">{result.name}</b> berhasil ditambahkan.</span>
        </p>
        <TempPassword email={result.email} password={result.password} />
        <div className="mt-6 flex justify-end">
          <Button variant="dark" onClick={onDone}>Selesai</Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit}>
      <Field label="Nama lengkap">
        <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoFocus />
      </Field>
      <Field label="Email">
        <input type="email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} required
          placeholder="nama@perusahaan.com" autoComplete="off" />
      </Field>
      <div className="mb-4">
        <span className="mb-1.5 block text-[13px] font-medium text-ink2">Role global</span>
        <Dropdown label="Role global" value={role} onChange={setRole} options={ROLE_OPTIONS} />
      </div>
      <p className="mb-5 text-[12.5px] text-ink2">
        Password sementara dibuat otomatis setelah user disimpan. Akses ke proyek tertentu diatur PM lewat Kelola anggota.
      </p>
      {create.error && <div className="mb-4"><ErrorBox message={create.error.message} /></div>}
      <div className="flex justify-end gap-2.5">
        <Button type="button" onClick={onDone}>Batal</Button>
        <Button type="submit" variant="dark" disabled={create.isPending}>{create.isPending ? 'Menyimpan…' : 'Tambah user'}</Button>
      </div>
    </form>
  )
}

export function ManageUserModal({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  return (
    <Modal open={!!user} onClose={onClose} title="Kelola user" width={540}>
      {user && <ManageUserForm key={user.id} user={user} onDone={onClose} />}
    </Modal>
  )
}

function ManageUserForm({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const update = useUpdateUser()
  const reset = useResetPassword()
  const dialog = useDialog()
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [role, setRole] = useState<Role>(user.role)
  const [tempPw, setTempPw] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const changes = {
    ...(name.trim() !== user.name ? { name } : {}),
    ...(email.trim().toLowerCase() !== user.email ? { email } : {}),
    ...(role !== user.role ? { role } : {}),
  }
  const dirty = Object.keys(changes).length > 0
  const error = update.error ?? reset.error

  const save = (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    update.mutate({ id: user.id, ...changes }, { onSuccess: () => setSaved(true) })
  }

  const toggleActive = async () => {
    if (user.active) {
      const ok = await dialog.confirm({
        title: `Nonaktifkan ${user.name}?`,
        message: 'User tidak bisa login dan sesi yang sedang berjalan langsung berakhir. Nama tetap tampil di MoM dan keputusan lama. Bisa diaktifkan lagi kapan saja.',
        confirmLabel: 'Nonaktifkan',
      })
      if (!ok) return
    }
    update.mutate({ id: user.id, active: !user.active }, { onSuccess: onDone })
  }

  const resetPw = async () => {
    const ok = await dialog.confirm({
      title: `Reset password ${user.name}?`,
      message: 'Password lama langsung tidak berlaku dan user ter-logout dari semua perangkat. Kirim password sementara yang baru ke user.',
      confirmLabel: 'Reset password',
      tone: 'warn',
    })
    if (ok) reset.mutate(user.id, { onSuccess: (r) => setTempPw(r.tempPassword) })
  }

  return (
    <div>
      <div className="mb-5 flex items-center gap-3">
        <Avatar text={user.initials} size={44} />
        <div className="min-w-0">
          <div className="truncate font-medium">{user.name}{user.self && <span className="ml-1.5 text-[12.5px] text-ink3">(kamu)</span>}</div>
          <div className="truncate text-[13px] text-ink2">{user.email}</div>
        </div>
      </div>

      <form onSubmit={save} onChange={() => setSaved(false)}>
        <Field label="Nama lengkap">
          <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </Field>
        <Field label="Email">
          <input type="email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
        </Field>
        <div className="mb-4">
          <span className="mb-1.5 block text-[13px] font-medium text-ink2">Role global</span>
          <Dropdown label="Role global" value={role} onChange={(v) => { setRole(v); setSaved(false) }} options={ROLE_OPTIONS}
            disabled={user.self} title={user.self ? 'Role akun sendiri tidak bisa diubah' : undefined} />
          {user.self && <span className="mt-1.5 block text-[12px] text-ink3">Role akun sendiri tidak bisa diubah.</span>}
        </div>
        <div className="flex items-center justify-end gap-3">
          {saved && !dirty && <span className="text-sm text-ok" aria-live="polite">Tersimpan</span>}
          <Button type="submit" variant="dark" disabled={!dirty || update.isPending}>
            {update.isPending ? 'Menyimpan…' : 'Simpan perubahan'}
          </Button>
        </div>
      </form>

      {!user.self && (
        <>
          <hr className="my-6 border-line" />
          <div className="mb-1.5 flex items-center gap-2 text-[13px] font-medium text-ink2"><IconShield size={15} />Keamanan akun</div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-medium">Reset password</div>
              <div className="text-[12.5px] text-ink2">Buat password sementara baru untuk user yang lupa password.</div>
            </div>
            <Button type="button" size="sm" onClick={resetPw} disabled={reset.isPending}>
              {reset.isPending ? 'Memproses…' : 'Reset password'}
            </Button>
          </div>
          {tempPw && <div className="mb-2"><TempPassword email={user.email} password={tempPw} /></div>}

          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-medium">{user.active ? 'Nonaktifkan akun' : 'Aktifkan akun'}</div>
              <div className="text-[12.5px] text-ink2">
                {user.active ? 'Untuk karyawan yang sudah tidak di kantor. Data lama tetap tersimpan.' : 'User bisa login lagi dengan password terakhirnya.'}
              </div>
            </div>
            <Button type="button" size="sm" onClick={toggleActive} disabled={update.isPending}
              className={user.active ? '!border-bad !text-bad hover:!bg-badbg' : ''}>
              {user.active ? 'Nonaktifkan' : 'Aktifkan'}
            </Button>
          </div>
        </>
      )}

      {error && <div className="mt-4"><ErrorBox message={error.message} /></div>}
    </div>
  )
}
