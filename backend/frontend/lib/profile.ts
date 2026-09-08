/**
 * Profile — a user's public profile (own + others) wired to src/modules/profile.
 *   GET   /profiles/:username                      → { user, connectionState, vouchedSkills }
 *   GET   /profiles/:username/timeline-activities  → { activities_log, nextCursor }
 *   GET   /profiles/:username/posts                → { items, nextCursor, isEmpty } (feed shape)
 *   PATCH /profiles/me                             → update headline/about/location/…
 *   POST/DELETE /profiles/me/experiences|educations|skills|social-links
 *
 * avatarUrl and coverImageUrl are resolved URLs (not media ids), so images render
 * directly. Connect/Message actions key off `connectionState`.
 */
import { useCallback, useMemo } from 'react';
import { useApiClient } from './api';

export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship' | 'freelance';
export const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
  freelance: 'Freelance',
};

export type ApiExperience = {
  id: string;
  jobTitle: string;
  company: string | null;
  employmentType: EmploymentType | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  location: string | null;
  description: string | null;
};
export type ApiEducation = {
  id: string;
  institution: string;
  degree: string | null;
  course: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
};
export type ApiSkillRow = { skill: string };
export type ApiSocialLink = { platform: string; url: string };
export type ConnectionState = 'none' | 'pending' | 'accepted' | 'blocked';
export type VouchedSkill = { skill: string; vouchCount: number; voucherCount: number };

export type ApiProfileUser = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  coverImageUrl: string | null;
  headline: string | null;
  pronouns?: string | null;
  location: string | null;
  aboutMe: string | null;
  isVerified: boolean;
  connectionCount: number;
  experiences: ApiExperience[];
  educations: ApiEducation[];
  skills: ApiSkillRow[];
  socialLinks: ApiSocialLink[];
};

export type ApiProfile = {
  user: ApiProfileUser;
  connectionState: ConnectionState;
  vouchedSkills: VouchedSkill[];
};

export type ApiActivity = {
  id: string;
  activityType: string; // domain event type, e.g. "post.created"
  entityType: string; // e.g. "Post", "Portfolio", "Event"
  entityId: string;
  createdAt: string;
};

export type UpdateProfileBody = {
  headline?: string;
  pronouns?: string;
  location?: string;
  aboutMe?: string;
  coverImageUrl?: string;
  avatarMediaId?: string;
  avatarUrl?: string;
};
export type ExperienceBody = {
  jobTitle: string;
  company?: string;
  employmentType?: EmploymentType;
  startDate?: string; // ISO datetime
  endDate?: string;
  isCurrent?: boolean;
  location?: string;
  workMode?: 'onsite' | 'hybrid' | 'remote';
  description?: string;
};
export type EducationBody = {
  institution: string;
  degree?: string;
  course?: string;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
  description?: string;
};

// ---- formatting ------------------------------------------------------------
export function fullName(u: { firstName: string | null; lastName: string | null; username: string | null }): string {
  const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
  return full || u.username || 'Someone';
}

