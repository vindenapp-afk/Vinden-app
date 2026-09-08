/**
 * Home-feed response types + mapping from the API's card DTO (feed.service
 * buildPage) to the UI's HomePost shape used by HomePostCard.
 */
import type {
  HomePost,
  HomePostConnectionState,
  HomePostEvent,
} from '@/components/home/HomePostCard';
import { eventDateLabel, fmtTime } from '@/lib/events';

export type FeedMedia = { mediaId: string; ordinal: number; url: string | null };

/**
 * The event-card projection the API splices onto `post_type='event'` rows
 * (src/lib/events/event-card.helper.ts). Those posts carry NO content text and
 * no media — the card IS the content, so dropping this field renders a blank post.
 */
export type FeedEvent = {
  eventId: string;
  title: string;
  startAt: string;
  endAt: string;
  timezone: string;
  venue: string | null;
  priceType: string; // 'free' | 'paid'
  posterMediaId: string | null;
  status: string; // 'upcoming' | 'live' | 'past' | 'cancelled'
  isFull: boolean;
  attendeeCount: number;
  capacity: number | null;
  communityId: string | null;
};

export type FeedAuthor = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  headline: string | null;
  isVerified: boolean;
};

export type FeedItem = {
  id: string;
  postType: string;
  author: FeedAuthor;
  contentText: string | null;
  /** Blog/work headline — the API sends it for article + work cards. */
  title?: string | null;
  summary?: string | null;
  /** Non-null iff postType === 'event'. */
  event?: FeedEvent | null;
  media: FeedMedia[];
  counts: { like?: number; comment: number; repost: number; share: number; save: number };
  myReaction?: string | null;
  isReposted?: boolean;
  isSaved?: boolean;
  signals?: { fromConnection?: boolean; topicMatch?: boolean };
  /**
   * The viewer's connection edge to the author ('self' | 'none' | 'pending' |
   * 'accepted' | 'blocked'). Only 'none' can be acted on, so the card hides its
   * connect (+) button for everything else.
   */
  connectionState?: HomePostConnectionState;
  createdAt: string;
};

export type HomeFeedResponse = {
  items: FeedItem[];
  nextCursor?: string;
  isEmpty: boolean;
};

export function authorName(a: FeedAuthor): string {
  const full = [a.firstName, a.lastName].filter(Boolean).join(' ').trim();
  return full || a.username || 'Someone';
}

/** Compact relative time ("just now", "5m ago", "3d ago"). */
export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (secs < 60) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.round(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return new Date(iso).toLocaleDateString();
}

/** Event projection → the compact card HomePostCard renders in place of a body. */
function mapPostEvent(e: FeedEvent): HomePostEvent {
  return {
    id: e.eventId,
    title: e.title,
    whenLabel: eventDateLabel(e.startAt),
    timeLabel: `${fmtTime(e.startAt)} – ${fmtTime(e.endAt)}`,
    venue: e.venue ?? 'Online',
    isFree: e.priceType === 'free',
    status: e.status,
    isFull: e.isFull,
    attendeeCount: e.attendeeCount,
    capacity: e.capacity,
  };
}

export function mapFeedItem(item: FeedItem): HomePost {
  // imageUri: a real url renders the image; `undefined` = text-only card.
  const imageUris = item.media
    .map((m) => m.url)
    .filter((u): u is string => typeof u === 'string' && u.length > 0);
  const firstImage = imageUris[0] ?? undefined;
  return {
    id: item.id,
    postType: item.postType,
    title: item.title ?? undefined,
    summary: item.summary ?? undefined,
    event: item.event ? mapPostEvent(item.event) : undefined,
    authorId: item.author.id,
    authorUsername: item.author.username ?? undefined,
    author: {
      name: authorName(item.author),
      role: item.author.headline ?? '',
      avatarUri: item.author.avatarUrl ?? undefined,
    },
    fromConnection: item.signals?.fromConnection ?? false,
    // Falls back to the older signal when the payload predates connectionState.
    connectionState:
      item.connectionState ?? (item.signals?.fromConnection ? 'accepted' : 'none'),
    reposted: item.isReposted ?? false,
    timeAgo: timeAgo(item.createdAt),
    body: item.contentText ?? '',
    imageUri: firstImage,
    imageUris,
    likes: item.counts.like ?? 0,
    comments: item.counts.comment ?? 0,
    reposts: item.counts.repost ?? 0,
    myReaction: item.myReaction ?? null,
  };
}
