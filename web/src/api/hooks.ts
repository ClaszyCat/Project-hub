import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from './client'
import type {
  Attachment,
  AIRunRow, AIRunStats, ServiceProject,
  GlobalHit, MomHit, ServiceAdmin, Profile, ProfileInput, ActionItem, DocLink, HistoryDecision, ItemPatch, LLMSettings, LLMSettingsInput, Lookups, Member, MemberInput, MomAnalysis, NewItem, MomDetail, MomInput, MomSummary, ProjectDetail, ProjectInput, AdminOverview, AdminUser,
  ProjectListResponse, User, AdminUserInput,
} from './types'

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<User>('/auth/me'),
    retry: false,
    staleTime: 5 * 60_000,
  })
}

export interface ProjectFilters {
  status: string
  visibility: string
  q: string
}

export function useProjects(f: ProjectFilters) {
  const params = new URLSearchParams()
  if (f.status) params.set('status', f.status)
  if (f.visibility) params.set('visibility', f.visibility)
  if (f.q.trim()) params.set('q', f.q.trim())
  return useQuery({
    queryKey: ['projects', f],
    queryFn: () => api<ProjectListResponse>(`/projects?${params.toString()}`),
    placeholderData: keepPreviousData,
  })
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ['project', id],
    queryFn: () => api<ProjectDetail>(`/projects/${id}`),
    enabled: !!id,
  })
}

export function useLookups() {
  return useQuery({ queryKey: ['lookups'], queryFn: () => api<Lookups>('/lookups'), staleTime: 60_000 })
}

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ users: User[] }>('/users'),
    select: (d) => d.users,
    enabled,
    staleTime: 60_000,
  })
}

/** Setelah proyek/anggota berubah: daftar, detail, dan pilihan klien ikut di-refresh. */
function useInvalidateProjects() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['projects'] })
    qc.invalidateQueries({ queryKey: ['project'] })
    qc.invalidateQueries({ queryKey: ['lookups'] })
  }
}

export function useCreateProject() {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (body: ProjectInput) =>
      api<{ id: string }>('/projects', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useUpdateProject(id: string) {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (body: ProjectInput) =>
      api<{ id: string }>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useUpsertMember(projectId: string) {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (body: MemberInput) =>
      api<{ members: Member[] }>(`/projects/${projectId}/members`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useRemoveMember(projectId: string) {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (userId: string) =>
      api<{ members: Member[] }>(`/projects/${projectId}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  })
}

export function useMoms(projectId: string | undefined) {
  return useQuery({
    queryKey: ['moms', projectId],
    queryFn: () => api<{ moms: MomSummary[] }>(`/projects/${projectId}/moms`),
    select: (d) => d.moms,
    enabled: !!projectId,
  })
}

export function useMom(momId: string | undefined) {
  return useQuery({
    queryKey: ['mom', momId],
    queryFn: () => api<MomDetail>(`/moms/${momId}`),
    enabled: !!momId,
  })
}

/** Buat MoM kalau momId kosong, selain itu simpan (versi baru kalau sudah terbit). */
export function useSaveMom(projectId: string, momId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: MomInput) =>
      momId
        ? api<{ id: string; version: number }>(`/moms/${momId}`, { method: 'PUT', body: JSON.stringify(body) })
        : api<{ id: string; version: number }>(`/projects/${projectId}/moms`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['moms', projectId] })
      qc.invalidateQueries({ queryKey: ['mom'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['actions', projectId] })
    },
  })
}

export function useMomAnalysis(momId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['analysis', momId],
    queryFn: () => api<MomAnalysis>(`/moms/${momId}/analysis`),
    enabled: !!momId && enabled,
  })
}

/** Semua aksi di panel AI mengembalikan MomAnalysis terbaru; status MoM & angka review ikut di-refresh. */
function useAnalysisMutation<V>(momId: string, projectId: string, fn: (v: V) => Promise<MomAnalysis>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => qc.setQueryData(['analysis', momId], data),
    // Analisis yang gagal pun tercatat di ai_runs, jadi tetap refresh.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['analysis', momId] })
      qc.invalidateQueries({ queryKey: ['mom', momId] })
      qc.invalidateQueries({ queryKey: ['moms', projectId] })
      qc.invalidateQueries({ queryKey: ['project'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['decisions', projectId] })
      qc.invalidateQueries({ queryKey: ['actions', projectId] })
    },
  })
}

export function useAnalyzeMom(momId: string, projectId: string) {
  return useAnalysisMutation<void>(momId, projectId, () =>
    api<MomAnalysis>(`/moms/${momId}/analyze`, { method: 'POST' }))
}

export function usePatchItem(momId: string, projectId: string) {
  return useAnalysisMutation<{ id: string; patch: ItemPatch }>(momId, projectId, ({ id, patch }) =>
    api<MomAnalysis>(`/mom-items/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }))
}

export function useAddItem(momId: string, projectId: string) {
  return useAnalysisMutation<NewItem>(momId, projectId, (body) =>
    api<MomAnalysis>(`/moms/${momId}/items`, { method: 'POST', body: JSON.stringify(body) }))
}

/** Hapus MoM (PM proyek/Admin). Daftar MoM, keputusan, action item, dan ringkasan proyek ikut di-refresh. */
export function useDeleteMom(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (momId: string) => api<void>(`/moms/${momId}`, { method: 'DELETE' }),
    onSuccess: (_d, momId) => {
      qc.removeQueries({ queryKey: ['mom', momId] })
      qc.removeQueries({ queryKey: ['analysis', momId] })
      for (const k of ['moms', 'decisions', 'actions', 'project'] as const) qc.invalidateQueries({ queryKey: [k, projectId] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['project-search', projectId] })
    },
  })
}

export function usePublishMom(momId: string, projectId: string) {
  return useAnalysisMutation<void>(momId, projectId, () =>
    api<MomAnalysis>(`/moms/${momId}/publish`, { method: 'POST' }))
}

export function useDecisions(projectId: string | undefined) {
  return useQuery({
    queryKey: ['decisions', projectId],
    queryFn: () => api<{ decisions: HistoryDecision[] }>(`/projects/${projectId}/decisions`),
    select: (d) => d.decisions,
    enabled: !!projectId,
  })
}

export function useActions(projectId: string | undefined) {
  return useQuery({
    queryKey: ['actions', projectId],
    queryFn: () => api<{ actions: ActionItem[] }>(`/projects/${projectId}/actions`),
    select: (d) => d.actions,
    enabled: !!projectId,
  })
}

export function useToggleAction(projectId: string) {
  const qc = useQueryClient()
  const key = ['actions', projectId]
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      api<{ id: string; isDone: boolean }>(`/mom-items/${id}/done`, { method: 'PATCH', body: JSON.stringify({ done }) }),
    // Optimistic: centang langsung berubah, dikembalikan kalau gagal.
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<{ actions: ActionItem[] }>(key)
      qc.setQueryData<{ actions: ActionItem[] }>(key, (d) =>
        d && { actions: d.actions.map((a) => (a.id === id ? { ...a, isDone: done } : a)) })
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useAddLink(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { label: string; url: string }) =>
      api<DocLink>(`/projects/${projectId}/links`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['project', projectId] }),
  })
}

