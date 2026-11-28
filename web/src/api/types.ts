// Kontrak API — harus sama dengan struct JSON di api/internal/handler.
// Kalau mengubah field di Go, ubah juga di sini (dan sebaliknya).

export type Role = 'admin' | 'pm' | 'staf'
export type ProjectRole = 'pm' | 'staf'
export type ProjectStatus = 'aktif' | 'selesai' | 'ditunda'
export type Visibility = 'internal' | 'restricted'

export interface User {
  id: number
  name: string
  email: string
  role: Role
  initials: string
}

export interface ProjectSummary {
  id: number
  name: string
  client: string
  status: ProjectStatus
  visibility: Visibility
  services: string[]
  pic: string | null
  picCount: number
  reviewCount: number
  lastMomTitle: string | null
  lastActivityAt: string
  myRole: ProjectRole | null
}

export interface ProjectListResponse {
  projects: ProjectSummary[]
  total: number
}

export interface Member {
  id: number
  name: string
  initials: string
  role: ProjectRole
}

export interface DocLink {
  id: number
  label: string
  url: string
  kind: 'figma' | 'notion' | 'drive' | 'fathom' | 'other'
}

export interface Decision {
  id: number
  title: string
  reason: string
  verifiedAt: string | null
  verifiedBy: string
  momId: number
  momTitle: string
}

export interface ProjectDetail {
  id: number
  name: string
  client: string
  description: string
  status: ProjectStatus
  visibility: Visibility
  services: string[]
  members: Member[]
  links: DocLink[]
  recentDecisions: Decision[]
  reviewCount: number
  myRole: ProjectRole | null
  canManage: boolean
  canContribute: boolean
}

export interface Lookups {
  clients: string[]
  services: string[]
}

/** Body POST /projects (name & client wajib) dan PATCH /projects/:id (semua opsional). */
export interface ProjectInput {
  name?: string
  client?: string
  description?: string
  status?: ProjectStatus
  visibility?: Visibility
  services?: string[]
}

export interface MemberInput {
  userId: number
  role: ProjectRole
}
