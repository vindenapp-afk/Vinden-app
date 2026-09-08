/**
 * Unified search — `GET /search` (src/modules/search). `type=all` returns a
 * bucket per entity type; a specific type returns a paged list. Ported from
 * the Expo app's `lib/search.ts`.
 *
 *   GET    /search?q=&type=all|posts|people|communities|events|company|job&cursor=
 *   GET    /search/recent    → { recent: [{ query, createdAt }] }
 *   DELETE /search/recent
 *
 * `client` is the object from `useApi()`.
 */

export const SEARCH_TABS = [
  { key: 'all', label: 'All' },
  { key: 'posts', label: 'Posts' },
  { key: 'people', label: 'People' },
  { key: 'communities', label: 'Communities' },
  { key: 'events', label: 'Events' },
]

function compact(n) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

function personName(a) {
  return [a.firstName, a.lastName].filter(Boolean).join(' ').trim() || a.username || 'Someone'
}

function eventDateLabel(startAt) {
  const d = new Date(startAt)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

// ---- mappers -------------------------------------------------------

export const mapPerson = (a) => ({
  id: a.id,
  username: a.username ?? null,
  name: personName(a),
  avatarUrl: a.avatarUrl ?? null,
  verified: a.isVerified ?? false,
  headline: a.headline ?? '',
})

export const mapCommunityResult = (c) => ({
  id: c.id,
  name: c.name,
  description: c.description ?? '',
  stat: `${compact(c.memberCount ?? 0)} member${c.memberCount === 1 ? '' : 's'}`,
})

export const mapPostResult = (p) => ({
  id: p.entityId,
  title: p.title ?? null,
  body: p.body ?? '',
  authorId: p.authorId ?? null,
})

export const mapEventResult = (e) => ({
  id: e.id,
  title: e.title,
  dateLabel: eventDateLabel(e.startAt),
  venue: e.venue ?? '',
  attendeeLabel: `${compact(e.attendeeCount ?? 0)} going`,
})

// ---- requests -----------------------------------------------------

export function search(client, q, type = 'all', cursor) {
  const params = new URLSearchParams({ q, type })
  if (cursor) params.set('cursor', cursor)
  return client.get(`/search?${params.toString()}`)
}
export const recentSearches = (client) => client.get('/search/recent')
export const clearRecentSearches = (client) => client.del('/search/recent')
