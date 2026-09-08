/**
 * HomePostCard — a feed post (Figma 3926:92190). Header (avatar + name + role + time +
 * follow + more), body with "Read more", optional image, and a reactions row
 * (like / comment counts + repost). DS-composed. Images/avatars are placeholders.
 *
 * Interactions:
 *  - Connection (Figma 4035:848): the follow (+) button toggles to a connected (check) state.
 *    It is only rendered when there is something to request — an author the viewer already
 *    connects with (or has a pending request to, or is themselves) shows no button at all.
 *  - Reaction (Figma 4035:1354): tap the heart to like; long-press to open a reaction picker
 *    (Love / Happy / Neutral / Excited / Sad / Shocked). The chosen reaction replaces the heart.
 *
 * Deviations: avatar uses DS lg (56) vs Figma 64; body is DS `body` (16) vs Figma 14;
 * repost uses the DS `share` glyph (no repost icon in the set). Reactions are emoji (no
 * bespoke reaction asset pack in the DS).
 */
import React, { useState } from 'react';
import { Image, Linking, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Box, Text, Button, Icon, IconButton } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';

// The Figma post shows the post's URL as a distinct accent "link chip" (🔗 domain.tld).
// The API has no dedicated link field, so we surface the first URL found in the body.
const LINK_RE =
  /((?:https?:\/\/)?(?:[\w-]+\.)+(?:com|org|net|ai|io|dev|app|co|xyz|so|me|in|tech|design|studio|blog|news|gg|to)(?:\/[^\s]*)?)/i;
function firstLink(body: string): string | null {
  const m = body.match(LINK_RE);
  return m ? m[0] : null;
}
function linkLabel(u: string): string {
  return u.replace(/^https?:\/\//, '').replace(/\/$/, '');
}
function openLink(u: string): void {
  Linking.openURL(/^https?:\/\//.test(u) ? u : `https://${u}`).catch(() => {});
}

/**
 * The event a `postType: 'event'` card projects. Event posts carry no body text
 * and no media — without this block the card renders blank.
 */
export type HomePostEvent = {
  id: string;
  title: string;
  whenLabel: string; // "Wed, 29 Oct · 6:30 PM"
  timeLabel: string; // "6:30 PM – 8:00 PM"
  venue: string;
  isFree: boolean;
  status: string; // 'upcoming' | 'live' | 'past' | 'cancelled'
  isFull: boolean;
  attendeeCount: number;
  capacity: number | null;
};

export type HomePost = {
  id: string;
  postType?: string; // 'text' | 'media' | 'article' | 'work' | 'event' | 'job'
  authorId?: string; // the author's user id (for connect); absent on mock data
  authorUsername?: string; // opens the author's profile; absent on mock data
  author: { name: string; role: string; avatarUri?: string };
  timeAgo: string;
  body: string;
  title?: string; // article/work headline
  summary?: string;
  event?: HomePostEvent; // set iff postType === 'event'
  imageUri?: string | null; // null → has image (placeholder); undefined → text-only
  imageUris?: string[]; // real posts: all attached image urls (preferred over imageUri)
  likes: number;
  comments: number;
  reposts: number;
  myReaction?: string | null; // the viewer's current reaction (API enum), if any
  reposted?: boolean; // viewer has reposted
  fromConnection?: boolean; // viewer is already connected to the author
  /**
   * The viewer's edge to the author. Anything other than 'none' means there is
   * nothing to request, so the connect (+) button is not rendered at all:
   * 'self' = the viewer's own post, 'pending' = a request is already in flight
   * (a second one is a 409), 'accepted' = already connected, 'blocked' = blocked.
   */
  connectionState?: HomePostConnectionState;
};

export type HomePostConnectionState = 'self' | 'none' | 'pending' | 'accepted' | 'blocked';

// Reaction keys are the API's reaction enum (src/modules/content/schemas/post.schema).
const REACTIONS: { key: string; emoji: string; label: string }[] = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'celebrate', emoji: '🎉', label: 'Celebrate' },
  { key: 'support', emoji: '🤝', label: 'Support' },
  { key: 'love', emoji: '❤️', label: 'Love' },
  { key: 'insightful', emoji: '💡', label: 'Insightful' },
  { key: 'funny', emoji: '😄', label: 'Funny' },
];