export function useDeleteLink(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/links/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['project', projectId] }),
  })
}

export function useLLMSettings(enabled: boolean) {
  return useQuery({
    queryKey: ['settings', 'llm'],
    queryFn: () => api<LLMSettings>('/admin/settings/llm'),
    enabled,
  })
}

export function useSaveLLMSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: LLMSettingsInput) =>
      api<LLMSettings>('/admin/settings/llm', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: (d) => qc.setQueryData(['settings', 'llm'], d),
  })
}

/** Tes koneksi + ambil daftar model tanpa menyimpan. */
export function useTestLLM() {
  return useMutation({
    mutationFn: (body: { baseUrl: string; apiKey?: string }) =>
      api<{ baseUrl: string; models: string[]; note: string }>('/admin/settings/llm/models', {
        method: 'POST', body: JSON.stringify(body),
      }),
  })
}

export function useProfile() {
  return useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/me/profile') })
}

/** Simpan profil / ganti foto: cache profil & "me" (nama & avatar di topbar) ikut diperbarui. */
function useProfileMutation<V>(fn: (v: V) => Promise<Profile>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (p) => {
      qc.setQueryData(['profile'], p)
      qc.invalidateQueries({ queryKey: ['me'] })
    },
  })
}

export function useUpdateProfile() {
  return useProfileMutation((body: ProfileInput) =>
    api<Profile>('/me/profile', { method: 'PATCH', body: JSON.stringify(body) }))
}

export function useUploadAvatar() {
  return useProfileMutation((file: File) =>
    api<Profile>('/me/avatar', { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }))
}

export function useDeleteAvatar() {
  return useProfileMutation(() => api<Profile>('/me/avatar', { method: 'DELETE' }))
}

export function useChangePassword() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api<void>('/me/password', { method: 'PUT', body: JSON.stringify(body) }),
    // mustChangePassword hilang setelah ganti password
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
  })
}

export function useAdminOverview() {
  return useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api<AdminOverview>('/admin/overview') })
}

export function useAdminUsers() {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => api<{ users: AdminUser[] }>('/admin/users'),
    select: (d) => d.users,
  })
}

/** Tambah/ubah/reset user: daftar user & ringkasan admin ikut di-refresh. */
function useAdminUserMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin'] })
      qc.invalidateQueries({ queryKey: ['users'] })
    },
  })
}

export function useCreateUser() {
  return useAdminUserMutation((body: Required<Pick<AdminUserInput, 'name' | 'email' | 'role'>>) =>
    api<{ user: AdminUser; tempPassword: string }>('/admin/users', { method: 'POST', body: JSON.stringify(body) }))
}

