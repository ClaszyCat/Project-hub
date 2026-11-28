import { IconDoc, IconPlus, IconShield, IconSpark, IconUsers } from '../components/icons'

/** Menu sidebar saat berada di /dashboard/admin/*. Judul & deskripsi halaman admin juga diambil dari sini. */
export const ADMIN_MENU = [
  { to: '/dashboard/admin', label: 'Ringkasan', desc: 'Kondisi Project Hub sekilas.', icon: <IconShield />, end: true },
  { to: '/dashboard/admin/user', label: 'User & Role', desc: 'Siapa saja yang punya akses dan perannya.', icon: <IconUsers /> },
  { to: '/dashboard/admin/layanan', label: 'Layanan', desc: 'Layanan kantor yang bisa dipilih di proyek.', icon: <IconDoc /> },
  { to: '/dashboard/admin/ai', label: 'Koneksi AI', desc: 'Server LLM untuk analisis MoM.', icon: <IconSpark /> },
  { to: '/dashboard/admin/undangan', label: 'Undangan', desc: 'Undang karyawan baru ke Project Hub.', icon: <IconPlus />, soon: true },
]