function ReactionPicker({ onSelect }: { onSelect: (key: string) => void }) {
  return (
    <Box
      position="absolute"
      flexDirection="row"
      alignItems="center"
      gap={2}
      backgroundColor="panelSolid"
      borderWidth={1}
      borderColor="border"
      borderRadius="full"
      paddingHorizontal={3}
      paddingVertical={2}
      style={{
        bottom: 28,
        left: -4,
        shadowColor: '#000',
        shadowOpacity: 0.15,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 8,
        zIndex: 10,
      }}
    >
      {REACTIONS.map((r) => (
        <Pressable
          key={r.key}
          onPress={() => onSelect(r.key)}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={r.label}
        >
          <Text style={{ fontSize: 24 }}>{r.emoji}</Text>
        </Pressable>
      ))}
    </Box>
  );
}

/**
 * The in-feed event card. An event post is a projection of the event row: no
 * body, no media — so this block carries the whole payload (when / where / how
 * many going) and opens the event detail, where RSVP actually happens.
 */
function EventBlock({ event }: { event: HomePostEvent }) {
  const isLive = event.status === 'live';
  const isCancelled = event.status === 'cancelled';
  const isPast = event.status === 'past';
  const open = () => router.push({ pathname: '/event/[id]', params: { id: event.id } });

  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`Event: ${event.title}`}>
      <Box
        backgroundColor="accentSubtle"
        borderWidth={1}
        borderColor="border"
        borderRadius={4}
        padding={4}
        gap={3}
        style={{ opacity: isPast || isCancelled ? 0.72 : 1 }}
      >
        {/* When + status */}
        <Box flexDirection="row" alignItems="center" gap={2}>
          <Icon name="calendar" size="sm" color="accent" />
          <Text variant="label" color="accent" style={{ flex: 1 }} numberOfLines={1}>
            {event.whenLabel}
          </Text>
          {isLive ? (
            <Box backgroundColor="panelSolid" borderRadius="full" paddingHorizontal={2} paddingVertical={1}>
              <Text variant="caption" color="dangerText">● LIVE</Text>
            </Box>
          ) : null}
          {isCancelled ? (
            <Box backgroundColor="panelSolid" borderRadius="full" paddingHorizontal={2} paddingVertical={1}>
              <Text variant="caption" color="dangerText">Cancelled</Text>
            </Box>
          ) : (
            <Box backgroundColor="panelSolid" borderRadius="full" paddingHorizontal={2} paddingVertical={1}>
              <Text variant="caption" color="text">{event.isFree ? 'Free' : 'Paid'}</Text>
            </Box>
          )}
        </Box>

        {/* Title + where */}
        <Box gap={1}>
          <Text variant="title" numberOfLines={2}>{event.title}</Text>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Icon name="location" size="sm" color="textMuted" />
            <Text variant="label" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>
              {event.venue}
            </Text>
            <Text variant="label" color="textMuted" numberOfLines={1}>
              {event.timeLabel}
            </Text>
          </Box>
        </Box>

        {/* Attendance + CTA */}
        <Box flexDirection="row" alignItems="center" gap={3}>
          <Box flexDirection="row" alignItems="center" gap={1} flex={1}>
            <Icon name="user" size="sm" color="textMuted" />
            <Text variant="label" color="textMuted" numberOfLines={1}>
              {event.attendeeCount > 0 ? `${event.attendeeCount} going` : 'Be the first'}
              {event.capacity != null ? ` · ${event.capacity} seats` : ''}
            </Text>
          </Box>
          <Button
            variant={isPast || isCancelled ? 'soft' : 'solid'}
            color={isPast || isCancelled ? 'neutral' : 'accent'}
            size={1}
            onPress={open}
          >
            {isCancelled ? 'View' : isPast ? 'View' : event.isFull ? 'Full' : 'RSVP'}
          </Button>
        </Box>
      </Box>
    </Pressable>
  );
}

