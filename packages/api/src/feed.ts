/**
 * Feed card mapping shared by the profile and community feeds
 * (GET /profiles/:username/posts, GET /communities/:id/feed) and post detail.
 * Cards are works or job cards. There is no home feed.
 */
import type { ApiClient } from './client'

/** Compact relative time ("just now", "5m ago", "3d ago"). Ported verbatim. */
export function timeAgo(iso?: string) {
  const then = new Date(iso ?? '').getTime()
  if (Number.isNaN(then)) return ''
  const secs = Math.max(0, Math.round((Date.now() - then) / 1000))
  if (secs < 60) return 'just now'
  const mins = Math.round(secs / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.round(hrs / 24)
  if (days < 7) return `${days}d ago`
  const weeks = Math.round(days / 7)
  if (weeks < 5) return `${weeks}w ago`
  return new Date(iso ?? '').toLocaleDateString()
}

export function authorName(a: any) {
  const full = [a?.firstName, a?.lastName].filter(Boolean).join(' ').trim()
  return full || a?.username || 'Someone'
}

// Deterministic avatar colour from a stable id, so authors without an avatar
// image still get a consistent colour instead of a flat grey.
// Muted, professional tones; all keep white initials above 4.5:1 contrast.
const AVATAR_COLORS = [
  '#334155', '#1E4E8C', '#0F5E59', '#5B4B8A', '#7A4B2A',
  '#3F5F2A', '#7A2E4A', '#28536B', '#4B5563', '#1F6F5C',
]
export function avatarColorFor(id = '') {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

export type FeedCard = {
  id: string
  postType: string
  status: string | null
  name: string
  role: string
  time: string
  avatarColor: string
  avatarUrl: string | null
  text: string
  title: string | null
  summary: string | null
  comments: number
  shares: number
  saves: number
  authorId: string | null
  authorUsername: string | null
  isVerified: boolean
  isSaved: boolean
  communityId: string | null
  location: unknown
  workMeta: any
  tags: string[]
  createdAt: string
}

/** FeedItem DTO → card props. */
export function mapFeedItemToCard(item: any): FeedCard {
  return {
    id: item.id,
    postType: item.postType,
    status: item.status ?? null,
    name: authorName(item.author),
    role: item.author?.headline ?? '',
    time: timeAgo(item.createdAt),
    avatarColor: avatarColorFor(item.author?.id ?? item.id),
    avatarUrl: item.author?.avatarUrl ?? null,
    text: item.contentText ?? '',
    title: item.title ?? null,
    summary: item.summary ?? null,
    comments: item.counts?.comment ?? 0,
    shares: item.counts?.share ?? 0,
    saves: item.counts?.save ?? 0,
    authorId: item.author?.id ?? null,
    authorUsername: item.author?.username ?? null,
    isVerified: item.author?.isVerified ?? false,
    isSaved: item.isSaved ?? false,
    communityId: item.communityId ?? null,
    location: item.location ?? null,
    workMeta: item.workMeta ?? null,
    tags: (item.tags ?? []).map((t: any) => (typeof t === 'string' ? t : t.tag)).filter(Boolean),
    createdAt: item.createdAt,
  }
}
