/**
 * Post & comment engagement — ported from frontend/src/services/engagement.js.
 * See backend `src/modules/content/engagement.controller.ts`. All functions
 * take the `client` from `useApi()` as the first argument.
 */
import type { ApiClient } from './client'

export const REACTION_KEYS = ['like', 'celebrate', 'support', 'love', 'insightful', 'funny'] as const

export const REPORT_REASONS = [
  'Spam or misleading',
  'Harassment or hate',
  'Nudity or sexual content',
  'Violence or dangerous acts',
  'Misinformation',
  'Intellectual property',
  'Something else',
]

function commentAuthorName(a: any) {
  const full = [a?.firstName, a?.lastName].filter(Boolean).join(' ').trim()
  return full || a?.username || 'Someone'
}

export function mapComment(c: any) {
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

export const react = (client: ApiClient, postId: string, reactionType: string) =>
  client.post(`/posts/${postId}/react`, { reactionType })
export const unreact = (client: ApiClient, postId: string) => client.del(`/posts/${postId}/react`)

export const listComments = (client: ApiClient, postId: string, cursor?: string) =>
  client.get(`/posts/${postId}/comments${cursor ? `?cursor=${cursor}` : ''}`)
export const addComment = (client: ApiClient, postId: string, contentText: string, parentCommentId?: string) =>
  client.post(`/posts/${postId}/comments`, parentCommentId ? { contentText, parentCommentId } : { contentText })
export const likeComment = (client: ApiClient, commentId: string) => client.post(`/comments/${commentId}/like`)
export const unlikeComment = (client: ApiClient, commentId: string) => client.del(`/comments/${commentId}/like`)
export const deleteComment = (client: ApiClient, commentId: string) => client.del(`/comments/${commentId}`)
export const reportComment = (client: ApiClient, commentId: string, reason: string, detail?: string) =>
  client.post(`/comments/${commentId}/report`, detail ? { reason, detail } : { reason })

export const toggleRepost = (client: ApiClient, postId: string) => client.post(`/posts/${postId}/repost`)
export const toggleSave = (client: ApiClient, postId: string) => client.post(`/posts/${postId}/save`)

export const getPost = (client: ApiClient, postId: string) => client.get(`/posts/${postId}`)
export const updatePost = (client: ApiClient, postId: string, body: unknown) => client.patch(`/posts/${postId}`, body)
export const deletePost = (client: ApiClient, postId: string) => client.del(`/posts/${postId}`)

export const sharePost = (client: ApiClient, postId: string) => client.post(`/posts/${postId}/share`)
export const reportPost = (client: ApiClient, postId: string, reason: string, detail?: string) =>
  client.post(`/posts/${postId}/report`, detail ? { reason, detail } : { reason })
export const muteAuthor = (client: ApiClient, postId: string) => client.post(`/posts/${postId}/mute-author`)
export const unmuteAuthor = (client: ApiClient, authorId: string) => client.del(`/users/${authorId}/mute`)
