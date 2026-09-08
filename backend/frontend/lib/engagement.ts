/**
 * Post & comment engagement (reactions, comments, comment likes) wired to the
 * backend engagement endpoints. See src/modules/content/engagement.controller.ts.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';
import { timeAgo } from './feed';
import type { Comment } from '@/components/home/CommentItem';

export type ApiReaction = 'like' | 'celebrate' | 'support' | 'love' | 'insightful' | 'funny';

/** The post card's reaction keys are already the API reaction enum (1:1). */
export const REACTION_KEYS: ApiReaction[] = [
  'like',
  'celebrate',
  'support',
  'love',
  'insightful',
  'funny',
];

export type ApiCommentAuthor = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  isVerified: boolean;
};

export type ApiComment = {
  id: string;
  postId: string;
  parentCommentId: string | null;
  author: ApiCommentAuthor;
  contentText: string | null;
  isDeleted: boolean;
  depth: number;
  likeCount: number;
  likedByViewer: boolean;
  createdAt: string;
};

function nameOf(a: ApiCommentAuthor): string {
  const full = [a.firstName, a.lastName].filter(Boolean).join(' ').trim();
  return full || a.username || 'Someone';
}

export function mapComment(c: ApiComment): Comment {
  return {
    id: c.id,
    authorId: c.author.id,
    name: nameOf(c.author),
    username: c.author.username ?? undefined,
    avatarUri: c.author.avatarUrl ?? undefined,
    text: c.isDeleted ? 'This comment was deleted.' : (c.contentText ?? ''),
    timeAgo: timeAgo(c.createdAt),
    likes: c.likeCount,
    likedByViewer: c.likedByViewer,
  };
}

/** Report reasons offered in the UI — free text server-side (≤200 chars). */
export const REPORT_REASONS = [
  'Spam or misleading',
  'Harassment or hate',
  'Nudity or sexual content',
  'Violence or dangerous acts',
  'Misinformation',
  'Intellectual property',
  'Something else',
] as const;

export type UpdatePostBody = {
  contentText?: string;
  visibility?: 'everyone' | 'connections';
  location?: string;
  tags?: string[];
};

export function useEngagement() {
  const { get, post, patch, delete: del } = useApiClient();

  const react = useCallback(
    (postId: string, reactionType: ApiReaction) =>
      post(`/posts/${postId}/react`, { reactionType }),
    [post],
  );
  const unreact = useCallback((postId: string) => del(`/posts/${postId}/react`), [del]);

  const listComments = useCallback(
    (postId: string): Promise<{ comments: ApiComment[]; nextCursor?: string }> =>
      get(`/posts/${postId}/comments`),
    [get],
  );
  const addComment = useCallback(
    (postId: string, contentText: string): Promise<ApiComment> =>
      post(`/posts/${postId}/comments`, { contentText }),
    [post],
  );
  const likeComment = useCallback((commentId: string) => post(`/comments/${commentId}/like`), [post]);
  const unlikeComment = useCallback(
    (commentId: string) => del(`/comments/${commentId}/like`),
    [del],
  );

  // Toggle endpoints — the server flips state and returns { reposted } / { saved }.
  const toggleRepost = useCallback(
    (postId: string): Promise<{ reposted: boolean }> => post(`/posts/${postId}/repost`),
    [post],
  );
  const toggleSave = useCallback(
    (postId: string): Promise<{ saved: boolean }> => post(`/posts/${postId}/save`),
    [post],
  );

  // ---- Post lifecycle ------------------------------------------------------
  const getPost = useCallback((postId: string): Promise<any> => get(`/posts/${postId}`), [get]);
  const updatePost = useCallback(
    (postId: string, body: UpdatePostBody): Promise<unknown> => patch(`/posts/${postId}`, body),
    [patch],
  );
  const deletePost = useCallback((postId: string): Promise<unknown> => del(`/posts/${postId}`), [del]);
  const companyPosts = useCallback(
    (companyId: string, cursor?: string): Promise<{ items: any[]; nextCursor?: string }> =>
      get(`/posts/company/${companyId}${cursor ? `?cursor=${cursor}` : ''}`),
    [get],
  );

  // ---- Share / moderation --------------------------------------------------
  /** Records a share (counter + event). The native share sheet is the caller's job. */
  const sharePost = useCallback(
    (postId: string): Promise<unknown> => post(`/posts/${postId}/share`),
    [post],
  );
  const reportPost = useCallback(
    (postId: string, reason: string, detail?: string): Promise<unknown> =>
      post(`/posts/${postId}/report`, detail ? { reason, detail } : { reason }),
    [post],
  );
  const reportComment = useCallback(
    (commentId: string, reason: string, detail?: string): Promise<unknown> =>
      post(`/comments/${commentId}/report`, detail ? { reason, detail } : { reason }),
    [post],
  );
  const deleteComment = useCallback(
    (commentId: string): Promise<unknown> => del(`/comments/${commentId}`),
    [del],
  );
  /** Mutes the post's author — keyed by post, unmuted by user id. */
  const muteAuthor = useCallback(
    (postId: string): Promise<unknown> => post(`/posts/${postId}/mute-author`),
    [post],
  );
  const unmuteAuthor = useCallback(
    (authorId: string): Promise<unknown> => del(`/users/${authorId}/mute`),
    [del],
  );

  return {
    react,
    unreact,
    listComments,
    addComment,
    likeComment,
    unlikeComment,
    toggleRepost,
    toggleSave,
    getPost,
    updatePost,
    deletePost,
    companyPosts,
    sharePost,
    reportPost,
    reportComment,
    deleteComment,
    muteAuthor,
    unmuteAuthor,
  };
}
