import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { createPost, createBlog, createPortfolio } from './content'
import { feedKeys } from './feed.hooks'

/** Publish a post (`POST /posts`). */
export function useCreatePost() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createPost(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: feedKeys.all }),
  })
}

/** Publish a blog (`POST /blogs`). Returns the created blog. */
export function useCreateBlog() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createBlog(client, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.all })
      qc.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}

/** Publish a work/portfolio (`POST /portfolios`). */
export function useCreatePortfolio() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createPortfolio(client, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.all })
      qc.invalidateQueries({ queryKey: ['works', 'feed'] })
      qc.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}
