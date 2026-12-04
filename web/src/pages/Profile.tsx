import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  useChangePassword, useDeleteAvatar, useProfile, useUpdateProfile, useUploadAvatar,
} from '../api/hooks'
import type { Profile, ProfileInput } from '../api/types'
import { fieldClass } from '../components/Modal'
import Dropdown from '../components/Dropdown'
import DatePicker from '../components/DatePicker'

const NONE = '__none'
import { Avatar, Button, Card, ErrorBox, Spinner } from '../components/ui'
import { IconCamera, IconLock, IconSave, IconShield, IconTrash, IconUser } from '../components/icons'

const MAX_AVATAR = 250 * 1024

/** /profil — Pengaturan Profil (tab Profil & Keamanan). */
export default function ProfilePage() {
  const [tab, setTab] = useState<'profil' | 'keamanan'>('profil')
  const { data, isLoading, error } = useProfile()

  return (
    <div className="max-w-[960px]">
      <div className="mb-6">
        <div className="eyebrow">Pengaturan</div>
        <h1 className="page-title">Pengaturan Profil</h1>
        <div className="text-ink2">Kelola informasi pribadimu.</div>
      </div>

      <div className="mb-6 inline-flex gap-0.5 rounded-full bg-soft p-[5px]" role="tablist">
        {([
          { id: 'profil', label: 'Profil', icon: <IconUser size={16} /> },
          { id: 'keamanan', label: 'Keamanan', icon: <IconShield size={16} /> },
        ] as const).map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 rounded-full px-5 py-2 text-[14.5px] ${
              tab === t.id ? 'bg-panel font-medium text-ink shadow-sm' : 'text-ink2'
            }`}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {isLoading && <div className="grid place-items-center py-16"><Spinner /></div>}
      {error && <ErrorBox message={error.message} />}
      {data && tab === 'profil' && <ProfileForm key={data.id} p={data} />}
      {data && tab === 'keamanan' && <SecurityForm />}
    </div>
  )
}

function Label({ children, locked }: { children: ReactNode; locked?: boolean }) {
  return (
    <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium">
      {children}
      {locked && <span className="text-ink3" title="Hanya dapat diubah oleh admin"><IconLock size={14} /></span>}
    </span>
  )
}

// Field yang tidak bisa diubah: latar soft, teks redup.
const readonlyClass = `${fieldClass} cursor-default bg-soft text-ink2 focus:border-line`

function ProfileForm({ p }: { p: Profile }) {
  const isAdmin = p.role === 'admin'
  const update = useUpdateProfile()
  const upload = useUploadAvatar()
  const remove = useDeleteAvatar()
  const [name, setName] = useState(p.name)
  const [birthDate, setBirthDate] = useState(p.birthDate ?? '')
  const [employeeId, setEmployeeId] = useState(p.employeeId ?? '')
  const [grade, setGrade] = useState(p.grade ?? '')
  const [division, setDivision] = useState(p.division ?? '')
  const [saved, setSaved] = useState(false)
  // Foto ikut tombol Simpan: dipilih/dihapus dulu (preview), baru dikirim saat Simpan.
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarRemoved, setAvatarRemoved] = useState(false)
  const [saving, setSaving] = useState(false)

  const changes: ProfileInput = {}
  if (name.trim() !== p.name) changes.name = name
  if (birthDate !== (p.birthDate ?? '')) changes.birthDate = birthDate
  if (isAdmin) {
    if (employeeId.trim() !== (p.employeeId ?? '')) changes.employeeId = employeeId
    if (grade.trim() !== (p.grade ?? '')) changes.grade = grade
    if (division !== (p.division ?? '')) changes.division = division
  }
  const fieldsDirty = Object.keys(changes).length > 0
  const dirty = fieldsDirty || !!avatarFile || avatarRemoved
  const error = upload.error ?? remove.error ?? update.error

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    setSaving(true)
    try {
      if (avatarFile) await upload.mutateAsync(avatarFile)
      else if (avatarRemoved) await remove.mutateAsync()
      setAvatarFile(null)
      setAvatarRemoved(false)
      if (fieldsDirty) await update.mutateAsync(changes)
      setSaved(true)
    } catch {
      // Pesan error ditampilkan dari state mutation di bawah form.
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="px-5 py-6 sm:px-10 sm:py-9">
      <form onSubmit={submit} onChange={() => setSaved(false)}>
        <AvatarSection
          p={p}
          file={avatarFile}
          removed={avatarRemoved}
          onPick={(f) => { setAvatarFile(f); setAvatarRemoved(false); setSaved(false) }}
          onRemove={() => { setAvatarFile(null); setAvatarRemoved(!!p.avatarUrl); setSaved(false) }}
          onUndo={() => { setAvatarFile(null); setAvatarRemoved(false) }}
        />
        <hr className="my-7 border-line" />

        <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
          <label className="block">
            <Label>Nama lengkap</Label>
            <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
          </label>
          <label className="block">
            <Label>Email</Label>
            <input className={readonlyClass} value={p.email} readOnly title="Email tidak dapat diubah" />
          </label>

          <div className="block">
            <Label>Tanggal lahir</Label>
            <DatePicker label="Tanggal lahir" value={birthDate} max={new Date().toISOString().slice(0, 10)}
              onChange={(v) => { setBirthDate(v ?? ''); setSaved(false) }} />
          </div>
          <label className="block">
            <Label locked={!isAdmin}>ID Pegawai</Label>
            <input className={isAdmin ? fieldClass : readonlyClass} value={isAdmin ? employeeId : p.employeeId ?? '—'}
              readOnly={!isAdmin} onChange={(e) => setEmployeeId(e.target.value)} placeholder="mis. DP2601064" />
          </label>

          <label className="block">
            <Label locked={!isAdmin}>Grade</Label>
            <input className={isAdmin ? fieldClass : readonlyClass} value={isAdmin ? grade : p.grade ?? '—'}
              readOnly={!isAdmin} onChange={(e) => setGrade(e.target.value)} placeholder="mis. Junior" />
          </label>
          <label className="block">
            <Label locked={!isAdmin}>Divisi</Label>
            {isAdmin ? (
              <Dropdown
                label="Divisi"
                value={division || NONE}
                onChange={(v) => setDivision(v === NONE ? '' : v)}
                options={[{ value: NONE, label: '—' }, ...p.divisions.map((d) => ({ value: d, label: d }))]}
              />
            ) : (
              <input className={readonlyClass} value={p.division ?? '—'} readOnly />
            )}
          </label>

          <label className="block">
            <Label>User ID</Label>
            <input className={`${readonlyClass} font-mono text-[13px]`} value={p.uid} readOnly
              onFocus={(e) => e.currentTarget.select()} />
          </label>
          <div>
            <Label>Role</Label>
            <div className={`${readonlyClass} flex items-center gap-2`}>
              <IconUser size={17} />{p.roleTitle}
            </div>
          </div>
        </div>

        <p className="mt-5 flex items-center gap-1.5 text-[13px] text-ink2">
          <IconLock size={14} />
          {isAdmin
            ? 'Sebagai admin, kamu bisa mengubah ID Pegawai, Grade, dan Divisi.'
            : 'ID Pegawai, Grade, dan Divisi hanya dapat diubah oleh admin.'}
        </p>

        {error && <div className="mt-4"><ErrorBox message={error.message} /></div>}

        <div className="mt-7 flex items-center justify-end gap-3">
          {saved && !dirty && <span className="text-sm text-ok" aria-live="polite">Tersimpan</span>}
          <Button type="submit" variant="dark" disabled={!dirty || saving}>
            <IconSave size={17} />{saving ? 'Menyimpan…' : 'Simpan perubahan'}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function AvatarSection({
  p, file, removed, onPick, onRemove, onUndo,
}: {
  p: Profile
  file: File | null
  removed: boolean
  onPick: (f: File) => void
  onRemove: () => void
  onUndo: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState('')
  const [preview, setPreview] = useState<string | null>(null)

  // Preview foto yang belum disimpan; URL objek dilepas saat diganti atau unmount.
  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pick = (f: File | undefined) => {
    setLocalError('')
    if (!f) return
    // Cek awal di browser; server tetap memeriksa ulang isi file saat disimpan.
    if (f.type !== 'image/png' && f.type !== 'image/jpeg') return setLocalError('Foto harus PNG atau JPG')
    if (f.size > MAX_AVATAR) return setLocalError(`Ukuran foto ${Math.round(f.size / 1024)}KB, maksimal 250KB`)
    onPick(f)
  }

  const shown = preview ?? (removed ? null : p.avatarUrl)
  const pending = !!file || removed

  return (
    <div className="flex flex-wrap items-center gap-6">
      {shown ? (
        <img src={shown} alt={`Foto ${p.name}`} className="h-[88px] w-[88px] rounded-full border border-line object-cover" />
      ) : (
        <Avatar text={p.initials} size={88} />
      )}

      <div className="flex flex-col gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg" hidden
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
        <Button size="sm" variant="dark" type="button" onClick={() => input.current?.click()}>
          <IconCamera size={16} />Ganti foto
        </Button>
        <Button size="sm" type="button" disabled={!shown} onClick={onRemove}>
          <IconTrash size={16} />Hapus
        </Button>
        <span className="text-[12px] text-ink3">PNG/JPG, maks 250KB</span>
      </div>

      <div className="min-w-0 basis-full sm:basis-auto sm:pl-2">
        <div className="truncate text-lg font-semibold">{p.name}</div>
        <div className="truncate text-ink2">{p.email}</div>
        {pending && (
          <div className="mt-1.5 text-[13px] text-warn" aria-live="polite">
            {file ? 'Foto baru dipilih' : 'Foto akan dihapus'}, klik Simpan perubahan untuk menyimpan.{' '}
            <button type="button" className="font-medium underline" onClick={onUndo}>Batalkan</button>
          </div>
        )}
        {localError && <div className="mt-1.5 text-[13px] text-bad">{localError}</div>}
      </div>
    </div>
  )
}

function SecurityForm() {
  const change = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState(false)
  const mismatch = confirm.length > 0 && next !== confirm

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setDone(false)
    change.mutate({ currentPassword: current, newPassword: next }, {
      onSuccess: () => { setDone(true); setCurrent(''); setNext(''); setConfirm('') },
    })
  }

  return (
    <Card className="px-5 py-6 sm:px-10 sm:py-9">
      <h2 className="mb-1 text-lg font-semibold">Ganti password</h2>
      <p className="mb-6 text-sm text-ink2">Minimal 8 karakter. Kamu tetap login setelah password diganti.</p>
      <form onSubmit={submit} className="max-w-[420px]">
        <label className="mb-5 block">
          <Label>Password saat ini</Label>
          <input type="password" className={fieldClass} value={current} autoComplete="current-password"
            onChange={(e) => setCurrent(e.target.value)} required />
        </label>
        <label className="mb-5 block">
          <Label>Password baru</Label>
          <input type="password" className={fieldClass} value={next} autoComplete="new-password" minLength={8} maxLength={72}
            onChange={(e) => setNext(e.target.value)} required />
        </label>
        <label className="mb-5 block">
          <Label>Ulangi password baru</Label>
          <input type="password" className={`${fieldClass} ${mismatch ? 'border-bad' : ''}`} value={confirm}
            autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} required />
          {mismatch && <span className="mt-1 block text-[12.5px] text-bad">Password tidak sama</span>}
        </label>
        {change.error && <div className="mb-4"><ErrorBox message={change.error.message} /></div>}
        <div className="flex items-center gap-3">
          <Button type="submit" variant="dark" disabled={change.isPending || mismatch || next.length < 8}>
            {change.isPending ? 'Menyimpan…' : 'Ganti password'}
          </Button>
          {done && <span className="text-sm text-ok">Password berhasil diganti</span>}
        </div>
      </form>
    </Card>
  )
}
