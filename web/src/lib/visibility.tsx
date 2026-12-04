import type { Visibility } from '../api/types'
import { IconBriefcase, IconGlobe, IconLock } from '../components/icons'
import { Pill } from '../components/ui'

/** Label, ikon, dan penjelasan akses untuk tiap visibilitas proyek. */
export const visibilityMeta: Record<Visibility, { label: string; hint: string; tone: 'soft' | 'warn' | 'info' }> = {
  internal: { label: 'Internal', hint: 'Semua karyawan bisa membaca', tone: 'soft' },
  restricted: { label: 'Restricted', hint: 'Hanya anggota proyek yang bisa melihat', tone: 'warn' },
  client: { label: 'Client', hint: 'Proyek client; hanya anggota proyek yang bisa melihat', tone: 'info' },
}

export const VISIBILITIES: Visibility[] = ['internal', 'restricted', 'client']

export function VisibilityIcon({ v, size = 14 }: { v: Visibility; size?: number }) {
  if (v === 'internal') return <IconGlobe size={size} />
  if (v === 'client') return <IconBriefcase size={size} />
  return <IconLock size={size} />
}

export function VisibilityPill({ v, size = 14 }: { v: Visibility; size?: number }) {
  const m = visibilityMeta[v]
  return <Pill tone={m.tone}><VisibilityIcon v={v} size={size} />{m.label}</Pill>
}
