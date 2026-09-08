/**
 * Communities — list (recommended / mine), detail, feed, join / leave, create — wired to the
 * backend (src/modules/communities). Maps the API DTOs to the UI `Community` shape used by
 * CommunityCard / CommunityHeader.
 *
 * The API has no per-community accent colour (the design themes each card from its banner), so
 * we derive a stable accent from the id. Community icon/cover images aren't shown yet (the feed
 * returns a mediaId with no URL, and there's no public presign kind for community media).
 */
import { useCallback } from 'react';
import { useApiClient } from './api';
import type { HomeFeedResponse } from './feed';
import type { Community, CommunityAccent } from '@/components/community/CommunityCard';

export type ApiCommunityListItem = {
  id: string;
  name: string;
  description: string | null;
  visibility: 'public' | 'private';
  memberCount: number;
  profileMediaId: string | null;
  coverMediaId: string | null;
  profileUrl: string | null; // resolved server-side from profileMediaId
  coverUrl: string | null; // resolved server-side from coverMediaId
  isMember?: boolean; // recommended list
  role?: string; // mine list
};

export type ApiCommunityDetail = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  visibility: 'public' | 'private';
  memberCount: number;
  tags: string[];
  guidelines: { ordinal: number; text: string }[];
  myMembership: { role: string; status: string; isApprovedPoster: boolean } | null;
  joinRequestPending?: boolean;
  profileUrl?: string | null;
  coverUrl?: string | null; // absent on the redacted private-community card
  // Event gating — mirrors assertCanCreateCommunityEvent on the server, so the
  // Events tab can hide the create CTA rather than 403 on submit.
  eventsEnabled?: boolean;
  eventAccess?: 'everyone' | 'admins';
};

export type CreateCommunityBody = {
  name: string;
  description?: string;
  category?: string;
  visibility: 'public' | 'private';
  postingAccess?: 'everyone' | 'approved' | 'admins';
  eventsEnabled?: boolean;
  eventAccess?: 'everyone' | 'admins';
  discussionsEnabled?: boolean;
  discussionAccess?: 'everyone' | 'admins';
  tags?: string[];
  guidelines?: string[];
  profileMediaId?: string;
  coverMediaId?: string;
};

const ACCENTS: CommunityAccent[] = ['success', 'error', 'warning', 'accent'];

/** Stable accent from the community id, so cards stay colourful without real colour data. */
export function accentFor(id: string): CommunityAccent {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

/** 268700 → "268.7K", 1_200_000 → "1.2M". */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function mapListItem(c: ApiCommunityListItem): Community {
  const members = formatCount(c.memberCount);
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? '',
    accent: accentFor(c.id),
    members,
    tags: [],
    memberNames: [],
    joinLine: `${members} ${c.memberCount === 1 ? 'member' : 'members'}`,
    joined: c.isMember ?? c.role != null,
    profileUrl: c.profileUrl ?? null,
    coverUrl: c.coverUrl ?? null,
  };
}

export function mapDetail(d: ApiCommunityDetail): Community {
  const members = formatCount(d.memberCount);
  return {
    id: d.id,
    name: d.name,
    description: d.description ?? '',
    accent: accentFor(d.id),
    members,
    tags: d.tags ?? [],
    memberNames: [],
    joinLine: `${members} ${d.memberCount === 1 ? 'member' : 'members'}`,
    joined: d.myMembership?.status === 'active',
    profileUrl: d.profileUrl ?? null,
    coverUrl: d.coverUrl ?? null,
  };
}

export type UpdateCommunityBody = Partial<CreateCommunityBody>;

export type ApiJoinRequest = {
  userId: string;
  name: string | null;
  headline: string | null;
  avatarUrl: string | null;
  requestedAt: string;
};

export type ApiCommunityReport = {
  reportId: string;
  reason: string;
  status: string;
  createdAt: string;
  target: { type: 'post' | 'comment' | 'member'; id: string; preview: string | null };
  reporter: { userId: string; name: string | null } | null;
};

export type ApiCommunityAnalytics = {
  memberCount: number;
  membersJoined: number;
  membersLeft: number;
  postsCreated: number;
  commentsCreated?: number;
  eventsCreated: number;
  series?: { date: string; membersJoined: number; membersLeft: number; postsCreated: number }[];
};

export type CommunityRole = 'admin' | 'moderator' | 'analyst' | 'member';

export type ApiCommunityMember = {
  role: CommunityRole;
  isApprovedPoster: boolean;
  joinedAt: string;
  user: {
    id: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
    avatarUrl: string | null;
    headline: string | null;
  } | null;
};

/** Role → DS chip color for the roles/members lists. */
export function roleMeta(role: CommunityRole): { label: string; color: 'accent' | 'warning' | 'success' | 'neutral' } {
  switch (role) {
    case 'admin':
      return { label: 'Admin', color: 'accent' };
    case 'moderator':
      return { label: 'Moderator', color: 'warning' };
    case 'analyst':
      return { label: 'Analyst', color: 'success' };
    default:
      return { label: 'Member', color: 'neutral' };
  }
}

