import type { MomStatus, ProjectStatus } from '../api/types'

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

export const momStatusLabel: Record<MomStatus, string> = {
  draft: 'Draf',
  review: 'Perlu review',
  published: 'Terbit',
}

export const momStatusTone: Record<MomStatus, 'soft' | 'warn' | 'ok'> = {
  draft: 'soft',
  review: 'warn',
  published: 'ok',
}

/** "2026-11-28" -> "28 Nov 2026" (tanpa geser zona waktu) */
export function longDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Tanggal hari ini di zona lokal, format YYYY-MM-DD */
export function todayYMD(): string {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}
