import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { createPost } from './content.js'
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
