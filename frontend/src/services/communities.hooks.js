import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { mapFeedItemToCard } from './feed.js'
import { feedKeys } from './feed.hooks.js'
import {
  listRecommended,
  listMine,
  getCommunity,
  listMembers,
  communityFeed,
  createCommunity,
  joinCommunity,
  leaveCommunity,
  reportCommunity,
  sendInvites,
  updateCommunity,
  setGuidelines,
  setTags,
  setMemberRole,
  removeMember,
  banMember,
  listJoinRequests,
  approveJoinRequest,
  declineJoinRequest,
  listReports,
  actionReport,
  getAnalytics,
  mapListItem,
  mapDetail,
  mapMember,
} from './communities.js'

export const communityKeys = {
  all: ['communities'],
  recommended: () => ['communities', 'recommended'],
  mine: () => ['communities', 'mine'],
  detail: (id) => ['communities', 'detail', id],
  members: (id, role) => ['communities', id, 'members', role ?? 'all'],
  feed: (id) => ['communities', id, 'feed'],
  joinRequests: (id) => ['communities', id, 'join-requests'],
  reports: (id, status) => ['communities', id, 'reports', status ?? 'pending'],
  analytics: (id, range) => ['communities', id, 'analytics', range ?? '30'],
}

/** Communities the viewer belongs to. Suspense. */
export function useMyCommunities() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: communityKeys.mine(),
    queryFn: () => listMine(client),
    select: (res) => (res.communities ?? []).map(mapListItem),
  })
}

/**
 * Communities the viewer belongs to — non-suspense variant, for places that
 * can't sit inside a <QueryBoundary> (e.g. the post composer's audience sheet).
 */
export function useJoinedCommunitiesList() {
  const client = useApi()
  return useQuery({
    queryKey: communityKeys.mine(),
    queryFn: () => listMine(client),
    select: (res) => (res.communities ?? []).map(mapListItem),
  })
}

/** Discover — every public community, curated first. Suspense. */
export function useRecommendedCommunities() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: communityKeys.recommended(),
    queryFn: () => listRecommended(client),
    select: (res) => (res.communities ?? []).map(mapListItem),
  })
}

/** One community's full detail (or the redacted private card). Suspense. */
export function useCommunity(id) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: communityKeys.detail(id),
    queryFn: () => getCommunity(client, id),
    select: mapDetail,
  })
}

/** Community-scoped feed — same DTO/mapper as the home feed. Suspense, infinite. */
export function useCommunityFeed(id) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: communityKeys.feed(id),
    queryFn: ({ pageParam }) => communityFeed(client, id, { cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      cards: data.pages.flatMap((p) => (p.items ?? []).map(mapFeedItemToCard)),
      isEmpty: data.pages[0]?.isEmpty ?? data.pages.every((p) => (p.items ?? []).length === 0),
    }),
  })
}

/** Members list, optionally filtered by role. Suspense, infinite. */
export function useCommunityMembers(id, role) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: communityKeys.members(id, role),
    queryFn: ({ pageParam }) => listMembers(client, id, { role, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      members: data.pages.flatMap((p) => (p.members ?? []).map(mapMember)),
    }),
  })
}

/** Pending join requests (moderator+). Non-suspense — panel tolerates a 403. */
export function useJoinRequests(id, enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: communityKeys.joinRequests(id),
    queryFn: () => listJoinRequests(client, id),
    enabled,
    select: (res) => res.requests ?? [],
  })
}

/** Moderation reports queue. Non-suspense. */
export function useCommunityReports(id, status = 'pending', enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: communityKeys.reports(id, status),
    queryFn: () => listReports(client, id, { status }),
    enabled,
    select: (res) => res.items ?? res.reports ?? [],
  })
}

/** Analyst analytics. Non-suspense. */
export function useCommunityAnalytics(id, range = '30', enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: communityKeys.analytics(id, range),
    queryFn: () => getAnalytics(client, id, range),
    enabled,
  })
}

