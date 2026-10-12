/**
 * Communities — discovery, detail, community-scoped feed, join / leave / create,
 * and the admin/moderator/analyst panel. Reconciled from frontend/src/services/communities.js
 * and mobile/src/services/communities.ts (backend: `communities.controller` + `admin.controller`).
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
 * `client` is the object from `useApi()`. The mapped VM carries a CSS
 * gradient string (`cover`, for the web client — plus `color`, a Radix
 * Themes color name for the web's themed Button) alongside a flat hex
 * (`coverColor`, for React Native, which can't render CSS gradients and
 * uses its own `ControlColor` system instead of Radix's).
 */
import type { ApiClient } from "./client";

/** 268700 → "268.7K", 1_200_000 → "1.2M". */
export function formatCount(n: unknown) {
  const v = Number(n) || 0;
  if (v >= 1_000_000)
    return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

export function memberLine(n: unknown) {
  const v = Number(n) || 0;
  return `${formatCount(v)} ${v === 1 ? "member" : "members"}`;
}

// The API has no per-community accent/banner. Derive a stable one from the id
// so cards stay colourful.
const THEMES = [
  {
    color: "indigo",
    cover: "linear-gradient(135deg,#6366F1,#8B5CF6)",
    hex: "#6366F1",
  },
  {
    color: "crimson",
    cover: "linear-gradient(135deg,#F43F5E,#F97316)",
    hex: "#F43F5E",
  },
  {
    color: "green",
    cover: "linear-gradient(135deg,#0EA5E9,#22C55E)",
    hex: "#0EA5E9",
  },
  {
    color: "amber",
    cover: "linear-gradient(135deg,#F59E0B,#EAB308)",
    hex: "#F59E0B",
  },
  {
    color: "purple",
    cover: "linear-gradient(135deg,#8B5CF6,#EC4899)",
    hex: "#8B5CF6",
  },
  {
    color: "teal",
    cover: "linear-gradient(135deg,#14B8A6,#0EA5E9)",
    hex: "#14B8A6",
  },
];

export function themeFor(id = "") {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return THEMES[h % THEMES.length];
}
/** Flat hex color — for React Native (`backgroundColor`). */
export function colorFor(id = "") {
  return themeFor(id).hex;
}

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  moderator: "Moderator",
  analyst: "Analyst",
  member: "Member",
};
export function roleLabel(role?: string) {
  return ROLE_LABEL[role ?? ""] ?? "Member";
}

/** Discovery / "mine" list item → the props `CommunityCard` already expects. */
export function mapListItem(c: any) {
  const t = themeFor(c.id);
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? "",
    visibility: c.visibility ?? "public",
    memberCount: c.memberCount ?? 0,
    memberCountLabel: memberLine(c.memberCount),
    postsCountLabel: null, // list DTO carries no post count
    tags: [] as string[],
    socialProof: null, // API has no "joined by X and Y" social proof
    color: t.color,
    coverColor: t.hex,
    cover: c.coverUrl
      ? `center / cover no-repeat url(${JSON.stringify(c.coverUrl)})`
      : t.cover,
    coverUrl: c.coverUrl ?? null,
    profileUrl: c.profileUrl ?? null,
    joined: c.isMember ?? c.role != null,
    role: c.role ?? null,
  };
}

/** Full community detail → the shape `CommunityDetailScreen` renders. */
export function mapDetail(d: any) {
  const t = themeFor(d.id);
  return {
    id: d.id,
    name: d.name,
    description: d.description ?? "",
    category: d.category ?? null,
    visibility: d.visibility ?? "public",
    whoCanPost: d.postingAccess ?? "everyone",
    memberCount: d.memberCount ?? 0,
    memberCountLabel: memberLine(d.memberCount),
    postsCountLabel: null,
    tags: d.tags ?? [],
    guidelines: (d.guidelines ?? [])
      .map((g: any) => (typeof g === "string" ? g : g.text))
      .filter(Boolean),
    color: t.color,
    coverColor: t.hex,
    cover: d.coverUrl
      ? `center / cover no-repeat url(${JSON.stringify(d.coverUrl)})`
      : t.cover,
    coverUrl: d.coverUrl ?? null,
    profileUrl: d.profileUrl ?? null,
    limited: d.limited ?? false,
    // membership / role
    myRole: d.myMembership?.role ?? null,
    joined: d.myMembership?.status === "active",
    isApprovedPoster: d.myMembership?.isApprovedPoster ?? false,
    joinRequestPending: d.joinRequestPending ?? false,
    pendingInviteId: d.pendingInvite?.inviteId ?? null,
    createdBy: d.createdBy ?? null,
    adminIds: d.adminIds ?? [],
    eventsEnabled: d.eventsEnabled ?? true,
    eventAccess: d.eventAccess ?? "everyone",
    discussionsEnabled: d.discussionsEnabled ?? true,
    discussionAccess: d.discussionAccess ?? "everyone",
    createdAt: d.createdAt ?? null,
    creator: d.creator ?? null,
  };
}

/** A members-list row → a flat shape for the member/role lists. */
export function mapMember(m: any) {
  const u = m.user ?? {};
  const name =
    [u.firstName, u.lastName].filter(Boolean).join(" ").trim() ||
    u.username ||
    "Member";
  return {
    id: u.id ?? null,
    name,
    username: u.username ?? null,
    avatarUrl: u.avatarUrl ?? null,
    headline: u.headline ?? "",
    role: m.role ?? "member",
    roleLabel: roleLabel(m.role),
    isApprovedPoster: m.isApprovedPoster ?? false,
    joinedAt: m.joinedAt ?? null,
  };
}

