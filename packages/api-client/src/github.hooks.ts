import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { completeGithubConnect, disconnectGithub, getGithubStatus, listGithubRepos } from './github'

export const githubKeys = {
  status: ['github', 'status'],
  repos: ['github', 'repos'],
}

export function useGithubStatus() {
  const client = useApi()
  return useQuery({ queryKey: githubKeys.status, queryFn: () => getGithubStatus(client) })
}

/** Repositories granted to the app; only fetched while connected. */
export function useGithubRepos(enabled: boolean) {
  const client = useApi()
  return useQuery({ queryKey: githubKeys.repos, queryFn: () => listGithubRepos(client), enabled, retry: false })
}

export function useCompleteGithub() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ state, code }: { state: string; code: string }) => completeGithubConnect(client, state, code),
    onSuccess: (status) => {
      qc.setQueryData(githubKeys.status, status)
      qc.invalidateQueries({ queryKey: githubKeys.repos })
    },
  })
}

export function useDisconnectGithub() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => disconnectGithub(client),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: githubKeys.status })
      qc.removeQueries({ queryKey: githubKeys.repos })
    },
  })
}