/**
 * List-level join/leave: one mutation for any card in the discover/joined
 * lists. `vars: { id, joined }` — `joined` is the CURRENT state, so we leave
 * when true and join when false. Refreshes both lists + the home feed.
 */
export function useToggleMembership() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, joined }) => (joined ? leaveCommunity(client, id) : joinCommunity(client, id)),
    onSuccess: (_res, { id }) => {
      qc.invalidateQueries({ queryKey: communityKeys.mine() })
      qc.invalidateQueries({ queryKey: communityKeys.recommended() })
      qc.invalidateQueries({ queryKey: communityKeys.detail(id) })
      qc.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

/** Create a community. Returns `{ communityId, warning? }`. */
export function useCreateCommunity() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createCommunity(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: communityKeys.all }),
  })
}

/**
 * Join / leave / report / invite for a single community. Every mutation
 * refreshes that community's detail plus the mine/recommended lists, and
 * (on join/leave) the community feed and the home feed.
 */
export function useCommunityActions(id) {
  const client = useApi()
  const qc = useQueryClient()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: communityKeys.detail(id) })
    qc.invalidateQueries({ queryKey: communityKeys.mine() })
    qc.invalidateQueries({ queryKey: communityKeys.recommended() })
  }
  const refreshFeeds = () => {
    refresh()
    qc.invalidateQueries({ queryKey: communityKeys.feed(id) })
    qc.invalidateQueries({ queryKey: feedKeys.all })
  }

  return {
    join: useMutation({ mutationFn: () => joinCommunity(client, id), onSuccess: refreshFeeds }),
    leave: useMutation({
      mutationFn: (reason) => leaveCommunity(client, id, reason),
      onSuccess: refreshFeeds,
    }),
    report: useMutation({
      mutationFn: ({ reason, detail }) => reportCommunity(client, id, reason, detail),
    }),
    invite: useMutation({ mutationFn: (inviteeIds) => sendInvites(client, id, inviteeIds) }),
  }
}

/**
 * Admin / moderator panel actions for a community. All mutations refresh the
 * relevant panel queries.
 */
export function useCommunityAdmin(id) {
  const client = useApi()
  const qc = useQueryClient()
  const invalidate = (keys) => keys.forEach((key) => qc.invalidateQueries({ queryKey: key }))
  const afterMemberChange = () =>
    invalidate([['communities', id, 'members'], communityKeys.detail(id)])

  return {
    update: useMutation({
      mutationFn: (body) => updateCommunity(client, id, body),
      onSuccess: () => invalidate([communityKeys.detail(id), communityKeys.all]),
    }),
    saveGuidelines: useMutation({
      mutationFn: (guidelines) => setGuidelines(client, id, guidelines),
      onSuccess: () => invalidate([communityKeys.detail(id)]),
    }),
    saveTags: useMutation({
      mutationFn: (tags) => setTags(client, id, tags),
      onSuccess: () => invalidate([communityKeys.detail(id)]),
    }),
    setRole: useMutation({
      mutationFn: ({ userId, role }) => setMemberRole(client, id, userId, role),
      onSuccess: afterMemberChange,
    }),
    removeMember: useMutation({
      mutationFn: (userId) => removeMember(client, id, userId),
      onSuccess: afterMemberChange,
    }),
    banMember: useMutation({
      mutationFn: ({ userId, reason }) => banMember(client, id, userId, reason),
      onSuccess: afterMemberChange,
    }),
    approveJoin: useMutation({
      mutationFn: (requestId) => approveJoinRequest(client, id, requestId),
      onSuccess: () => invalidate([communityKeys.joinRequests(id), communityKeys.detail(id)]),
    }),
    declineJoin: useMutation({
      mutationFn: (requestId) => declineJoinRequest(client, id, requestId),
      onSuccess: () => invalidate([communityKeys.joinRequests(id)]),
    }),
    actionReport: useMutation({
      mutationFn: ({ reportId, action }) => actionReport(client, id, reportId, action),
      onSuccess: () => invalidate([['communities', id, 'reports']]),
    }),
  }
}