export function useUpdateUser() {
  return useAdminUserMutation(({ id, ...body }: AdminUserInput & { id: string }) =>
    api<{ user: AdminUser }>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }))
}

export function useResetPassword() {
  return useAdminUserMutation((id: string) =>
    api<{ tempPassword: string }>(`/admin/users/${id}/reset-password`, { method: 'POST' }))
}

export function useAdminServices() {
  return useQuery({
    queryKey: ['admin', 'services'],
    queryFn: () => api<{ services: ServiceAdmin[] }>('/admin/services'),
    select: (d) => d.services,
  })
}

/** Semua aksi layanan mengembalikan daftar terbaru; pilihan di form proyek ikut di-refresh. */
function useServiceMutation<V>(fn: (v: V) => Promise<{ services: ServiceAdmin[] }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (d) => {
      qc.setQueryData(['admin', 'services'], d)
      qc.invalidateQueries({ queryKey: ['admin', 'service-projects'] })
      qc.invalidateQueries({ queryKey: ['admin', 'service-coverage'] })
      qc.invalidateQueries({ queryKey: ['lookups'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['project'] })
    },
  })
}

export function useCreateService() {
  return useServiceMutation((name: string) =>
    api<{ services: ServiceAdmin[] }>('/admin/services', { method: 'POST', body: JSON.stringify({ name }) }))
}

export function useUpdateService() {
  return useServiceMutation(({ id, ...body }: { id: string; name?: string; archived?: boolean }) =>
    api<{ services: ServiceAdmin[] }>(`/admin/services/${id}`, { method: 'PATCH', body: JSON.stringify(body) }))
}

export function useReorderServices() {
  return useServiceMutation((ids: string[]) =>
    api<{ services: ServiceAdmin[] }>('/admin/services/order', { method: 'PUT', body: JSON.stringify({ ids }) }))
}

export function useDeleteService() {
  return useServiceMutation((id: string) =>
    api<{ services: ServiceAdmin[] }>(`/admin/services/${id}`, { method: 'DELETE' }))
}

export function useGlobalSearch(q: string) {
  const term = q.trim()
  return useQuery({
    queryKey: ['global-search', term],
    queryFn: () => api<{ hits: GlobalHit[] }>(`/search?q=${encodeURIComponent(term)}`),
    select: (d) => d.hits,
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function useAdminAIRuns(onlyFailed: boolean) {
  return useQuery({
    queryKey: ['admin', 'ai-runs', onlyFailed],
    queryFn: () => api<{ stats: AIRunStats; runs: AIRunRow[] }>(`/admin/ai/runs${onlyFailed ? '?failed=1' : ''}`),
    placeholderData: keepPreviousData,
  })
}

export function useServiceProjects(serviceId: string | null) {
  return useQuery({
    queryKey: ['admin', 'service-projects', serviceId],
    queryFn: () => api<{ projects: ServiceProject[] }>(`/admin/services/${serviceId}/projects`),
    select: (d) => d.projects,
    enabled: !!serviceId,
  })
}

export function useServiceCoverage() {
  return useQuery({
    queryKey: ['admin', 'service-coverage'],
    queryFn: () => api<{ totalProjects: number; withoutService: ServiceProject[] }>('/admin/services/coverage'),
  })
}

export function useAttachments(momId: string | undefined) {
  return useQuery({
    queryKey: ['attachments', momId],
    queryFn: () => api<{ attachments: Attachment[] }>(`/moms/${momId}/attachments`),
    select: (d) => d.attachments,
    enabled: !!momId,
  })
}

/** Upload multipart: fetch langsung karena api() selalu mengirim JSON. */
export function useUploadAttachment(momId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, caption }: { file: Blob & { name?: string }; caption?: string }) => {
      const fd = new FormData()
      fd.append('file', file, file.name ?? 'foto.jpg')
      if (caption) fd.append('caption', caption)
      const res = await fetch(`/api/v1/moms/${momId}/attachments`, { method: 'POST', body: fd, credentials: 'include' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new ApiError(res.status, body?.error ?? 'Gagal mengunggah file')
      return body as { attachments: Attachment[] }
    },
    onSuccess: (d) => qc.setQueryData(['attachments', momId], d),
  })
}

export function useDeleteAttachment(momId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<{ attachments: Attachment[] }>(`/attachments/${id}`, { method: 'DELETE' }),
    onSuccess: (d) => qc.setQueryData(['attachments', momId], d),
  })
}

export function useProjectMomSearch(projectId: string | undefined, q: string) {
  const term = q.trim()
  return useQuery({
    queryKey: ['project-search', projectId, term],
    queryFn: () => api<{ hits: MomHit[] }>(`/projects/${projectId}/search?q=${encodeURIComponent(term)}`),
    select: (d) => d.hits,
    enabled: !!projectId && term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}
