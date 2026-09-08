/**
 * Community detail. Figma "Community" (4395:12531).
 * Top bar (back + name + more) + CommunityHeader + tab content:
 *   Feed   → GET /communities/:id/feed (real posts, full engagement like the Home feed)
 *   Events → GET /events?communityId=… (real); the FAB creates an event here, a post elsewhere
 *   About  → description / category / tags / guidelines / member count from GET /communities/:id
 * Join/leave hit the real endpoints. Live backend + signed-in session required.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Share, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { HomePostCard, type HomePost } from '@/components/home/HomePostCard';
import { EventCard } from '@/components/home/EventCard';
import { CommunityHeader, type CommunityTab } from '@/components/community/CommunityHeader';
import type { Community } from '@/components/community/CommunityCard';
import { useCommunities, mapDetail, type ApiCommunityDetail } from '@/lib/communities';
import { ReasonSheet } from '@/components/community/ReasonSheet';

const LEAVE_REASONS = ['Not relevant anymore', 'Too many notifications', 'Not active enough', 'Found a better community', 'Other'];
const REPORT_ISSUES = ['Spam or scams', 'Harassment or hate', 'Inappropriate content', 'Misinformation or misleading', 'Other'];
import { mapFeedItem } from '@/lib/feed';
import { useMessages } from '@/lib/messages';
import { useEngagement, type ApiReaction } from '@/lib/engagement';
import { useConnections } from '@/lib/connections';
import {
  useEvents,
  canCreateCommunityEvent,
  eventDateLabel,
  type ApiEventCard,
} from '@/lib/events';

export default function CommunityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cid = String(id);
  const theme = useTheme<Theme>();
  const { getDetail, communityFeed, join, leave, reportCommunity } = useCommunities();
  const { react, unreact, toggleRepost } = useEngagement();
  const { communityConversation } = useMessages();
  const { connect } = useConnections();
  const { listByCommunity, attend, toggleSave } = useEvents();

  const [community, setCommunity] = useState<Community | null>(null);
  const [detail, setDetail] = useState<ApiCommunityDetail | null>(null);
  const [joined, setJoined] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [posts, setPosts] = useState<HomePost[]>([]);
  const [events, setEvents] = useState<ApiEventCard[]>([]);
  const [tab, setTab] = useState<CommunityTab>('Feed');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(true);

  const canCreateEvent = detail ? canCreateCommunityEvent(detail) : false;

  const soon = (what: string) => Alert.alert(what, 'Coming soon.');
  const oops = (e: any) => Alert.alert('Something went wrong', e?.message ?? 'Please try again.');

  const loadDetail = useCallback(async () => {
    try {
      setError(null);
      const d = await getDetail(cid);
      setDetail(d);
      setCommunity(mapDetail(d));
      setJoined(d.myMembership?.status === 'active');
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this community.');
    } finally {
      setLoading(false);
    }
  }, [getDetail, cid]);

  const loadFeed = useCallback(async () => {
    try {
      const res = await communityFeed(cid);
      setPosts(res.items.map(mapFeedItem));
    } catch {
      setPosts([]);
    } finally {
      setFeedLoading(false);
    }
  }, [communityFeed, cid]);

  const loadEvents = useCallback(async () => {
    try {
      const res = await listByCommunity(cid);
      setEvents(res.items);
    } catch {
      setEvents([]);
    } finally {
      setEventsLoading(false);
    }
  }, [listByCommunity, cid]);

  // Refetch on focus so a post or event created from here shows up on return.
  useFocusEffect(
    useCallback(() => {
      loadDetail();
      loadFeed();
      loadEvents();
    }, [loadDetail, loadFeed, loadEvents]),
  );

  const toggleJoin = useCallback(() => {
    const next = !joined;
    setJoined(next);
    const p = next ? join(cid) : leave(cid);
    p.then(() => loadDetail()).catch((e: any) => {
      setJoined(!next);
      oops(e);
    });
  }, [joined, join, leave, cid, loadDetail]);

  /** Leave with a reason (Figma sheet). Optimistic, reverts on failure. */
  const confirmLeave = useCallback(
    async (reason: string) => {
      setJoined(false);
      try {
        await leave(cid, reason);
        setLeaveOpen(false);
        loadDetail();
      } catch (e: any) {
        setJoined(true);
        oops(e);
      }
    },
    [leave, cid, loadDetail],
  );

  /** Resolve (or create) the community conversation, then open the thread. */
  const openChat = useCallback(async () => {
    try {
      const res = await communityConversation(cid);
      const conversationId = res.conversation?.id ?? res.conversationId;
      if (!conversationId) throw new Error('No conversation for this community.');
      router.push({
        pathname: '/messages/[id]',
        params: { id: conversationId, title: community?.name ?? 'Community', type: 'community' },
      });
    } catch (e: any) {
      Alert.alert('Chat unavailable', e?.message ?? 'Discussions may be disabled for this community.');
    }
  }, [communityConversation, cid, community]);

  const openMenu = useCallback(() => {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      {
        text: 'Share',
        onPress: () => {
          Share.share({ message: `Check out the ${community?.name ?? 'community'} community on Hatch` }).catch(() => {});
        },
      },
    ];
    // Admins & moderators get the management console (edit · moderation · analytics).
    const role = detail?.myMembership?.role;
    if (role === 'admin' || role === 'moderator') {
      buttons.push({ text: 'Manage community', onPress: () => router.push({ pathname: '/community/manage', params: { id } }) });
      buttons.push({ text: 'Invite members', onPress: () => router.push({ pathname: '/community/invite', params: { id } }) });
    }
    // The community's group chat — members only, created on first open.
    if (joined) buttons.push({ text: 'Open chat', onPress: openChat });
    if (joined) buttons.push({ text: 'Leave community', style: 'destructive', onPress: () => setLeaveOpen(true) });
    buttons.push({ text: 'Report an issue', onPress: () => setReportOpen(true) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(community?.name ?? 'Community', undefined, buttons);
  }, [community, joined, toggleJoin, openChat, detail, id]);

  const onReact = useCallback(
    (postId: string) => (reaction: string | null) => {
      const p = reaction ? react(postId, reaction as ApiReaction) : unreact(postId);
      p.catch(oops);
    },
    [react, unreact],
  );
  const onRepost = useCallback((postId: string) => toggleRepost(postId).catch(oops), [toggleRepost]);
  // Success flips every card by that author to 'pending' so no second (409)
  // request is offered; the returned promise lets the card revert on failure.
  const onFollow = useCallback(
    (authorId?: string) => {
      if (!authorId) return Promise.resolve();
      return connect(authorId)
        .then((res) => {
          setPosts((prev) =>
            prev.map((p) =>
              p.authorId === authorId ? { ...p, connectionState: 'pending' as const } : p,
            ),
          );
          return res;
        })
        .catch((e: any) => {
          oops(e);
          throw e;
        });
    },
    [connect],
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={2}
          paddingVertical={1}
          borderBottomWidth={1}
          borderColor="border"
        >
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1}>{community?.name ?? 'Community'}</Text>
          <IconButton name="more" accessibilityLabel="Community options" variant="ghost" color="neutral" size={2} onPress={openMenu} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : error || !community ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="user" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'This community is unavailable.'}</Text>
            <IconButton name="chevronLeft" accessibilityLabel="Back" variant="soft" color="neutral" size={2} onPress={() => router.back()} />
          </Box>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false}>
            <CommunityHeader
              community={community}
              joined={joined}
              membersLabel={`${community.members} Members`}
              activeTab={tab}
              onTabChange={setTab}
              onJoin={toggleJoin}
              onMore={openMenu}
              onSearch={() => soon('Search community')}
              canManage={detail?.myMembership?.role === 'admin' || detail?.myMembership?.role === 'moderator'}
              onManage={() => router.push({ pathname: '/community/manage', params: { id } })}
            />

            {tab === 'Feed' ? (
              feedLoading ? (
                <Box padding={8} alignItems="center">
                  <ActivityIndicator color={theme.colors.accent} />
                </Box>
              ) : posts.length === 0 ? (
                <Box padding={8} alignItems="center" gap={2}>
                  <Text variant="bodyStrong">No posts yet</Text>
                  <Text variant="caption" color="textMuted" style={{ textAlign: 'center' }}>Be the first to post in this community.</Text>
                </Box>
              ) : (
                <Box>
                  {posts.map((p) => (
                    <HomePostCard
                      key={p.id}
                      post={p}
                      onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })}
                      onReact={onReact(p.id)}
                      onComment={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })}
                      onRepost={() => onRepost(p.id)}
                      onFollow={() => onFollow(p.authorId)}
                      onMore={() => router.push({ pathname: '/post-options', params: { id: p.id } })}
                    />
                  ))}
                </Box>
              )
            ) : null}

            {tab === 'Events' ? (
              eventsLoading ? (
                <Box padding={8} alignItems="center">
                  <ActivityIndicator color={theme.colors.accent} />
                </Box>
              ) : events.length === 0 ? (
                <Box padding={8} alignItems="center" gap={2}>
                  <Icon name="calendar" size="lg" color="textSubtle" />
                  <Text variant="bodyStrong">No upcoming events</Text>
                  <Text variant="caption" color="textMuted" style={{ textAlign: 'center' }}>
                    {canCreateEvent
                      ? 'Tap + to host the first event in this community.'
                      : detail?.eventsEnabled === false
                        ? 'Events are turned off in this community.'
                        : 'Events for this community will appear here.'}
                  </Text>
                </Box>
              ) : (
                <Box padding={4} gap={3}>
                  {events.map((e) => (
                    <EventCard
                      key={e.eventId}
                      event={{
                        id: e.eventId,
                        dateLabel: eventDateLabel(e.startAt),
                        title: e.title,
                        org: e.venue ?? (e.status === 'live' ? 'Happening now' : 'Online'),
                        attendeeNames: [],
                        attendeeCount: String(e.attendeeCount),
                      }}
                      onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.eventId } })}
                      onSave={() => {
                        toggleSave(e.eventId).then(loadEvents).catch(oops);
                      }}
                      onAttend={() => {
                        attend(e.eventId).then(loadEvents).catch(oops);
                      }}
                    />
                  ))}
                </Box>
              )
            ) : null}

            {tab === 'About' ? (
              <Box padding={4} gap={5}>
                <Box gap={2}>
                  <Text variant="bodyStrong">About</Text>
                  <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>
                    {community.description || 'No description yet.'}
                  </Text>
                </Box>
                {detail?.category ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Category</Text>
                    <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{detail.category}</Text>
                  </Box>
                ) : null}
                {community.tags.length > 0 ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Tags</Text>
                    <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                      {community.tags.map((t) => (
                        <Tag key={t} size="sm">{t}</Tag>
                      ))}
                    </Box>
                  </Box>
                ) : null}
                {detail && detail.guidelines.length > 0 ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Guidelines</Text>
                    {detail.guidelines.map((g) => (
                      <Text key={g.ordinal} variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>• {g.text}</Text>
                    ))}
                  </Box>
                ) : null}
                <Box flexDirection="row" gap={6}>
                  <Box gap={1}>
                    <Text variant="title">{community.members}</Text>
                    <Text variant="caption" color="textMuted">Members</Text>
                  </Box>
                </Box>
              </Box>
            ) : null}

            <Box height={24} />
          </ScrollView>
        )}

        {/* Compose FAB. Routes by tab: the Events tab creates an event, every
            other tab creates a post — previously it always composed a post, so
            "+" on Events silently made a text post instead. Hidden on Events
            when this viewer can't create one (events off, not a member, or
            admins-only), matching assertCanCreateCommunityEvent. */}
        {community && (tab !== 'Events' || canCreateEvent) ? (
          <Pressable
            onPress={() =>
              router.push(
                tab === 'Events'
                  ? { pathname: '/event/new', params: { communityId: cid } }
                  : { pathname: '/compose', params: { communityId: cid } },
              )
            }
            accessibilityRole="button"
            accessibilityLabel={tab === 'Events' ? 'Create event' : 'Create post in community'}
            style={{ position: 'absolute', right: 16, bottom: 24 }}
          >
            <Box width={56} height={56} borderRadius="full" backgroundColor="accent" alignItems="center" justifyContent="center" style={{ shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
              <Icon name="plus" size="lg" color="onAccent" />
            </Box>
          </Pressable>
        ) : null}

        <ReasonSheet
          visible={leaveOpen}
          title="Reason for leaving"
          options={LEAVE_REASONS}
          confirmLabel="Leave community"
          confirmColor="error"
          onConfirm={confirmLeave}
          onClose={() => setLeaveOpen(false)}
        />
        <ReasonSheet
          visible={reportOpen}
          title="Report an Issue"
          placeholder="Select an issue"
          options={REPORT_ISSUES}
          confirmLabel="Report"
          confirmColor="error"
          onConfirm={async (reason) => {
            try {
              await reportCommunity(cid, reason);
              setReportOpen(false);
              setTimeout(() => Alert.alert('Report sent', 'Thanks — our team will take a look.'), 200);
            } catch (e: any) {
              Alert.alert('Could not report', e?.message ?? 'Please try again.');
            }
          }}
          onClose={() => setReportOpen(false)}
        />
      </SafeAreaView>
    </Box>
  );
}