export function HomePostCard({
  post,
  detail = false,
  onPress,
  onReact,
  onComment,
  onRepost,
  onFollow,
  onMore,
}: {
  post: HomePost;
  /** Full View (post detail): body is never truncated and the card has no divider. */
  detail?: boolean;
  onPress?: () => void;
  /** Called with the new reaction key (API enum) or null to remove it. */
  onReact?: (reaction: string | null) => void;
  onComment?: () => void;
  onRepost?: () => void;
  /** May return a promise — a rejection reverts the optimistic connected state. */
  onFollow?: () => void | Promise<unknown>;
  onMore?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  // Server truth about the viewer↔author edge. Older payloads (and mock data)
  // only carry `fromConnection`, so fall back to it.
  const edge: HomePostConnectionState =
    post.connectionState ?? (post.fromConnection ? 'accepted' : 'none');
  // Set when the viewer taps + on this card (this session only).
  const [connected, setConnected] = useState(false);
  // Only an author with no existing edge can be connected to — everyone else
  // gets no button at all. `connected` keeps this card's confirming check
  // visible after a tap, even once the screen has flipped the edge to
  // 'pending' on every card by that author.
  const canConnect = edge === 'none';
  const showConnect = canConnect || connected;
  const [reaction, setReaction] = useState<string | null>(post.myReaction ?? null);
  const [likeCount, setLikeCount] = useState(post.likes);
  const [reposted, setReposted] = useState(post.reposted ?? false);
  const [repostCount, setRepostCount] = useState(post.reposts);
  const [showPicker, setShowPicker] = useState(false);
  const hasImage = post.imageUri !== undefined;
  const showFull = detail || expanded;
  const link = firstLink(post.body);

  const liked = reaction !== null;
  const reactionEmoji = REACTIONS.find((r) => r.key === reaction)?.emoji;

  // Optimistic: update the visible count/state now, fire the API via onReact.
  const applyReaction = (next: string | null) => {
    if (reaction === null && next !== null) setLikeCount((c) => c + 1);
    else if (reaction !== null && next === null) setLikeCount((c) => c - 1);
    setReaction(next);
    onReact?.(next);
  };
  const toggleLike = () => {
    if (showPicker) {
      setShowPicker(false);
      return;
    }
    applyReaction(liked ? null : 'like');
  };
  const pickReaction = (key: string) => {
    setShowPicker(false);
    applyReaction(key);
  };
  // One-way: tapping sends a connection request. Optimistic — if the call
  // rejects we put the + back rather than leaving a check that lied.
  const toggleFollow = () => {
    if (connected) return;
    setConnected(true);
    const res = onFollow?.();
    if (res && typeof (res as Promise<unknown>).then === 'function') {
      (res as Promise<unknown>).catch(() => setConnected(false));
    }
  };
  const openAuthor = () => {
    if (!post.authorUsername) return;
    router.push({ pathname: '/profile/[username]', params: { username: post.authorUsername } });
  };
  const toggleRepost = () => {
    const next = !reposted;
    setReposted(next);
    setRepostCount((c) => c + (next ? 1 : -1));
    onRepost?.();
  };

  return (
    <Box
      backgroundColor="bg"
      borderBottomWidth={detail ? 0 : 1}
      borderColor="border"
      padding={4}
      gap={4}
    >
      {/* Outside-tap catcher to dismiss the reaction picker (sits below the reactions row) */}
      {showPicker ? (
        <Pressable
          onPress={() => setShowPicker(false)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss reactions"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10 }}
        />
      ) : null}

      {/* Header — avatar + name open the author's profile when we know their username */}
      <Box flexDirection="row" alignItems="flex-start" gap={3}>
        <Pressable
          onPress={openAuthor}
          disabled={!post.authorUsername}
          accessibilityRole={post.authorUsername ? 'button' : undefined}
          accessibilityLabel={post.authorUsername ? `View ${post.author.name}'s profile` : undefined}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}
        >
          <CircleAvatar size={64} name={post.author.name} uri={post.author.avatarUri} online />
          <Box flex={1}>
            <Text variant="bodyStrong">{post.author.name}</Text>
            <Text variant="caption" color="textMuted">
              {post.author.role}
            </Text>
            <Text variant="caption" color="textMuted">
              {post.timeAgo}
            </Text>
          </Box>
        </Pressable>
        {showConnect ? (
          <IconButton
            name={connected ? 'check' : 'plus'}
            accessibilityLabel={connected ? 'Request sent' : 'Follow'}
            variant="soft"
            color={connected ? 'success' : 'accent'}
            size={2}
            onPress={toggleFollow}
          />
        ) : null}
        {!detail ? (
          <IconButton
            name="more"
            accessibilityLabel="More options"
            variant="soft"
            color="neutral"
            size={2}
            onPress={onMore}
          />
        ) : null}
      </Box>

      {/* Body — event/job cards carry no text, so skip the slot entirely */}
      {post.title || post.body ? (
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
        >
          <Box gap={1}>
            {post.title ? (
              <Text variant="bodyStrong" numberOfLines={2}>
                {post.title}
              </Text>
            ) : null}
            {post.body ? (
              <Text
                variant="body"
                numberOfLines={showFull ? undefined : 3}
                style={{ fontSize: 14, lineHeight: 20 }}
              >
                {post.body}
              </Text>
            ) : null}
            {!showFull && post.body.length > 140 ? (
              <Pressable onPress={() => setExpanded(true)} hitSlop={6} accessibilityRole="button">
                <Box flexDirection="row" alignItems="center" gap={1} alignSelf="flex-end">
                  <Text variant="label">Read more</Text>
                  <Icon name="chevronDown" size="sm" color="text" />
                </Box>
              </Pressable>
            ) : null}
          </Box>
        </Pressable>
      ) : null}

      {/* Event projection (postType='event') — the card IS the content */}
      {post.event ? <EventBlock event={post.event} /> : null}

      {/* Link chip (🔗 domain) — the post's URL surfaced from the body, per Figma */}
      {link ? (
        <Pressable onPress={() => openLink(link)} hitSlop={4} accessibilityRole="link" accessibilityLabel={linkLabel(link)}>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Icon name="link" size="sm" color="accent" />
            <Text variant="label" color="accent" numberOfLines={1}>
              {linkLabel(link)}
            </Text>
          </Box>
        </Pressable>
      ) : null}

      {/* Media */}
      {post.imageUris && post.imageUris.length > 0 ? (
        post.imageUris.length === 1 ? (
          <Box
            width="100%"
            borderRadius={4}
            borderWidth={1}
            borderColor="border"
            backgroundColor="surfaceActive"
            overflow="hidden"
            style={{ aspectRatio: 232 / 156 }}
          >
            <Image
              source={{ uri: post.imageUris[0] }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          </Box>
        ) : (
          // removeClippedSubviews={false}: a horizontal scroller nested inside the
          // feed's vertical FlatList rows. Android's native default is `true`, and
          // under Fabric that re-inserts an already-parented view — the crash
          // "The specified child already has a parent".
          <ScrollView horizontal removeClippedSubviews={false} showsHorizontalScrollIndicator={false}>
            {post.imageUris.map((uri, i) => (
              <Box
                key={`${uri}-${i}`}
                borderRadius={4}
                borderWidth={1}
                borderColor="border"
                backgroundColor="surfaceActive"
                overflow="hidden"
                style={{ width: 240, height: 160, marginRight: 8 }}
              >
                <Image
                  source={{ uri }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              </Box>
            ))}
          </ScrollView>
        )
      ) : hasImage ? (
        // Mock/legacy single-image path (imageUri null → placeholder, string → image)
        <Box
          width="100%"
          borderRadius={4}
          borderWidth={1}
          borderColor="border"
          backgroundColor="surfaceActive"
          overflow="hidden"
          style={{ aspectRatio: 232 / 156 }}
        >
          {post.imageUri ? (
            <Image
              source={{ uri: post.imageUri }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          ) : null}
        </Box>
      ) : null}

      {/* Reactions */}
      <Box
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        style={{ zIndex: 20 }}
      >
        <Box flexDirection="row" alignItems="center" gap={3}>
          {/* Like / reaction control */}
          <Box>
            {showPicker ? <ReactionPicker onSelect={pickReaction} /> : null}
            <Pressable
              onPress={toggleLike}
              onLongPress={() => setShowPicker(true)}
              delayLongPress={220}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={liked ? `Reacted, ${likeCount}` : `Like, ${likeCount}`}
            >
              <Box flexDirection="row" alignItems="center" gap={1.5}>
                {reactionEmoji ? (
                  <Text style={{ fontSize: 22 }}>{reactionEmoji}</Text>
                ) : (
                  <Icon name="heart" size="lg" color="textMuted" />
                )}
                <Text variant="label" color={liked ? 'accent' : 'text'}>
                  {String(likeCount)}
                </Text>
              </Box>
            </Pressable>
          </Box>
          {/* Comments */}
          <Pressable
            onPress={onComment}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Comment, ${post.comments}`}
          >
            <Box flexDirection="row" alignItems="center" gap={1.5}>
              <Icon name="comment" size="lg" color="textMuted" />
              <Text variant="label">{String(post.comments)}</Text>
            </Box>
          </Pressable>
        </Box>
        <Pressable
          onPress={toggleRepost}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={reposted ? `Reposted, ${repostCount}` : `Repost, ${repostCount}`}
        >
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Text variant="label" color={reposted ? 'accent' : 'text'}>
              {String(repostCount)}
            </Text>
            <Icon name="share" size="lg" color={reposted ? 'accent' : 'textMuted'} />
          </Box>
        </Pressable>
      </Box>
    </Box>
  );
}

export default HomePostCard;
