import type { ProjectStatus } from '../api/types'

export const statusLabel: Record<ProjectStatus, string> = {
  aktif: 'Aktif',
  selesai: 'Selesai',
  ditunda: 'Ditunda',
}

export const statusTone: Record<ProjectStatus, 'ok' | 'info' | 'warn'> = {
  aktif: 'ok',
  selesai: 'info',
  ditunda: 'warn',
}

/** "2 jam lalu", "Kemarin", "3 minggu lalu" */
export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  const min = diff / 60
  const hour = min / 60
  const day = hour / 24
  if (min < 1) return 'Baru saja'
  if (hour < 1) return `${Math.floor(min)} menit lalu`
  if (day < 1) return `${Math.floor(hour)} jam lalu`
  if (day < 2) return 'Kemarin'
  if (day < 7) return `${Math.floor(day)} hari lalu`
  if (day < 30) return `${Math.floor(day / 7)} minggu lalu`
  return `${Math.floor(day / 30)} bulan lalu`
}

export function shortDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')
}