export function useCommunities() {
  const { get, post, patch, put, delete: del } = useApiClient();

  // ---- admin / moderator / analyst ----
  const updateCommunity = useCallback(
    (id: string, body: UpdateCommunityBody): Promise<unknown> => patch(`/communities/${id}`, body),
    [patch],
  );
  const setGuidelines = useCallback(
    (id: string, guidelines: string[]): Promise<unknown> => put(`/communities/${id}/guidelines`, { guidelines }),
    [put],
  );
  const setTags = useCallback(
    (id: string, tags: string[]): Promise<unknown> => put(`/communities/${id}/tags`, { tags }),
    [put],
  );
  const setMemberRole = useCallback(
    (id: string, userId: string, role: CommunityRole): Promise<unknown> => patch(`/communities/${id}/members/${userId}/role`, { role }),
    [patch],
  );
  const banMember = useCallback(
    (id: string, userId: string, reason?: string): Promise<unknown> => post(`/communities/${id}/members/${userId}/ban`, { reason }),
    [post],
  );
  const removeMember = useCallback(
    (id: string, userId: string): Promise<unknown> => del(`/communities/${id}/members/${userId}`),
    [del],
  );
  const listJoinRequests = useCallback(
    (id: string): Promise<{ items: ApiJoinRequest[] }> => get(`/communities/${id}/join-requests`),
    [get],
  );
  const approveJoin = useCallback(
    (id: string, requestId: string): Promise<unknown> => post(`/communities/${id}/join-requests/${requestId}/approve`, {}),
    [post],
  );
  const declineJoin = useCallback(
    (id: string, requestId: string): Promise<unknown> => post(`/communities/${id}/join-requests/${requestId}/decline`, {}),
    [post],
  );
  const listReports = useCallback(
    (id: string): Promise<{ items: ApiCommunityReport[] }> => get(`/communities/${id}/reports`),
    [get],
  );
  const actionReport = useCallback(
    (id: string, reportId: string, action: string): Promise<unknown> => post(`/communities/${id}/reports/${reportId}/action`, { action }),
    [post],
  );
  const getAnalytics = useCallback(
    (id: string, range: '7' | '30' | '90' | 'all'): Promise<ApiCommunityAnalytics> => get(`/communities/${id}/analytics?range=${range}`),
    [get],
  );
  const sendInvites = useCallback(
    (id: string, inviteeIds: string[]): Promise<unknown> => post(`/communities/${id}/invites`, { inviteeIds }),
    [post],
  );
  const listMembers = useCallback(
    (id: string, role?: CommunityRole, cursor?: string): Promise<{ members: ApiCommunityMember[]; nextCursor: string | null }> => {
      const q = new URLSearchParams();
      if (role) q.set('role', role);
      if (cursor) q.set('cursor', cursor);
      const qs = q.toString();
      return get(`/communities/${id}/members${qs ? `?${qs}` : ''}`);
    },
    [get],
  );

  const listRecommended = useCallback(
    (): Promise<{ communities: ApiCommunityListItem[] }> => get('/communities/recommended'),
    [get],
  );
  const listMine = useCallback(
    (): Promise<{ communities: ApiCommunityListItem[] }> => get('/communities/mine'),
    [get],
  );
  const getDetail = useCallback((id: string): Promise<ApiCommunityDetail> => get(`/communities/${id}`), [get]);
  const communityFeed = useCallback(
    (id: string): Promise<HomeFeedResponse> => get(`/communities/${id}/feed`),
    [get],
  );
  const join = useCallback(
    (id: string): Promise<{ status: 'joined' | 'requested' | 'already_member' }> => post(`/communities/${id}/join`),
    [post],
  );
  const leave = useCallback(
    (id: string, reason?: string): Promise<{ status: string }> => post(`/communities/${id}/leave`, reason ? { reason } : {}),
    [post],
  );
  // Member-facing "Report an Issue" (Figma) — endpoint owned by the backend team.
  const reportCommunity = useCallback(
    (id: string, reason: string, detail?: string): Promise<unknown> => post(`/communities/${id}/report`, { reason, ...(detail ? { detail } : {}) }),
    [post],
  );
  const create = useCallback(
    (body: CreateCommunityBody): Promise<{ communityId: string }> => post('/communities', body),
    [post],
  );

  return {
    listRecommended,
    listMine,
    getDetail,
    communityFeed,
    join,
    leave,
    reportCommunity,
    create,
    updateCommunity,
    setGuidelines,
    setTags,
    setMemberRole,
    banMember,
    removeMember,
    listJoinRequests,
    approveJoin,
    declineJoin,
    listReports,
    actionReport,
    getAnalytics,
    sendInvites,
    listMembers,
  };
}

/** Category chips offered on the community admin form (Figma: Design Circle admin). */
export const COMMUNITY_CATEGORIES = ['Design', 'Tech', 'Writing', 'Career', 'General', 'Freelancing'];

export const POSTING_ACCESS_OPTIONS: { key: 'everyone' | 'approved' | 'admins'; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'approved', label: 'Approved Members' },
  { key: 'admins', label: 'Only Admins' },
];
