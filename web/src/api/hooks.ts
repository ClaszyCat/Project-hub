import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type {
  Lookups, Member, MemberInput, ProjectDetail, ProjectInput, ProjectListResponse, User,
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
      api<{ id: number }>('/projects', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useUpdateProject(id: number) {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (body: ProjectInput) =>
      api<{ id: number }>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useUpsertMember(projectId: number) {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (body: MemberInput) =>
      api<{ members: Member[] }>(`/projects/${projectId}/members`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useRemoveMember(projectId: number) {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: (userId: number) =>
      api<{ members: Member[] }>(`/projects/${projectId}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  })
}
