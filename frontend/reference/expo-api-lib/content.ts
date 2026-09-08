/**
 * Editors — blogs (articles) and portfolios (works). See src/modules/content/editor.controller.
 *   POST  /blogs · GET /blogs/:id · PATCH /blogs/:id
 *   POST  /portfolios · GET /portfolios/:id · PATCH /portfolios/:id
 *
 * Blog `:id` is the POST id, not a separate blog id — a blog is a post of type
 * `article` with a 1:1 blog row. Body is Markdown (`contentMd`), stored verbatim
 * and rendered client-side.
 *
 * PATCH /portfolios/:id revalidates against the *create* schema (updatePortfolioSchema
 * === createPortfolioSchema), so an edit must send the complete object — title,
 * workType and the full ordered block set included — not a sparse patch.
 * Both editors are also gated server-side to a 4-hour window after posting.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export type BlogVisibility = 'everyone' | 'connections';
export type BlogStatus = 'published' | 'draft' | 'scheduled';

export type ApiBlog = {
  id: string; // post id
  author: { id: string; username: string | null; firstName: string | null; lastName: string | null; avatarUrl: string | null };
  visibility: BlogVisibility;
  status: BlogStatus;
  title: string;
  description: string | null;
  contentMd: string;
  coverMediaId: string | null;
  tags: string[];
  counts: { like: number; comment: number; repost: number; share: number; save: number };
  createdAt: string;
  editedAt: string | null;
};

export type CreateBlogBody = {
  title: string;
  description?: string;
  contentMd: string;
  coverMediaId?: string;
  visibility?: BlogVisibility;
  tags?: string[];
  status?: BlogStatus;
  scheduledFor?: string;
};
export type UpdateBlogBody = Omit<CreateBlogBody, 'status' | 'scheduledFor'>;

export type WorkIntentType =
  | 'showcasing'
  | 'collaborators'
  | 'opportunities'
  | 'feedback'
  | 'beta_testers'
  | 'investors'
  | 'hiring';

/** Mirrors createPortfolioSchema — the shape a full portfolio save must carry. */
export type PortfolioBody = {
  title: string;
  shortDescription?: string;
  workType: 'case_study' | 'research' | 'code' | 'marketing' | 'other';
  startDate?: string; // YYYY-MM-DD
  endDate?: string;
  isCurrent?: boolean;
  selfProject?: boolean;
  visibility?: 'everyone' | 'connections' | 'only_me';
  coverMediaId?: string;
  projectId?: string;
  githubUrl?: string;
  figmaUrl?: string;
  youtubeUrl?: string;
  docsUrl?: string;
  blocks?: { ordinal: number; blockType: string; contentText?: string; mediaId?: string }[];
  contributorUserIds?: string[];
  status?: 'published' | 'draft';
  skills?: string[];
  intents?: { intentType: WorkIntentType; detail?: string }[];
};

export function useContentEditor() {
  const { get, post, patch } = useApiClient();

  const createBlog = useCallback((body: CreateBlogBody): Promise<ApiBlog> => post('/blogs', body), [post]);
  const getBlog = useCallback((postId: string): Promise<ApiBlog> => get(`/blogs/${postId}`), [get]);
  const updateBlog = useCallback(
    (postId: string, body: UpdateBlogBody): Promise<ApiBlog> => patch(`/blogs/${postId}`, body),
    [patch],
  );

  const getPortfolio = useCallback((postId: string): Promise<any> => get(`/portfolios/${postId}`), [get]);
  const updatePortfolio = useCallback(
    (postId: string, body: PortfolioBody): Promise<unknown> => patch(`/portfolios/${postId}`, body),
    [patch],
  );

  return { createBlog, getBlog, updateBlog, getPortfolio, updatePortfolio };
}
