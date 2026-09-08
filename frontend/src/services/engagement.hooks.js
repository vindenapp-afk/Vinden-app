import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { mapFeedItemToCard } from './feed.js'
import { feedKeys } from './feed.hooks.js'
import {
  getPost,
  listComments,
  addComment as addCommentReq,
  likeComment,
  unlikeComment,
  deleteComment as deleteCommentReq,
  reportComment as reportCommentReq,
  react,
  unreact,
  toggleSave,
  toggleRepost,
  sharePost,
  reportPost as reportPostReq,
  muteAuthor,
  deletePost as deletePostReq,
  mapComment,
} from './engagement.js'

export const postKeys = {
  detail: (id) => ['post', id],
  comments: (id) => ['post', id, 'comments'],
}

/** Single post (suspense). Mapped to the same card shape as the feed. */
export function usePost(id) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: postKeys.detail(id),
    queryFn: () => getPost(client, id),
    select: (raw) => mapFeedItemToCard(raw),
  })
}

/** Threaded comments for a post (suspense, infinite). */
export function useComments(postId) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: postKeys.comments(postId),
    queryFn: ({ pageParam }) => listComments(client, postId, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      comments: data.pages.flatMap((p) => (p.comments ?? []).map(mapComment)),
    }),
  })
}

/**
 * Actions on one post + its comments. Every mutation invalidates the post
 * detail and the home feed so counts stay consistent across surfaces.
 */
export function usePostActions(postId) {
  const client = useApi()
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: postKeys.detail(postId) })
    qc.invalidateQueries({ queryKey: feedKeys.all })
  }
  const invalidateComments = () => {
    qc.invalidateQueries({ queryKey: postKeys.comments(postId) })
    invalidate()
  }

  const react_ = useMutation({
    mutationFn: (reactionType) =>
      reactionType ? react(client, postId, reactionType) : unreact(client, postId),
    onSettled: invalidate,
  })
  const toggleSave_ = useMutation({ mutationFn: () => toggleSave(client, postId), onSettled: invalidate })
  const toggleRepost_ = useMutation({ mutationFn: () => toggleRepost(client, postId), onSettled: invalidate })
  const share_ = useMutation({ mutationFn: () => sharePost(client, postId) })
  const report_ = useMutation({ mutationFn: (reason) => reportPostReq(client, postId, reason) })
  const mute_ = useMutation({ mutationFn: () => muteAuthor(client, postId), onSettled: () => qc.invalidateQueries({ queryKey: feedKeys.all }) })
  const delete_ = useMutation({ mutationFn: () => deletePostReq(client, postId), onSuccess: () => qc.invalidateQueries({ queryKey: feedKeys.all }) })

  const addComment_ = useMutation({
    mutationFn: ({ text, parentCommentId }) => addCommentReq(client, postId, text, parentCommentId),
    onSuccess: invalidateComments,
  })
  const commentLike_ = useMutation({
    mutationFn: ({ commentId, liked }) =>
      liked ? unlikeComment(client, commentId) : likeComment(client, commentId),
    onSettled: () => qc.invalidateQueries({ queryKey: postKeys.comments(postId) }),
  })
  const commentDelete_ = useMutation({
    mutationFn: (commentId) => deleteCommentReq(client, commentId),
    onSuccess: invalidateComments,
  })
  const commentReport_ = useMutation({
    mutationFn: ({ commentId, reason }) => reportCommentReq(client, commentId, reason),
  })

  return {
    react: react_,
    toggleSave: toggleSave_,
    toggleRepost: toggleRepost_,
    share: share_,
    report: report_,
    mute: mute_,
    remove: delete_,
    addComment: addComment_,
    commentLike: commentLike_,
    commentDelete: commentDelete_,
    commentReport: commentReport_,
  }
}