function year(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/** "Jan 2022 – Present" / "2019 – 2023". */
export function dateRange(startDate: string | null, endDate: string | null, isCurrent: boolean): string {
  const s = year(startDate);
  const e = isCurrent ? 'Present' : year(endDate);
  if (!s && !e) return '';
  return [s, e].filter(Boolean).join(' – ');
}

/** Compact number: 1200 → "1.2K". */
export function compactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

/** A friendly one-liner for an activity-log row, phrased about `who`. */
export function activitySentence(a: ApiActivity, who: string): string {
  const t = a.activityType.toLowerCase();
  const verbMap: { test: RegExp; text: string }[] = [
    { test: /post\.(created|published)/, text: `${who} shared a post` },
    { test: /post\.reacted|reaction/, text: `${who} reacted to a post` },
    { test: /comment/, text: `${who} commented on a post` },
    { test: /connection\.(accepted|created)/, text: `${who} made a new connection` },
    { test: /work|portfolio/, text: `${who} updated their work` },
    { test: /vouch/, text: `${who} was vouched for a skill` },
    { test: /event\.(rsvp|created|published)/, text: `${who} is going to an event` },
    { test: /community\.(joined|created)/, text: `${who} joined a community` },
  ];
  return verbMap.find((v) => v.test.test(t))?.text ?? `${who} had activity`;
}

/** Deep-link target for an activity/entity, mirroring the notifications mapping. */
export function entityRoute(entityType: string, entityId: string) {
  switch (entityType.toLowerCase()) {
    case 'post':
    case 'comment':
      return { pathname: '/post/[id]' as const, params: { id: entityId } };
    case 'event':
      return { pathname: '/event/[id]' as const, params: { id: entityId } };
    case 'community':
      return { pathname: '/community/[id]' as const, params: { id: entityId } };
    case 'portfolio':
    case 'work':
      return { pathname: '/work/[id]' as const, params: { id: entityId } };
    default:
      return null;
  }
}

export function useProfile() {
  const { get, patch, post, delete: del } = useApiClient();

  const me = useCallback(async (): Promise<{ id: string | null; username: string | null }> => {
    const res = (await get('/auth/me')) as { user?: { id?: string; username?: string | null } };
    return { id: res.user?.id ?? null, username: res.user?.username ?? null };
  }, [get]);

  const getProfile = useCallback((username: string): Promise<ApiProfile> => get(`/profiles/${username}`), [get]);

  const timeline = useCallback(
    (username: string, cursor?: string): Promise<{ activities_log: ApiActivity[]; nextCursor?: string }> =>
      get(`/profiles/${username}/timeline-activities${cursor ? `?cursor=${cursor}` : ''}`),
    [get],
  );

  const posts = useCallback(
    (username: string, cursor?: string): Promise<{ items: any[]; nextCursor?: string; isEmpty?: boolean }> => {
      const q = new URLSearchParams();
      if (cursor) q.set('cursor', cursor);
      const qs = q.toString();
      return get(`/profiles/${username}/posts${qs ? `?${qs}` : ''}`);
    },
    [get],
  );

  const updateProfile = useCallback((body: UpdateProfileBody): Promise<unknown> => patch('/profiles/me', body), [patch]);

  const addExperience = useCallback((body: ExperienceBody): Promise<unknown> => post('/profiles/me/experiences', body), [post]);
  const deleteExperience = useCallback((id: string): Promise<unknown> => del(`/profiles/me/experiences/${id}`), [del]);
  const addEducation = useCallback((body: EducationBody): Promise<unknown> => post('/profiles/me/educations', body), [post]);
  const deleteEducation = useCallback((id: string): Promise<unknown> => del(`/profiles/me/educations/${id}`), [del]);
  const addSkill = useCallback((skill: string): Promise<unknown> => post('/profiles/me/skills', { skill }), [post]);
  const deleteSkill = useCallback((skill: string): Promise<unknown> => del(`/profiles/me/skills/${encodeURIComponent(skill)}`), [del]);
  const addSocialLink = useCallback(
    (platform: string, url: string): Promise<unknown> => post('/profiles/me/social-links', { platform, url }),
    [post],
  );
  const deleteSocialLink = useCallback(
    (platform: string): Promise<unknown> => del(`/profiles/me/social-links/${encodeURIComponent(platform)}`),
    [del],
  );

  // Memoized: callers that hold the whole object (`const p = useProfile()`) and put
  // it in a dependency array would otherwise re-run that effect on every render —
  // an unbounded refetch loop that burns the per-user rate limit.
  return useMemo(
    () => ({
      me,
      getProfile,
      timeline,
      posts,
      updateProfile,
      addExperience,
      deleteExperience,
      addEducation,
      deleteEducation,
      addSkill,
      deleteSkill,
      addSocialLink,
      deleteSocialLink,
    }),
    [
      me,
      getProfile,
      timeline,
      posts,
      updateProfile,
      addExperience,
      deleteExperience,
      addEducation,
      deleteEducation,
      addSkill,
      deleteSkill,
      addSocialLink,
      deleteSocialLink,
    ],
  );
}
