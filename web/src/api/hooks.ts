import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from './client'
import type { ProjectDetail, ProjectListResponse, User } from './types'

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
