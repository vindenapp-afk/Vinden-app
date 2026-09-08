import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { createPost, createBlog, createPortfolio } from './content.js'
import { feedKeys } from './feed.hooks.js'

/** Create a post, then refetch the home feed so it appears. */
export function useCreatePost() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createPost(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: feedKeys.all }),
  })
}

/** Publish a blog (`POST /blogs`). Returns the created blog. */
export function useCreateBlog() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createBlog(client, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.all })
      qc.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}

/** Publish a portfolio / work (`POST /portfolios`). Returns the created work. */
export function useCreatePortfolio() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createPortfolio(client, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.all })
      qc.invalidateQueries({ queryKey: ['works', 'feed'] })
      qc.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}
