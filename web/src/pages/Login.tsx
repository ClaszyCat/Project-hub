import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { User } from '../api/types'
import { Button, ErrorBox } from '../components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const qc = useQueryClient()

  const login = useMutation({
    mutationFn: () => api<User>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
    onSuccess: (user) => {
      qc.setQueryData(['me'], user)
      const from = (location.state as { from?: string } | null)?.from ?? '/proyek'
      navigate(from, { replace: true })
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate()
  }

  const input =
    'w-full rounded-xl border border-line bg-bg px-3.5 py-2.5 outline-none focus:border-ink2'

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-line bg-panel p-8">
        <div className="mb-6 flex items-center gap-2.5 text-lg font-semibold">
          <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-ink text-sm text-bg">P</span>
          Project Hub
        </div>
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">Masuk</h1>
        <p className="mb-6 text-sm text-ink2">Gunakan akun karyawan Dipa Inhouse.</p>

        {login.error && (
          <div className="mb-4">
            <ErrorBox message={login.error.message} />
          </div>
        )}

        <label className="mb-1.5 block text-[13px] font-medium">Email</label>
        <input className={`${input} mb-4`} type="email" autoComplete="email" value={email}
          onChange={(e) => setEmail(e.target.value)} required />

        <label className="mb-1.5 block text-[13px] font-medium">Password</label>
        <input className={`${input} mb-6`} type="password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} required />

        <Button variant="dark" type="submit" className="w-full justify-center" disabled={login.isPending}>
          {login.isPending ? 'Memproses…' : 'Masuk'}
        </Button>

        {import.meta.env.DEV && (
          <p className="mt-5 text-[12.5px] leading-relaxed text-ink3">
            Akun demo (setelah <code>make seed</code>): yovi@dipainhouse.com (PM), azka@dipainhouse.com (Staf),
            admin@dipainhouse.com (Admin). Password: password123
          </p>
        )}
      </form>
    </div>
  )
}
