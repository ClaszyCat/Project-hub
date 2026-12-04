// Kontrak API — harus sama dengan struct JSON di api/internal/handler.
// Kalau mengubah field di Go, ubah juga di sini (dan sebaliknya).

/** Role global (lihat lib/roles.ts) */
export type Role = 'admin' | 'pm' | 'bod' | 'fed' | 'uiux' | 'gd' | 'mg' | '3d' | 'bd' | 'hr' | 'sosmed'
/** Peran di dalam satu proyek (bukan role global). 'staf' = anggota biasa. */
export type ProjectRole = 'pm' | 'staf'
export type ProjectStatus = 'aktif' | 'selesai' | 'ditunda'
export type Visibility = 'internal' | 'restricted' | 'client'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  initials: string
  avatarUrl?: string | null
  /** Password sementara dari Admin: wajib diganti sebelum memakai app */
  mustChangePassword?: boolean
}

export interface ProjectSummary {
  id: string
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
  id: string
  name: string
  initials: string
  /** Peran di proyek: pm = PM pengelola, staf = anggota */
  role: ProjectRole
  /** Role global/divisi (FED, UI/UX, ...) */
  globalRole: Role
}

export interface DocLink {
  id: string
  label: string
  url: string
  kind: 'figma' | 'notion' | 'drive' | 'fathom' | 'other'
}

export interface Decision {
  id: string
  title: string
  reason: string
  verifiedAt: string | null
  verifiedBy: string
  momId: string
  momTitle: string
}

export interface ProjectDetail {
  id: string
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
  userId: string
  role: ProjectRole
}

export type MomStatus = 'draft' | 'review' | 'published'

export interface MomSummary {
  id: string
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
  userId: string
  name: string
  initials: string
}

export interface SowRow {
  assigneeId: string | null
  /** PIC tanpa akun (dari transkrip); dipakai kalau assigneeId null */
  assigneeName: string
  task: string
  dueDate: string | null // YYYY-MM-DD
}

export interface MomVersionInfo {
  version: number
  createdAt: string
  createdBy: string
}

export interface MomDetail {
  id: string
  projectId: string
  title: string
  meetingDate: string
  status: MomStatus
  fathomUrl: string
  currentVersion: number
  version: number
  participants: Participant[]
  /** Peserta tanpa akun (nama dari transkrip) */
  guests: string[]
  scopeOfWork: SowRow[]
  /** Teks polos, diturunkan server dari noteDoc (dipakai search & AI) */
  note: string
  /** Dokumen kaya Tiptap/ProseMirror; struktur divalidasi server (richdoc.go) */
  noteDoc: RichDoc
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
  participants: string[]
  guests: string[]
  scopeOfWork: SowRow[]
  noteDoc: RichDoc
  transcript: string
  links: { label: string; url: string }[]
}

/** Dokumen Tiptap/ProseMirror JSON (lihat api/internal/handler/richdoc.go) */
export interface RichDoc {
  type: string
  attrs?: Record<string, unknown>
  content?: RichDoc[]
  text?: string
  marks?: { type: string; attrs?: Record<string, unknown> }[]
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
  id: string
  /** task = saran Scope of Work dari AI */
  /** task = saran Scope of Work dari AI, note = dibahas di transkrip tapi belum ada di MoM */
  type: 'decision' | 'reference' | 'task' | 'note'
  title: string
  reason: string
  url: string
  status: ItemStatus
  source: 'ai' | 'manual'
  supersedesId: string | null
  supersedes: string | null
  verifiedBy: string | null
  verifiedAt: string | null
  /** Kutipan transkrip yang jadi dasar saran AI ("" kalau tidak ada) */
  quote: string
  /** Hanya task: PIC (anggota proyek, atau nama tamu kalau assigneeId kosong) dan tenggat */
  assigneeId?: string | null
  assigneeName?: string
  dueDate?: string | null
  /** Saran yang perlu perhatian, mis. task dibahas di transkrip tapi belum ada di Scope of Work */
  attention?: WarningType | null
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
  id: string
  title: string
  momTitle: string
}