// ---- read ------------------------------------------------------------------

export const listRecommended = (client: ApiClient) =>
  client.get("/communities/recommended");
export const listMine = (client: ApiClient) => client.get("/communities/mine");
export const getCommunity = (client: ApiClient, id: string) =>
  client.get(`/communities/${id}`);

export const listMembers = (
  client: ApiClient,
  id: string,
  {
    role,
    cursor,
    limit,
  }: { role?: string; cursor?: string; limit?: number } = {},
) => {
  const q = new URLSearchParams();
  if (role) q.set("role", role);
  if (cursor) q.set("cursor", cursor);
  if (limit) q.set("limit", String(limit));
  const qs = q.toString();
  return client.get(`/communities/${id}/members${qs ? `?${qs}` : ""}`);
};

export const communityFeed = (
  client: ApiClient,
  id: string,
  { cursor }: { cursor?: string } = {},
) => {
  const q = new URLSearchParams();
  if (cursor) q.set("cursor", cursor);
  const qs = q.toString();
  return client.get(`/communities/${id}/feed${qs ? `?${qs}` : ""}`);
};

// ---- membership ----------------------------------------------------------

export const createCommunity = (
  client: ApiClient,
  body: Record<string, unknown>,
) => client.post("/communities", body);
export const joinCommunity = (client: ApiClient, id: string) =>
  client.post(`/communities/${id}/join`, {});
export const leaveCommunity = (
  client: ApiClient,
  id: string,
  reason?: string,
) => client.post(`/communities/${id}/leave`, reason ? { reason } : {});
export const reportCommunity = (
  client: ApiClient,
  id: string,
  reason: string,
  detail?: string,
) =>
  client.post(`/communities/${id}/report`, {
    reason,
    ...(detail ? { detail } : {}),
  });
export const sendInvites = (
  client: ApiClient,
  id: string,
  inviteeIds: string[],
) => client.post(`/communities/${id}/invites`, { inviteeIds });

// ---- admin / moderator / analyst --------------------------------------

export const updateCommunity = (
  client: ApiClient,
  id: string,
  body: Record<string, unknown>,
) => client.patch(`/communities/${id}`, body);
export const setGuidelines = (
  client: ApiClient,
  id: string,
  guidelines: string[],
) => client.put(`/communities/${id}/guidelines`, { guidelines });
export const setTags = (client: ApiClient, id: string, tags: string[]) =>
  client.put(`/communities/${id}/tags`, { tags });
export const setMemberRole = (
  client: ApiClient,
  id: string,
  userId: string,
  role: string,
) => client.patch(`/communities/${id}/members/${userId}/role`, { role });
export const removeMember = (client: ApiClient, id: string, userId: string) =>
  client.del(`/communities/${id}/members/${userId}`);
export const banMember = (
  client: ApiClient,
  id: string,
  userId: string,
  reason?: string,
) =>
  client.post(
    `/communities/${id}/members/${userId}/ban`,
    reason ? { reason } : {},
  );

export const listJoinRequests = (client: ApiClient, id: string) =>
  client.get(`/communities/${id}/join-requests`);
export const approveJoinRequest = (
  client: ApiClient,
  id: string,
  requestId: string,
) => client.post(`/communities/${id}/join-requests/${requestId}/approve`, {});
export const declineJoinRequest = (
  client: ApiClient,
  id: string,
  requestId: string,
) => client.post(`/communities/${id}/join-requests/${requestId}/decline`, {});

export const listReports = (
  client: ApiClient,
  id: string,
  {
    status,
    entityType,
    cursor,
    limit,
  }: {
    status?: string;
    entityType?: string;
    cursor?: string;
    limit?: number;
  } = {},
) => {
  const q = new URLSearchParams();
  if (status) q.set("status", status);
  if (entityType) q.set("entityType", entityType);
  if (cursor) q.set("cursor", cursor);
  if (limit) q.set("limit", String(limit));
  const qs = q.toString();
  return client.get(`/communities/${id}/reports${qs ? `?${qs}` : ""}`);
};
export const actionReport = (
  client: ApiClient,
  id: string,
  reportId: string,
  action: string,
) => client.post(`/communities/${id}/reports/${reportId}/action`, { action });

export const getAnalytics = (client: ApiClient, id: string, range = "30") =>
  client.get(`/communities/${id}/analytics?range=${range}`);

export const COMMUNITY_CATEGORIES = [
  "Design",
  "Tech",
  "Writing",
  "Career",
  "General",
  "Freelancing",
];

export const POSTING_ACCESS_OPTIONS = [
  { key: "everyone", label: "Everyone", hint: "Any member can post." },
  {
    key: "approved",
    label: "Approved Members",
    hint: "Only members you approve can post.",
  },
  {
    key: "admins",
    label: "Only Admins",
    hint: "Only you (and moderators) can post.",
  },
];

export const VISIBILITY_OPTIONS = [
  {
    key: "public",
    label: "Public",
    hint: "Anyone can find and join this community.",
  },
  { key: "private", label: "Private", hint: "People need to request to join." },
];
