import {
  useSuspenseQuery,
  useSuspenseQueries,
  useSuspenseInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import { mapFeedItemToCard } from "./feed";
import { feedKeys } from "./feed.hooks";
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
} from "./communities";

export const communityKeys = {
  all: ["communities"],
  recommended: () => ["communities", "recommended"],
  mine: () => ["communities", "mine"],
  detail: (id: string) => ["communities", "detail", id],
  members: (id: string, role?: string) => [
    "communities",
    id,
    "members",
    role ?? "all",
  ],
  feed: (id: string) => ["communities", id, "feed"],
  joinRequests: (id: string) => ["communities", id, "join-requests"],
  reports: (id: string, status?: string) => [
    "communities",
    id,
    "reports",
    status ?? "pending",
  ],
  analytics: (id: string, range?: string) => [
    "communities",
    id,
    "analytics",
    range ?? "30",
  ],
};

/** Communities the viewer belongs to. Suspense. */
const selectCommunities = (res: any) =>
  (res.communities ?? []).map(mapListItem);

/** Start independent requests together; sequential suspense hooks cause a waterfall. */
export function useCommunityLists() {
  const client = useApi();
  const [mine, recommended] = useSuspenseQueries({
    queries: [
      {
        queryKey: communityKeys.mine(),
        queryFn: () => listMine(client),
        select: selectCommunities,
      },
      {
        queryKey: communityKeys.recommended(),
        queryFn: () => listRecommended(client),
        select: selectCommunities,
      },
    ],
  });
  return { mine: mine.data, recommended: recommended.data };
}

export function useMyCommunities() {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: communityKeys.mine(),
    queryFn: () => listMine(client),
    select: selectCommunities,
  });
}

/**
 * Communities the viewer belongs to — non-suspense variant, for places that
 * can't sit inside a query boundary (e.g. the post composer's audience sheet).
 */
export function useJoinedCommunitiesList() {
  const client = useApi();
  return useQuery({
    queryKey: communityKeys.mine(),
    queryFn: () => listMine(client),
    select: (res: any) => (res.communities ?? []).map(mapListItem),
  });
}

/** Discover — every public community, curated first. Suspense. */
export function useRecommendedCommunities() {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: communityKeys.recommended(),
    queryFn: () => listRecommended(client),
    select: (res: any) => (res.communities ?? []).map(mapListItem),
  });
}

/** One community's full detail (or the redacted private card). Suspense. */
export function useCommunity(id: string) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: communityKeys.detail(id),
    queryFn: () => getCommunity(client, id),
    select: mapDetail,
  });
}

/** Community-scoped feed — same DTO/mapper as the home feed. Suspense, infinite. */
export function useCommunityFeed(id: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: communityKeys.feed(id),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      communityFeed(client, id, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      cards: data.pages.flatMap((p: any) =>
        (p.items ?? []).map(mapFeedItemToCard),
      ),
      isEmpty:
        data.pages[0]?.isEmpty ??
        data.pages.every((p: any) => (p.items ?? []).length === 0),
    }),
  });
}

/** Members list, optionally filtered by role. Suspense, infinite. */
export function useCommunityMembers(id: string, role?: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: communityKeys.members(id, role),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      listMembers(client, id, { role, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      members: data.pages.flatMap((p: any) => (p.members ?? []).map(mapMember)),
    }),
  });
}

/** Pending join requests (moderator+). Non-suspense — panel tolerates a 403. */
export function useJoinRequests(id: string, enabled = true) {
  const client = useApi();
  return useQuery({
    queryKey: communityKeys.joinRequests(id),
    queryFn: () => listJoinRequests(client, id),
    enabled,
    select: (res: any) => res.requests ?? [],
  });
}

/** Moderation reports queue. Non-suspense. */
export function useCommunityReports(
  id: string,
  status = "pending",
  enabled = true,
) {
  const client = useApi();
  return useQuery({
    queryKey: communityKeys.reports(id, status),
    queryFn: () => listReports(client, id, { status }),
    enabled,
    select: (res: any) => res.items ?? res.reports ?? [],
  });
}

/** Analyst analytics. Non-suspense. */
export function useCommunityAnalytics(
  id: string,
  range = "30",
  enabled = true,
) {
  const client = useApi();
  return useQuery({
    queryKey: communityKeys.analytics(id, range),
    queryFn: () => getAnalytics(client, id, range),
    enabled,
  });
}

