/**
 * Communities — discovery, detail, community-scoped feed, join / leave / create,
 * and the admin/moderator/analyst panel. Ported from the Expo app's
 * `lib/communities.ts` and reconciled against the live backend
 * (`backend/src/modules/communities` — `communities.controller` + `admin.controller`).
 *
 *   GET    /communities/recommended                 → { communities: [...] }  (isMember flag)
 *   GET    /communities/mine                        → { communities: [...] }  (role)
 *   GET    /communities/:id                         → detail | redacted private card
 *   GET    /communities/:id/members?role=&cursor=   → { members, nextCursor }
 *   GET    /communities/:id/feed?cursor=            → HomeFeedResponse (same as /feed/home)
 *   POST   /communities                             → { communityId, warning? }
 *   POST   /communities/:id/join                    → { status: joined|requested|already_member }
 *   POST   /communities/:id/leave   { reason? }
 *   POST   /communities/:id/report  { reason, detail? }
 *   PATCH  /communities/:id                         (admin: edit)
 *   PUT    /communities/:id/guidelines  { guidelines: string[] }
 *   PUT    /communities/:id/tags        { tags: string[] }
 *   PATCH  /communities/:id/members/:userId/role   { role }
 *   DELETE /communities/:id/members/:userId
 *   POST   /communities/:id/members/:userId/ban    { reason? }
 *   GET    /communities/:id/join-requests          → { requests: [...] }
 *   POST   /communities/:id/join-requests/:reqId/(approve|decline)
 *   GET    /communities/:id/reports?status=&entityType=&cursor=
 *   POST   /communities/:id/reports/:reportId/action  { action: remove|dismiss }
 *   GET    /communities/:id/analytics?range=7|30|90|all
 *   POST   /communities/:id/invites  { inviteeIds: uuid[] }
 *
 * `client` is the object from `useApi()`.
 */

/** 268700 → "268.7K", 1_200_000 → "1.2M". Ported verbatim. */
export function formatCount(n) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

export function memberLine(n) {
  const v = Number(n) || 0
  return `${formatCount(v)} ${v === 1 ? 'member' : 'members'}`
}

// The API has no per-community accent/banner. Derive a stable one from the id so
// cards stay colourful — same palette the mock `COMMUNITY_COVER_OPTIONS` used.
const THEMES = [
  { color: 'indigo', cover: 'linear-gradient(135deg,#6366F1,#8B5CF6)' },
  { color: 'crimson', cover: 'linear-gradient(135deg,#F43F5E,#F97316)' },
  { color: 'green', cover: 'linear-gradient(135deg,#0EA5E9,#22C55E)' },
  { color: 'amber', cover: 'linear-gradient(135deg,#F59E0B,#EAB308)' },
  { color: 'purple', cover: 'linear-gradient(135deg,#8B5CF6,#EC4899)' },
  { color: 'teal', cover: 'linear-gradient(135deg,#14B8A6,#0EA5E9)' },
]

export function themeFor(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return THEMES[h % THEMES.length]
}

const ROLE_LABEL = { admin: 'Admin', moderator: 'Moderator', analyst: 'Analyst', member: 'Member' }
export function roleLabel(role) {
  return ROLE_LABEL[role] ?? 'Member'
}

/** Discovery / "mine" list item → the props `CommunityCard` already expects. */
export function mapListItem(c) {
  const t = themeFor(c.id)
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? '',
    visibility: c.visibility ?? 'public',
    memberCount: c.memberCount ?? 0,
    memberCountLabel: memberLine(c.memberCount),
    postsCountLabel: null, // list DTO carries no post count
    tags: [],
    socialProof: null, // API has no "joined by X and Y" social proof
    color: t.color,
    cover: c.coverUrl ? `center / cover no-repeat url(${JSON.stringify(c.coverUrl)})` : t.cover,
    coverUrl: c.coverUrl ?? null,
    profileUrl: c.profileUrl ?? null,
    joined: c.isMember ?? c.role != null,
    role: c.role ?? null,
  }
}

/** Full community detail → the shape `CommunityDetailScreen` renders. */
export function mapDetail(d) {
  const t = themeFor(d.id)
  return {
    id: d.id,
    name: d.name,
    description: d.description ?? '',
    category: d.category ?? null,
    visibility: d.visibility ?? 'public',
    whoCanPost: d.postingAccess ?? 'everyone',
    memberCount: d.memberCount ?? 0,
    memberCountLabel: memberLine(d.memberCount),
    postsCountLabel: null,
    tags: d.tags ?? [],
    guidelines: (d.guidelines ?? []).map((g) => (typeof g === 'string' ? g : g.text)).filter(Boolean),
    color: t.color,
    cover: d.coverUrl ? `center / cover no-repeat url(${JSON.stringify(d.coverUrl)})` : t.cover,
    coverUrl: d.coverUrl ?? null,
    profileUrl: d.profileUrl ?? null,
    limited: d.limited ?? false,
    // membership / role
    myRole: d.myMembership?.role ?? null,
    joined: d.myMembership?.status === 'active',
    isApprovedPoster: d.myMembership?.isApprovedPoster ?? false,
    joinRequestPending: d.joinRequestPending ?? false,
    pendingInviteId: d.pendingInvite?.inviteId ?? null,
    createdBy: d.createdBy ?? null,
    adminIds: d.adminIds ?? [],
    eventsEnabled: d.eventsEnabled ?? true,
    eventAccess: d.eventAccess ?? 'everyone',
  }
}

