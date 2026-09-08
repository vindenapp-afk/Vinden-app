/**
 * Work — the portfolio/work feed + its social layer (skill vouches, views).
 * Ported from the Expo app's `lib/works.ts` and reconciled against the live
 * backend (`backend/src/modules/works` — `works.controller` — plus
 * `GET /portfolios/:id` from the content module for detail).
 *
 * A "work" is a post with `postType: 'work'`; cards surface **vouches**
 * (peer skill endorsements) and views rather than likes.
 *
 *   GET    /works/feed?scope=&sort=&cursor=   → { items, nextCursor, fallback?, isEmpty? }
 *   GET    /portfolios/:id                    → work detail
 *   GET    /works/:postId/vouches?skill=&cursor= → { items, nextCursor }
 *   POST   /works/:postId/vouches  { skill, note? }
 *   DELETE /works/:postId/vouches/:skill
 *   POST   /works/:postId/view    { source }
 *   POST   /posts/:postId/save               → { saved }   (save reuses the post endpoint)
 *   GET    /me/work-analytics                → aggregate creator analytics
 *   GET    /users/:userId/vouches-received   → micro-reference summary
 *
 * `client` is the object from `useApi()`.
 */

export const WORK_SCOPES = [
  { key: 'discover', label: 'Discover' },
  { key: 'following', label: 'Following' },
  { key: 'communities', label: 'My Communities' },
]
export const WORK_SORTS = [
  { key: 'recommended', label: 'Recommended' },
  { key: 'newest', label: 'Newest' },
  { key: 'most_vouched', label: 'Most vouched' },
]

export const WORK_INTENT_LABELS = {
  showcasing: 'Showcasing',
  collaborators: 'Looking for collaborators',
  opportunities: 'Open to opportunities',
  feedback: 'Seeking feedback',
  beta_testers: 'Want beta testers',
  investors: 'Seeking investors',
  hiring: 'Hiring',
}

export function titleCase(s) {
  return String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function monthYear(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}

export function formatWorkCount(n) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

function authorName(a) {
  const full = [a?.firstName, a?.lastName].filter(Boolean).join(' ').trim()
  return full || a?.username || 'Someone'
}

const COVERS = [
  'linear-gradient(135deg,#6366F1,#8B5CF6)',
  'linear-gradient(135deg,#F43F5E,#F97316)',
  'linear-gradient(135deg,#0EA5E9,#22C55E)',
  'linear-gradient(135deg,#F59E0B,#EAB308)',
  'linear-gradient(135deg,#8B5CF6,#EC4899)',
  'linear-gradient(135deg,#14B8A6,#0EA5E9)',
]
export function coverFor(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return COVERS[h % COVERS.length]
}

/** ApiWorkItem (feed) → a flat card VM. */
export function mapWorkCard(w) {
  const meta = w.workMeta ?? {}
  return {
    id: w.id,
    authorId: w.author?.id ?? null,
    authorUsername: w.author?.username ?? null,
    authorName: authorName(w.author),
    authorRole: w.author?.headline ?? '',
    authorAvatarUrl: w.author?.avatarUrl ?? null,
    verified: w.author?.isVerified ?? false,
    title: w.title,
    typeLabel: w.workType ? titleCase(w.workType) : 'Project',
    dateLabel: monthYear(w.createdAt),
    summary: w.summary ?? '',
    cover: coverFor(w.id),
    skills: meta.skills ?? [],
    intents: (meta.intents ?? []).map((i) => ({
      label: i.detail?.trim() || WORK_INTENT_LABELS[i.intentType] || titleCase(i.intentType),
      active: i.status === 'active' || i.status === 'open',
    })),
    vouchCount: meta.vouchCount ?? 0,
    viewCount: meta.viewCount ?? 0,
    commentCount: w.counts?.comment ?? 0,
    myVouchedSkills: meta.myVouchedSkills ?? [],
    workVerified: !!meta.verification,
    workScore: meta.verification?.workScore ?? null,
    awaitingVerification: w.status === 'pending_verification',
  }
}

/** GET /portfolios/:id → work detail VM. */
export function mapWorkDetail(w) {
  const links = [
    ['GitHub', w.githubUrl],
    ['Figma', w.figmaUrl],
    ['YouTube', w.youtubeUrl],
    ['Docs', w.docsUrl],
    ['Medium', w.mediumUrl],
    ['Dribbble', w.dribbbleUrl],
  ].filter(([, url]) => !!url).map(([label, url]) => ({ label, url }))

  return {
    id: w.id,
    authorId: w.author?.id ?? null,
    authorUsername: w.author?.username ?? null,
    authorName: authorName(w.author),
    authorRole: w.author?.headline ?? '',
    authorAvatarUrl: w.author?.avatarUrl ?? null,
    verified: w.author?.isVerified ?? false,
    title: w.title,
    typeLabel: w.workType ? titleCase(w.workType) : 'Project',
    dateLabel: monthYear(w.createdAt),
    summary: w.shortDescription ?? '',
    cover: coverFor(w.id),
    skills: w.skills ?? [],
    intents: (w.intents ?? []).map((i) => ({
      id: i.id,
      label: i.detail?.trim() || WORK_INTENT_LABELS[i.intentType] || titleCase(i.intentType),
      status: i.status,
    })),
    blocks: (w.blocks ?? [])
      .filter((b) => b.contentText)
      .map((b, i) => ({ key: `b${i}`, kind: b.mediaId ? 'media' : 'text', text: b.contentText ?? '' })),
    links,
    vouchCount: w.vouchCount ?? 0,
    viewCount: w.viewCount ?? 0,
    commentCount: w.counts?.comment ?? 0,
    isSaved: w.isSaved ?? false,
    status: w.status ?? 'published',
    awaitingVerification: w.status === 'pending_verification',
    createdAt: w.createdAt,
  }
}

// ---- requests ----------------------------------------------------------

export function workFeed(client, { scope = 'discover', sort = 'recommended', cursor } = {}) {
  const q = new URLSearchParams({ scope, sort })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/works/feed?${q.toString()}`)
}

export const getWork = (client, id) => client.get(`/portfolios/${id}`)
export const listWorkVouches = (client, id, { skill, cursor } = {}) => {
  const q = new URLSearchParams()
  if (skill) q.set('skill', skill)
  if (cursor) q.set('cursor', cursor)
  const qs = q.toString()
  return client.get(`/works/${id}/vouches${qs ? `?${qs}` : ''}`)
}
export const vouchWork = (client, id, skill, note) =>
  client.post(`/works/${id}/vouches`, note ? { skill, note } : { skill })
export const unvouchWork = (client, id, skill) =>
  client.del(`/works/${id}/vouches/${encodeURIComponent(skill)}`)
export const recordWorkView = (client, id, source = 'feed') =>
  client.post(`/works/${id}/view`, { source })
export const toggleSaveWork = (client, id) => client.post(`/posts/${id}/save`, {})
export const myWorkAnalytics = (client) => client.get('/me/work-analytics')
export const vouchesReceived = (client, userId) => client.get(`/users/${userId}/vouches-received`)