/**
 * List-level join/leave: one mutation for any card in the discover/joined
 * lists. `vars: { id, joined }` — `joined` is the CURRENT state, so we leave
 * when true and join when false. Refreshes both lists + the home feed.
 */
export function useToggleMembership() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, joined }: { id: string; joined: boolean }) =>
      joined ? leaveCommunity(client, id) : joinCommunity(client, id),
    onSuccess: (_res, { id }) => {
      qc.invalidateQueries({ queryKey: communityKeys.mine() });
      qc.invalidateQueries({ queryKey: communityKeys.recommended() });
      qc.invalidateQueries({ queryKey: communityKeys.detail(id) });
      qc.invalidateQueries({ queryKey: feedKeys.all });
      qc.invalidateQueries({ queryKey: ["works", "feed"] });
    },
  });
}

/** Create a community. Returns `{ communityId, warning? }`. */
export function useCreateCommunity() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      createCommunity(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: communityKeys.all }),
  });
}

/**
 * Join / leave / report / invite for a single community. Every mutation
 * refreshes that community's detail plus the mine/recommended lists, and
 * (on join/leave) the community feed and the home feed.
 */
export function useCommunityActions(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: communityKeys.detail(id) });
    qc.invalidateQueries({ queryKey: communityKeys.mine() });
    qc.invalidateQueries({ queryKey: communityKeys.recommended() });
  };
  const refreshFeeds = () => {
    refresh();
    qc.invalidateQueries({ queryKey: communityKeys.feed(id) });
    qc.invalidateQueries({ queryKey: feedKeys.all });
    qc.invalidateQueries({ queryKey: ["works", "feed"] });
  };

  return {
    join: useMutation({
      mutationFn: () => joinCommunity(client, id),
      onSuccess: refreshFeeds,
    }),
    leave: useMutation({
      mutationFn: (reason?: string) => leaveCommunity(client, id, reason),
      onSuccess: refreshFeeds,
    }),
    report: useMutation({
      mutationFn: ({ reason, detail }: { reason: string; detail?: string }) =>
        reportCommunity(client, id, reason, detail),
    }),
    invite: useMutation({
      mutationFn: (inviteeIds: string[]) => sendInvites(client, id, inviteeIds),
    }),
  };
}

/**
 * Admin / moderator panel actions for a community. All mutations refresh the
 * relevant panel queries.
 */
export function useCommunityAdmin(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  const invalidate = (keys: unknown[][]) =>
    keys.forEach((key) => qc.invalidateQueries({ queryKey: key }));
  const afterMemberChange = () =>
    invalidate([["communities", id, "members"], communityKeys.detail(id)]);

  return {
    update: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        updateCommunity(client, id, body),
      onSuccess: () =>
        invalidate([communityKeys.detail(id), communityKeys.all]),
    }),
    saveGuidelines: useMutation({
      mutationFn: (guidelines: string[]) =>
        setGuidelines(client, id, guidelines),
      onSuccess: () => invalidate([communityKeys.detail(id)]),
    }),
    saveTags: useMutation({
      mutationFn: (tags: string[]) => setTags(client, id, tags),
      onSuccess: () => invalidate([communityKeys.detail(id)]),
    }),
    setRole: useMutation({
      mutationFn: ({ userId, role }: { userId: string; role: string }) =>
        setMemberRole(client, id, userId, role),
      onSuccess: afterMemberChange,
    }),
    removeMember: useMutation({
      mutationFn: (userId: string) => removeMember(client, id, userId),
      onSuccess: afterMemberChange,
    }),
    banMember: useMutation({
      mutationFn: ({ userId, reason }: { userId: string; reason?: string }) =>
        banMember(client, id, userId, reason),
      onSuccess: afterMemberChange,
    }),
    approveJoin: useMutation({
      mutationFn: (requestId: string) =>
        approveJoinRequest(client, id, requestId),
      onSuccess: () =>
        invalidate([communityKeys.joinRequests(id), communityKeys.detail(id)]),
    }),
    declineJoin: useMutation({
      mutationFn: (requestId: string) =>
        declineJoinRequest(client, id, requestId),
      onSuccess: () => invalidate([communityKeys.joinRequests(id)]),
    }),
    actionReport: useMutation({
      mutationFn: ({
        reportId,
        action,
      }: {
        reportId: string;
        action: string;
      }) => actionReport(client, id, reportId, action),
      onSuccess: () => invalidate([["communities", id, "reports"]]),
    }),
  };
}
