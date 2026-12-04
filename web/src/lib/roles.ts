import type { Role } from '../api/types'

/**
 * Role global user. Admin & PM mengelola; sisanya role per divisi.
 * Akses proyek: Admin, PM, dan BOD melihat semua proyek; divisi lain hanya proyek tempat dia di-assign.
 * Sama dengan api/internal/handler/admin_users.go (validRoles) dan constraint users_role_check.
 */
export const ROLES: { value: Role; short: string; label: string; hint: string; tone: 'info' | 'ok' | 'warn' | 'soft' }[] = [
  { value: 'admin', short: 'Admin', label: 'Admin', hint: 'Semua proyek & halaman Admin', tone: 'info' },
  { value: 'pm', short: 'PM', label: 'Project Manager', hint: 'Semua proyek, bisa membuat proyek', tone: 'ok' },
  { value: 'bod', short: 'BOD', label: 'Board of Directors', hint: 'Bisa melihat semua proyek', tone: 'warn' },
  { value: 'fed', short: 'FED', label: 'Front End Developer', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: 'uiux', short: 'UI/UX', label: 'UI/UX Designer', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: 'gd', short: 'GD', label: 'Graphic Designer', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: 'mg', short: 'MG', label: 'Motion Graphic', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: '3d', short: '3D', label: '3D Artist', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: 'bd', short: 'BD', label: 'Business Development', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: 'hr', short: 'HR', label: 'Human Resources', hint: 'Proyek yang di-assign', tone: 'soft' },
  { value: 'sosmed', short: 'SOSMED', label: 'Social Media', hint: 'Proyek yang di-assign', tone: 'soft' },
]

export const roleMeta = Object.fromEntries(ROLES.map((r) => [r.value, r])) as Record<Role, (typeof ROLES)[number]>

/** Admin, PM, dan BOD melihat semua proyek tanpa di-assign. */
export const seesAllProjects = (r: Role | undefined) => r === 'admin' || r === 'pm' || r === 'bod'
