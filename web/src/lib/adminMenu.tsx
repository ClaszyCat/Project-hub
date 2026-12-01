import type { ReactNode } from 'react'
import { IconDoc, IconShield, IconSpark, IconUsers } from '../components/icons'

/** Menu sidebar saat berada di /dashboard/admin/*. Judul & deskripsi halaman admin juga diambil dari sini. */
export interface AdminMenuItem {
  to: string
  label: string
  desc: string
  icon: ReactNode
  end?: boolean
  /** tampilkan label "Segera" (fitur belum aktif) */
  soon?: boolean
}

export const ADMIN_MENU: AdminMenuItem[] = [
  { to: '/dashboard/admin', label: 'Ringkasan', desc: 'Kondisi Project Hub sekilas.', icon: <IconShield />, end: true },
  { to: '/dashboard/admin/user', label: 'User & Role', desc: 'Tambah user, atur role, reset password, dan nonaktifkan akun.', icon: <IconUsers /> },
  { to: '/dashboard/admin/layanan', label: 'Layanan', desc: 'Layanan kantor yang bisa dipilih di proyek.', icon: <IconDoc /> },
  { to: '/dashboard/admin/ai', label: 'Koneksi AI', desc: 'Server LLM untuk analisis MoM.', icon: <IconSpark /> },
]
