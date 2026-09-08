/**
 * Unified search wired to GET /search (src/modules/search). `all` returns a bucket
 * per type; a specific type returns a paged list. Post results are bare FTS docs
 * (no author/counts/media), so they render as compact rows that open the post detail.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';
import type { SearchPerson } from '@/components/home/PersonCard';
import type { SearchEvent } from '@/components/home/EventCard';

export type SearchTab = 'all' | 'posts' | 'people' | 'communities' | 'events' | 'company' | 'job';

export type ApiPostResult = {
  entityType: string;
  entityId: string;
  title: string | null;
  body: string | null;
  authorId: string | null;
};
export type ApiPerson = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  headline: string | null;
  isVerified: boolean;
};
export type ApiCommunity = { id: string; name: string; description: string | null; memberCount: number };
/** `type=company` rows — logos come back as a media id, so cards fall back to initials. */
export type ApiCompanyResult = {
  id: string;
  name: string;
  tagline: string | null;
  logoMediaId: string | null;
  followerCount: number;
};
export type ApiJobResult = { id: string; roleTitle: string; companyId: string; companyName: string };
export type ApiEventResult = {
  id: string;
  title: string;
  startAt: string;
  venue?: string | null;
  attendeeCount?: number;
};

export type SearchAllResponse = {
  type: 'all';
  posts: ApiPostResult[];
  people: ApiPerson[];
  communities: ApiCommunity[];
  events: ApiEventResult[];
};
export type SearchPagedResponse = { type: string; results: unknown[]; nextCursor?: string };
export type RecentResponse = { recent: { query: string; createdAt: string }[] };

export function useSearch() {
  const { get, delete: del } = useApiClient();
  const search = useCallback(
    (q: string, type: SearchTab): Promise<SearchAllResponse | SearchPagedResponse> =>
      get(`/search?q=${encodeURIComponent(q)}&type=${type}`),
    [get],
  );
  const recent = useCallback((): Promise<RecentResponse> => get('/search/recent'), [get]);
  const clearRecent = useCallback((): Promise<unknown> => del('/search/recent'), [del]);
  return { search, recent, clearRecent };
}

// ---- formatters ----------------------------------------------------------

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

function eventDateLabel(startAt: string): string {
  const d = new Date(startAt);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// ---- mappers -------------------------------------------------------------

function personName(a: ApiPerson): string {
  const full = [a.firstName, a.lastName].filter(Boolean).join(' ').trim();
  return full || a.username || 'Someone';
}

export function mapPerson(a: ApiPerson): SearchPerson {
  return {
    id: a.id,
    username: a.username ?? undefined,
    name: personName(a),
    avatarUri: a.avatarUrl ?? undefined,
    verified: a.isVerified,
    headline: a.headline ?? '',
    stackNames: [],
    stat: a.username ? `@${a.username}` : '',
  };
}

export function mapCommunity(c: ApiCommunity): SearchPerson {
  return {
    id: c.id,
    name: c.name,
    headline: c.description ?? '',
    stackNames: [],
    stat: `${compact(c.memberCount ?? 0)} member${c.memberCount === 1 ? '' : 's'}`,
  };
}

export function mapCompany(c: ApiCompanyResult): SearchPerson {
  return {
    id: c.id,
    name: c.name,
    headline: c.tagline ?? '',
    stackNames: [],
    stat: `${compact(c.followerCount ?? 0)} follower${c.followerCount === 1 ? '' : 's'}`,
  };
}

export function mapEvent(e: ApiEventResult): SearchEvent {
  return {
    id: e.id,
    dateLabel: eventDateLabel(e.startAt),
    title: e.title,
    org: e.venue ?? '',
    attendeeNames: [],
    attendeeCount: compact(e.attendeeCount ?? 0),
  };
}
