import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useChangePassword } from '../api/hooks'
import type { User } from '../api/types'
import { Button, ErrorBox } from '../components/ui'
import { IconLock } from '../components/icons'

const input =
  'w-full rounded-2xl border border-line bg-panel px-4 py-3 text-[15px] text-ink outline-none placeholder:text-ink3 focus:border-ink2'

/**
 * Login pertama dengan password sementara dari Admin (atau setelah reset):
 * user wajib membuat password baru sebelum bisa memakai app.
 */
export default function ForceChangePassword({ me }: { me: User }) {
  const change = useChangePassword()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const mismatch = confirm.length > 0 && next !== confirm

  const submit = (e: FormEvent) => {
    e.preventDefault()
    change.mutate({ currentPassword: current, newPassword: next })
  }

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined)
    qc.clear()
    navigate('/login', { replace: true })
  }

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-[420px] rounded-3xl border border-line bg-panel px-6 py-8 sm:px-9">
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-warnbg text-warn"><IconLock size={22} /></div>
        <h1 className="text-[22px] font-semibold tracking-tight">Buat password baru</h1>
        <p className="mb-6 mt-1 text-sm text-ink2">
          Halo {me.name}, kamu masuk dengan password sementara dari Admin. Buat password sendiri untuk melanjutkan.
        </p>

        <label className="mb-4 block">
          <span className="mb-1.5 block text-[13px] font-medium">Password sementara</span>
          <input className={input} type="password" autoComplete="current-password" value={current}
            onChange={(e) => setCurrent(e.target.value)} required autoFocus />
        </label>
        <label className="mb-4 block">
          <span className="mb-1.5 block text-[13px] font-medium">Password baru</span>
          <input className={input} type="password" autoComplete="new-password" minLength={8} maxLength={72} value={next}
            onChange={(e) => setNext(e.target.value)} required />
          <span className="mt-1 block text-[12px] text-ink3">Minimal 8 karakter.</span>
        </label>
        <label className="mb-6 block">
          <span className="mb-1.5 block text-[13px] font-medium">Ulangi password baru</span>
          <input className={`${input} ${mismatch ? 'border-bad' : ''}`} type="password" autoComplete="new-password" value={confirm}
            onChange={(e) => setConfirm(e.target.value)} required aria-invalid={mismatch} />
          {mismatch && <span className="mt-1 block text-[12.5px] text-bad" role="alert">Password tidak sama</span>}
        </label>

        {change.error && <div className="mb-4"><ErrorBox message={change.error.message} /></div>}

        <Button variant="dark" type="submit" className="w-full justify-center"
          disabled={change.isPending || mismatch || next.length < 8 || !current}>
          {change.isPending ? 'Menyimpan…' : 'Simpan & lanjutkan'}
        </Button>
        <button type="button" onClick={logout} className="mt-4 w-full text-center text-[13px] text-ink2 underline">
          Keluar
        </button>
      </form>
    </div>
  )
}
