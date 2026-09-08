/**
 * Post & comment engagement — ported from the Expo app's `lib/engagement.ts`.
 * See backend `src/modules/content/engagement.controller.ts`.
 *
 * All functions take the `client` from `useApi()` as the first argument.
 */

export const REACTION_KEYS = ['like', 'celebrate', 'support', 'love', 'insightful', 'funny']

/** Report reasons offered in the UI — free text server-side (<=200 chars). */
export const REPORT_REASONS = [
  'Spam or misleading',
  'Harassment or hate',
  'Nudity or sexual content',
  'Violence or dangerous acts',
  'Misinformation',
  'Intellectual property',
  'Something else',
]

function commentAuthorName(a) {
  const full = [a?.firstName, a?.lastName].filter(Boolean).join(' ').trim()
  return full || a?.username || 'Someone'
}

/** ApiComment DTO → the shape the web comment UI uses. */
export function mapComment(c) {
  return {
    id: c.id,
    parentCommentId: c.parentCommentId ?? null,
    authorId: c.author?.id,
    name: commentAuthorName(c.author),
    username: c.author?.username ?? undefined,
    avatarUrl: c.author?.avatarUrl ?? undefined,
    text: c.isDeleted ? 'This comment was deleted.' : (c.contentText ?? ''),
    isDeleted: !!c.isDeleted,
    depth: c.depth ?? 0,
    likes: c.likeCount ?? 0,
    likedByViewer: !!c.likedByViewer,
    createdAt: c.createdAt,
  }
}

// ---- reactions ----------------------------------------------------------
export const react = (client, postId, reactionType) =>
  client.post(`/posts/${postId}/react`, { reactionType })
export const unreact = (client, postId) => client.del(`/posts/${postId}/react`)

// ---- comments ---------------------------------------------------------------
export const listComments = (client, postId, cursor) =>
  client.get(`/posts/${postId}/comments${cursor ? `?cursor=${cursor}` : ''}`)
export const addComment = (client, postId, contentText, parentCommentId) =>
  client.post(`/posts/${postId}/comments`, parentCommentId ? { contentText, parentCommentId } : { contentText })
export const likeComment = (client, commentId) => client.post(`/comments/${commentId}/like`)
export const unlikeComment = (client, commentId) => client.del(`/comments/${commentId}/like`)
export const deleteComment = (client, commentId) => client.del(`/comments/${commentId}`)
export const reportComment = (client, commentId, reason, detail) =>
  client.post(`/comments/${commentId}/report`, detail ? { reason, detail } : { reason })

// ---- toggles (server flips + returns { reposted } / { saved }) -------------
export const toggleRepost = (client, postId) => client.post(`/posts/${postId}/repost`)
export const toggleSave = (client, postId) => client.post(`/posts/${postId}/save`)

// ---- post lifecycle ------------------------------------------------------
export const getPost = (client, postId) => client.get(`/posts/${postId}`)
export const updatePost = (client, postId, body) => client.patch(`/posts/${postId}`, body)
export const deletePost = (client, postId) => client.del(`/posts/${postId}`)

// ---- share / moderation -----------------------------------------------------
export const sharePost = (client, postId) => client.post(`/posts/${postId}/share`)
export const reportPost = (client, postId, reason, detail) =>
  client.post(`/posts/${postId}/report`, detail ? { reason, detail } : { reason })
export const muteAuthor = (client, postId) => client.post(`/posts/${postId}/mute-author`)
export const unmuteAuthor = (client, authorId) => client.del(`/users/${authorId}/mute`)