/** GET /moms/:id/analysis, POST /moms/:id/analyze, /items, /publish, PATCH /mom-items/:id */
export interface MomAnalysis {
  /** Saran judul dari analisis terakhir ("" kalau belum ada) */
  suggestedTitle: string
  extracted: ExtractedInfo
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
  supersedesId?: string
  clearSupersedes?: boolean
  /** Hanya task saran AI */
  assigneeId?: string | null
  assigneeName?: string
  /** "YYYY-MM-DD", "" = hapus tenggat */
  dueDate?: string
}

/** Body POST /moms/:id/items */
export interface NewItem {
  type: 'decision' | 'reference'
  title: string
  reason?: string
  url?: string
  supersedesId?: string | null
}

export interface HistoryDecision extends Decision {
  supersedesId: string | null
  supersedesTitle: string | null
  supersededById: string | null
  supersededByTitle: string | null
  supersededAt: string | null
}

export interface ActionItem {
  id: string
  title: string
  assigneeId: string | null
  assignee: string
  dueDate: string | null
  isDone: boolean
  doneBy: string | null
  doneAt: string | null
  momId: string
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
  id: string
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
  projects: { id: string; name: string; role: ProjectRole }[]
  createdAt: string
  active: boolean
  disabledAt: string | null
  /** Akun Admin yang sedang login */
  self: boolean
}

/** Body POST /admin/users dan PATCH /admin/users/:id (PATCH: semua opsional) */
export interface AdminUserInput {
  name?: string
  email?: string
  role?: Role
  active?: boolean
}

/** GET /admin/services */
export interface ServiceAdmin {
  id: string
  name: string
  sortOrder: number
  archivedAt: string | null
  projectCount: number
}

/** GET /search?q= — pencarian lintas proyek (palet Ctrl+K) */
export interface GlobalHit {
  kind: 'project' | 'mom' | 'decision' | 'action'
  id: string
  title: string
  subtitle: string
  projectId: string
  projectName: string
  momId: string | null
  date: string | null
  superseded: boolean
}

/** GET /admin/ai/runs */
export interface AIRunRow {
  createdAt: string
  model: string
  promptVersion: string
  latencyMs: number | null
  error: string | null
  decisions: number
  warnings: number
  momId: string
  momTitle: string
  momVersion: number
  projectId: string
  projectName: string
  by: string
}

export interface AIRunStats {
  runs7d: number
  failed7d: number
  avgLatencyMs: number | null
  maxLatencyMs: number | null
  lastRunAt: string | null
  lastOk: boolean | null
  lastError: string | null
  lastErrorAt: string | null
  timeoutMs: number
  totalRuns: number
}

/** GET /admin/services/:id/projects dan /admin/services/coverage */
export interface ServiceProject {
  id: string
  name: string
  client: string
  status: ProjectStatus
  visibility: Visibility
  pm: string | null
  updatedAt: string
}

/** GET/POST /moms/:id/attachments, DELETE /attachments/:id */
export interface Attachment {
  id: string
  /** /api/v1/attachments/:id (butuh login); tambahkan ?download=1 untuk unduh */
  url: string
  filename: string
  contentType: 'image/png' | 'image/jpeg' | 'application/pdf'
  sizeBytes: number
  width: number | null
  height: number | null
  caption: string
  uploadedBy: string
  createdAt: string
  canDelete: boolean
}

/** GET /projects/:id/search?q= — MoM satu proyek yang memuat kata kunci */
export interface MomHit {
  id: string
  title: string
  meetingDate: string
  status: MomStatus
  /** Potongan isi; kata cocok diapit \u0001 … \u0002 */
  snippet: string
}

/** Data yang dibaca langsung dari transkrip (tanpa AI), bagian dari MomAnalysis */
export interface ExtractedInfo {
  /** YYYY-MM-DD, kosong kalau tidak terbaca */
  meetingDate: string
  fathomUrl: string
  /** userId null = bukan anggota proyek (peserta tamu) */
  participants: { userId: string | null; name: string }[]
}
