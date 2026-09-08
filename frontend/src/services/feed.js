/**
 * Home feed — ported from the Expo app's `lib/feed.ts`.
 *
 *   GET /feed/home?cursor=&filter=  → { items: FeedItem[], nextCursor?, isEmpty }
 *
 * The backend response DTO (feed.service `buildPage`) is mapped here to the
 * shape the web `PostCard` component already expects, so the component markup
 * stays untouched.
 */

/** Compact relative time ("just now", "5m ago", "3d ago"). Ported verbatim. */
export function timeAgo(iso) {
  const then = new Date(iso).getTime()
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
  return new Date(iso).toLocaleDateString()
}

export function authorName(a) {
  const full = [a?.firstName, a?.lastName].filter(Boolean).join(' ').trim()
  return full || a?.username || 'Someone'
}

// Deterministic avatar colour from a stable id, so authors without an avatar
// image still get a consistent colour instead of a flat grey (the mock data
// had hand-picked `avatarColor`s; the API doesn't send one).
const AVATAR_COLORS = [
  '#5558F0', '#0A75A6', '#D21673', '#167F3D', '#B45309',
  '#7C3AED', '#DC2626', '#0891B2', '#4F46E5', '#DB2777',
]
export function avatarColorFor(id = '') {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

/**
 * FeedItem DTO → web `PostCard` props. Extra fields (postType, authorId,
 * myReaction, isSaved, …) ride along for screens/menus that need them.
 */
export function mapFeedItemToCard(item) {
  // `url` on feed items, `cdnUrl` on a single-post read (GET /posts/:id).
  const imageUris = (item.media ?? [])
    .map((m) => m.url ?? m.cdnUrl)
    .filter((u) => typeof u === 'string' && u.length > 0)

  return {
    id: item.id,
    postType: item.postType,
    // PostCard display fields
    name: authorName(item.author),
    role: item.author?.headline ?? '',
    time: timeAgo(item.createdAt),
    avatarColor: avatarColorFor(item.author?.id ?? item.id),
    avatarUrl: item.author?.avatarUrl ?? null,
    text: item.contentText ?? '',
    title: item.title ?? null,
    summary: item.summary ?? null,
    image: imageUris[0] ?? null,
    imageUris,
    likes: item.counts?.like ?? 0,
    comments: item.counts?.comment ?? 0,
    reposts: item.counts?.repost ?? 0,
    reaction: item.myReaction ?? null,
    // pass-through metadata
    authorId: item.author?.id ?? null,
    authorUsername: item.author?.username ?? null,
    isVerified: item.author?.isVerified ?? false,
    isSaved: item.isSaved ?? false,
    isReposted: item.isReposted ?? false,
    connectionState:
      item.connectionState ?? (item.signals?.fromConnection ? 'accepted' : 'none'),
    event: item.event ?? null,
    location: item.location ?? null,
    tags: (item.tags ?? []).map((t) => (typeof t === 'string' ? t : t.tag)).filter(Boolean),
    createdAt: item.createdAt,
  }
}

/** `client` is the object from `useApi()`. */
export function fetchHomeFeed(client, { cursor, filter } = {}) {
  const q = new URLSearchParams()
  if (cursor) q.set('cursor', cursor)
  if (filter) q.set('filter', filter)
  const qs = q.toString()
  return client.get(`/feed/home${qs ? `?${qs}` : ''}`)
}
