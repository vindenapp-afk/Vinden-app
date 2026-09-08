import { useSuspenseInfiniteQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { fetchHomeFeed, mapFeedItemToCard } from './feed.js'
import {
  react,
  unreact,
  toggleSave,
  toggleRepost,
  deletePost,
  sharePost,
  reportPost,
  muteAuthor,
} from './engagement.js'

// The backend home feed (GET /feed/home) is cursor-only — it is NOT filterable
// by post type server-side. The FeedFilterBar therefore filters the loaded
// cards client-side (see HomeFeedScreen), and the query key stays constant.
export const feedKeys = {
  all: ['feed'],
  home: () => ['feed', 'home'],
}

/**
 * Infinite home feed; cards are pre-mapped to the PostCard prop shape.
 * Suspends — render inside a <QueryBoundary>.
 */
export function useHomeFeed() {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: feedKeys.home(),
    queryFn: ({ pageParam }) => fetchHomeFeed(client, { cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage?.nextCursor ?? undefined,
    select: (data) => ({
      cards: data.pages.flatMap((p) => (p.items ?? []).map(mapFeedItemToCard)),
      isEmpty: data.pages[0]?.isEmpty ?? data.pages.every((p) => (p.items ?? []).length === 0),
    }),
  })
}

/**
 * Shared optimistic-mutation helper for the feed cards. `run(client, vars)`
 * performs the request; `patch(card, vars)` returns the optimistic next card.
 */
function useCardMutation(run, patch) {
  const client = useApi()
  const qc = useQueryClient()
  const key = feedKeys.home()
  return useMutation({
    mutationFn: (vars) => run(client, vars),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old) => patchCard(old, vars.postId, (c) => patch(c, vars)))
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/** Optimistically set/clear the viewer's reaction. `vars: { postId, reactionType|null }` */
export function useReactMutation() {
  return useCardMutation(
    (client, { postId, reactionType }) =>
      reactionType ? react(client, postId, reactionType) : unreact(client, postId),
    (c, { reactionType }) => {
      const had = !!c.reaction
      const has = !!reactionType
      const delta = has && !had ? 1 : !has && had ? -1 : 0
      return { ...c, reaction: reactionType ?? null, likes: Math.max(0, c.likes + delta) }
    },
  )
}

/** `vars: { postId }` */
export function useToggleSaveMutation() {
  return useCardMutation(
    (client, { postId }) => toggleSave(client, postId),
    (c) => ({ ...c, isSaved: !c.isSaved }),
  )
}

/** `vars: { postId }` */
export function useToggleRepostMutation() {
  return useCardMutation(
    (client, { postId }) => toggleRepost(client, postId),
    (c) => ({
      ...c,
      isReposted: !c.isReposted,
      reposts: Math.max(0, c.reposts + (c.isReposted ? -1 : 1)),
    }),
  )
}

/** Delete a post and drop it from the feed cache. `vars: { postId }` */
export function useDeletePostMutation() {
  const client = useApi()
  const qc = useQueryClient()
  const key = feedKeys.home()
  return useMutation({
    mutationFn: ({ postId }) => deletePost(client, postId),
    onMutate: async ({ postId }) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old) =>
        old?.pages
          ? {
              ...old,
              pages: old.pages.map((p) => ({
                ...p,
                items: (p.items ?? []).filter((i) => i.id !== postId),
              })),
            }
          : old,
      )
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/** Record a share (fire-and-forget). `vars: { postId }` */
export function useSharePostMutation() {
  const client = useApi()
  return useMutation({ mutationFn: ({ postId }) => sharePost(client, postId) })
}

/** Report a post. `vars: { postId, reason }` */
export function useReportPostMutation() {
  const client = useApi()
  return useMutation({ mutationFn: ({ postId, reason }) => reportPost(client, postId, reason) })
}

/** Mute a post's author and drop their posts from the feed. `vars: { postId }` */
export function useMuteAuthorMutation() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ postId }) => muteAuthor(client, postId),
    onSuccess: () => qc.invalidateQueries({ queryKey: feedKeys.all }),
  })
}

/**
 * Walk the raw useInfiniteQuery cache ({ pages: [{ items: FeedItem[] }] }) and
 * map one item by id. Operates on RAW items (pre-`select`); `fn` receives a
 * small card-shaped view and returns the updated view, which is folded back
 * into the fields mapFeedItemToCard reads.
 */
function patchCard(old, postId, fn) {
  if (!old?.pages) return old
  return {
    ...old,
    pages: old.pages.map((page) => ({
      ...page,
      items: (page.items ?? []).map((item) => {
        if (item.id !== postId) return item
        const view = {
          reaction: item.myReaction ?? null,
          likes: item.counts?.like ?? 0,
          reposts: item.counts?.repost ?? 0,
          isSaved: item.isSaved ?? false,
          isReposted: item.isReposted ?? false,
        }
        const next = fn(view)
        return {
          ...item,
          myReaction: next.reaction,
          isSaved: next.isSaved,
          isReposted: next.isReposted,
          counts: { ...item.counts, like: next.likes, repost: next.reposts },
        }
      }),
    })),
  }
}
