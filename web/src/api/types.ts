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
  avatarUrl?: string | null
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

export type MomStatus = 'draft' | 'review' | 'published'

export interface MomSummary {
  id: number
  title: string
  meetingDate: string // YYYY-MM-DD
  status: MomStatus
  version: number
  participantCount: number
  hasFathom: boolean
  hasTranscript: boolean
  reviewCount: number
  updatedAt: string
}

export interface Participant {
  userId: number
  name: string
  initials: string
}

export interface SowRow {
  assigneeId: number | null
  task: string
  dueDate: string | null // YYYY-MM-DD
}

export interface MomVersionInfo {
  version: number
  createdAt: string
  createdBy: string
}

export interface MomDetail {
  id: number
  projectId: number
  title: string
  meetingDate: string
  status: MomStatus
  fathomUrl: string
  currentVersion: number
  version: number
  participants: Participant[]
  scopeOfWork: SowRow[]
  note: string
  transcript: string
  links: DocLink[]
  versions: MomVersionInfo[]
  createdBy: string
  publishedBy: string | null
  publishedAt: string | null
  updatedAt: string
  canManage: boolean
}

/** Body POST /projects/:id/moms dan PUT /moms/:id */
export interface MomInput {
  title: string
  meetingDate: string
  fathomUrl: string
  participants: number[]
  scopeOfWork: SowRow[]
  note: string
  transcript: string
  links: { label: string; url: string }[]
}

export type WarningType = 'conflict' | 'no_reason' | 'no_due_date' | 'missing_from_mom'

export interface AIWarning {
  type: WarningType
  message: string
  ref: string
}

/** suggested (AI) → approved (disetujui PM) → verified (setelah Terbitkan); atau rejected */
export type ItemStatus = 'suggested' | 'approved' | 'verified' | 'rejected'

export interface MomItem {
  id: number
  type: 'decision' | 'reference'
  title: string
  reason: string
  url: string
  status: ItemStatus
  source: 'ai' | 'manual'
  supersedesId: number | null
  supersedes: string | null
  verifiedBy: string | null
  verifiedAt: string | null
}

export interface AIRunInfo {
  model: string
  promptVersion: string
  error: string | null
  latencyMs: number
  createdAt: string
  version: number
}

export interface PastDecisionOption {
  id: number
  title: string
  momTitle: string
}

/** GET /moms/:id/analysis, POST /moms/:id/analyze, /items, /publish, PATCH /mom-items/:id */
export interface MomAnalysis {
  items: MomItem[]
  warnings: AIWarning[]
  lastRun: AIRunInfo | null
  pastDecisions: PastDecisionOption[]
}

/** Body PATCH /mom-items/:id (semua opsional) */
export interface ItemPatch {
  status?: 'suggested' | 'approved' | 'rejected'
  title?: string
  reason?: string
  url?: string
  supersedesId?: number
  clearSupersedes?: boolean
}

/** Body POST /moms/:id/items */
export interface NewItem {
  type: 'decision' | 'reference'
  title: string
  reason?: string
  url?: string
  supersedesId?: number | null
}

export interface HistoryDecision extends Decision {
  supersedesId: number | null
  supersedesTitle: string | null
  supersededById: number | null
  supersededByTitle: string | null
  supersededAt: string | null
}

export interface SearchHit {
  kind: 'decision' | 'action' | 'mom'
  id: number
  title: string
  /** Potongan teks; kata yang cocok diapit [[ ]] */
  snippet: string
  momId: number
  momTitle: string
  date: string | null
  superseded: boolean
}

export interface ActionItem {
  id: number
  title: string
  assigneeId: number | null
  assignee: string
  dueDate: string | null
  isDone: boolean
  doneBy: string | null
  doneAt: string | null
  momId: number
  momTitle: string
  canToggle: boolean
}

/** GET/PUT /admin/settings/llm */
export interface LLMSettings {
  baseUrl: string
  model: string // kosong = otomatis (model pertama dari /models)
  hasApiKey: boolean
  apiKeyHint: string
  source: 'database' | 'env' | ''
  updatedBy: string | null
  updatedAt: string | null
  note?: string
}

export interface LLMSettingsInput {
  baseUrl: string
  model: string
  /** undefined = tidak diubah, "" = hapus */
  apiKey?: string
}

/** GET/PATCH /me/profile */
export interface Profile {
  id: number
  uid: string
  name: string
  email: string
  role: Role
  roleTitle: string
  initials: string
  birthDate: string | null // YYYY-MM-DD
  employeeId: string | null
  grade: string | null
  division: string | null
  avatarUrl: string | null
  divisions: string[]
}

export interface ProfileInput {
  name?: string
  birthDate?: string // "" = hapus
  // Hanya Admin:
  employeeId?: string
  grade?: string
  division?: string
}

/** GET /admin/overview */
export interface AdminOverview {
  users: { total: number; admin: number; pm: number; staf: number }
  projects: { total: number; aktif: number; restricted: number }
  moms: { draft: number; review: number; published: number }
  pendingItems: number
  ai: { configured: boolean; runs7d: number; failed7d: number; lastRunAt: string | null }
  recent: AdminActivity[]
}

export interface AdminActivity {
  kind: 'mom_published' | 'ai_run' | 'ai_failed' | 'project_created'
  title: string
  project: string
  actor: string
  at: string
}

/** GET /admin/users */
export interface AdminUser extends User {
  projects: { id: number; name: string; role: ProjectRole }[]
  createdAt: string
}

/** GET /admin/services */
export interface ServiceAdmin {
  id: number
  name: string
  sortOrder: number
  archivedAt: string | null
  projectCount: number
}

/** GET /search?q= — pencarian lintas proyek (palet Ctrl+K) */
export interface GlobalHit {
  kind: 'project' | 'mom' | 'decision' | 'action'
  id: number
  title: string
  subtitle: string
  projectId: number
  projectName: string
  momId: number | null
  date: string | null
  superseded: boolean
}