/** A members-list row → a flat shape for the member/role lists. */
export function mapMember(m) {
  const u = m.user ?? {}
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || 'Member'
  return {
    id: u.id ?? null,
    name,
    username: u.username ?? null,
    avatarUrl: u.avatarUrl ?? null,
    headline: u.headline ?? '',
    role: m.role ?? 'member',
    roleLabel: roleLabel(m.role),
    isApprovedPoster: m.isApprovedPoster ?? false,
    joinedAt: m.joinedAt ?? null,
  }
}

// ---- read ------------------------------------------------------------------

export const listRecommended = (client) => client.get('/communities/recommended')
export const listMine = (client) => client.get('/communities/mine')
export const getCommunity = (client, id) => client.get(`/communities/${id}`)

export const listMembers = (client, id, { role, cursor, limit } = {}) => {
  const q = new URLSearchParams()
  if (role) q.set('role', role)
  if (cursor) q.set('cursor', cursor)
  if (limit) q.set('limit', String(limit))
  const qs = q.toString()
  return client.get(`/communities/${id}/members${qs ? `?${qs}` : ''}`)
}

export const communityFeed = (client, id, { cursor } = {}) => {
  const q = new URLSearchParams()
  if (cursor) q.set('cursor', cursor)
  const qs = q.toString()
  return client.get(`/communities/${id}/feed${qs ? `?${qs}` : ''}`)
}

// ---- membership ----------------------------------------------------------

export const createCommunity = (client, body) => client.post('/communities', body)
export const joinCommunity = (client, id) => client.post(`/communities/${id}/join`, {})
export const leaveCommunity = (client, id, reason) =>
  client.post(`/communities/${id}/leave`, reason ? { reason } : {})
export const reportCommunity = (client, id, reason, detail) =>
  client.post(`/communities/${id}/report`, { reason, ...(detail ? { detail } : {}) })
export const sendInvites = (client, id, inviteeIds) =>
  client.post(`/communities/${id}/invites`, { inviteeIds })

// ---- admin / moderator / analyst --------------------------------------

export const updateCommunity = (client, id, body) => client.patch(`/communities/${id}`, body)
export const setGuidelines = (client, id, guidelines) =>
  client.put(`/communities/${id}/guidelines`, { guidelines })
export const setTags = (client, id, tags) => client.put(`/communities/${id}/tags`, { tags })
export const setMemberRole = (client, id, userId, role) =>
  client.patch(`/communities/${id}/members/${userId}/role`, { role })
export const removeMember = (client, id, userId) => client.del(`/communities/${id}/members/${userId}`)
export const banMember = (client, id, userId, reason) =>
  client.post(`/communities/${id}/members/${userId}/ban`, reason ? { reason } : {})

export const listJoinRequests = (client, id) => client.get(`/communities/${id}/join-requests`)
export const approveJoinRequest = (client, id, requestId) =>
  client.post(`/communities/${id}/join-requests/${requestId}/approve`, {})
export const declineJoinRequest = (client, id, requestId) =>
  client.post(`/communities/${id}/join-requests/${requestId}/decline`, {})

export const listReports = (client, id, { status, entityType, cursor, limit } = {}) => {
  const q = new URLSearchParams()
  if (status) q.set('status', status)
  if (entityType) q.set('entityType', entityType)
  if (cursor) q.set('cursor', cursor)
  if (limit) q.set('limit', String(limit))
  const qs = q.toString()
  return client.get(`/communities/${id}/reports${qs ? `?${qs}` : ''}`)
}
export const actionReport = (client, id, reportId, action) =>
  client.post(`/communities/${id}/reports/${reportId}/action`, { action })

export const getAnalytics = (client, id, range = '30') =>
  client.get(`/communities/${id}/analytics?range=${range}`)

/** Category chips on the create form (from the Expo lib). */
export const COMMUNITY_CATEGORIES = ['Design', 'Tech', 'Writing', 'Career', 'General', 'Freelancing']

export const POSTING_ACCESS_OPTIONS = [
  { key: 'everyone', label: 'Everyone', hint: 'Any member can post.' },
  { key: 'approved', label: 'Approved Members', hint: 'Only members you approve can post.' },
  { key: 'admins', label: 'Only Admins', hint: 'Only you (and moderators) can post.' },
]

export const VISIBILITY_OPTIONS = [
  { key: 'public', label: 'Public', hint: 'Anyone can find and join this community.' },
  { key: 'private', label: 'Private', hint: 'People need to request to join.' },
]
