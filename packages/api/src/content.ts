/**
 * Content authoring — ported from frontend/src/services/content.js. Blogs
 * aren't ported (no blog reader/composer on mobile yet); portfolios (M5) are
 * text-block only here — the block editor's `image` block type is dropped
 * pending M8's media pipeline, matching PostComposerScreen's text-only scope.
 * Backend: src/modules/content/content.controller.ts.
 */
import type { ApiClient } from './client'

export const VISIBILITY_OPTIONS = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'connections', label: 'Connections only' },
  { key: 'only_me', label: 'Only me' },
]

/** `body`: { postType:'text'|'media', contentText?, visibility?, communityId?, mediaIds? } */
export const createPost = (client: ApiClient, body: Record<string, unknown>) => client.post('/posts', body)

// ---- blogs ---------------------------------------------------------------

export const createBlog = (client: ApiClient, body: Record<string, unknown>) => client.post('/blogs', body)
export const updateBlog = (client: ApiClient, id: string, body: Record<string, unknown>) => client.patch(`/blogs/${id}`, body)
export const getBlog = (client: ApiClient, id: string) => client.get(`/blogs/${id}`)

// ---- portfolios (work) -------------------------------------------------

export const WORK_TYPES = [
  { key: 'case_study', label: 'Case study' },
  { key: 'research', label: 'Research' },
  { key: 'code', label: 'Code' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'other', label: 'Other' },
]

export const WORK_INTENT_TYPES = [
  { key: 'showcasing', label: 'Showcasing' },
  { key: 'collaborators', label: 'Looking for collaborators' },
  { key: 'opportunities', label: 'Open to opportunities' },
  { key: 'feedback', label: 'Seeking feedback' },
  { key: 'beta_testers', label: 'Want beta testers' },
  { key: 'investors', label: 'Seeking investors' },
  { key: 'hiring', label: 'Hiring' },
]

export const PORTFOLIO_LINK_FIELDS = [
  { key: 'githubUrl', label: 'GitHub', placeholder: 'https://github.com/you/project' },
  { key: 'figmaUrl', label: 'Figma', placeholder: 'https://figma.com/file/…' },
  { key: 'youtubeUrl', label: 'YouTube', placeholder: 'https://youtube.com/watch?v=…' },
  { key: 'docsUrl', label: 'Google Doc / Slides', placeholder: 'https://docs.google.com/document/d/…' },
  { key: 'mediumUrl', label: 'Medium article', placeholder: 'https://medium.com/@you/post' },
]

export const createPortfolio = (client: ApiClient, body: Record<string, unknown>) => client.post('/portfolios', body)
export const updatePortfolio = (client: ApiClient, id: string, body: Record<string, unknown>) => client.patch(`/portfolios/${id}`, body)
export const getPortfolio = (client: ApiClient, id: string) => client.get(`/portfolios/${id}`)
