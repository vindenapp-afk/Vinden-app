/**
 * Profile — a user's public profile (own + others). Figma 4443:12004.
 * Header (cover + avatar + name/badges + headline + location + connections + actions) over a
 * tab bar: Activities · About · Work · Posts.
 *   GET /profiles/:username · /timeline-activities · /posts · POST /connections · POST /conversations
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { HomePostCard } from '@/components/home/HomePostCard';
import { WorkCard } from '@/components/work/WorkCard';
import { mapFeedItem } from '@/lib/feed';
import { mapLooseWork } from '@/lib/works';
import { useConnections } from '@/lib/connections';
import { useMessages, rememberPeer } from '@/lib/messages';
import {
  useProfile,
  fullName,
  dateRange,
  compactCount,
  activitySentence,
  entityRoute,
  EMPLOYMENT_LABELS,
  type ApiProfile,
  type ApiActivity,
  type ApiExperience,
  type ApiEducation,
} from '@/lib/profile';

type Tab = 'activities' | 'about' | 'work' | 'posts';
const TABS: { key: Tab; label: string; icon: 'comment' | 'user' | 'tag' | 'bookmark' }[] = [
  { key: 'activities', label: 'Activities', icon: 'comment' },
  { key: 'about', label: 'About', icon: 'user' },
  { key: 'work', label: 'Work', icon: 'tag' },
  { key: 'posts', label: 'Posts', icon: 'bookmark' },
];

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border" gap={3}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between">
        <Text variant="bodyStrong">{title}</Text>
        {action}
      </Box>
      {children}
    </Box>
  );
}

function ExperienceRow({ e }: { e: ApiExperience }) {
  const range = dateRange(e.startDate, e.endDate, e.isCurrent);
  const meta = [e.company, e.employmentType ? EMPLOYMENT_LABELS[e.employmentType] : null].filter(Boolean).join(' · ');
  return (
    <Box flexDirection="row" gap={3}>
      <Box width={40} height={40} borderRadius={3} backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
        <Icon name="tag" size="md" color="textMuted" />
      </Box>
      <Box flex={1} gap={0.5}>
        <Text variant="bodyStrong" numberOfLines={2}>{e.jobTitle}</Text>
        {meta ? <Text variant="body" color="text" style={{ fontSize: 14 }} numberOfLines={1}>{meta}</Text> : null}
        {range ? <Text variant="caption" color="textMuted">{range}{e.location ? ` · ${e.location}` : ''}</Text> : null}
        {e.description ? <Text variant="body" color="textMuted" style={{ fontSize: 14 }} numberOfLines={4}>{e.description}</Text> : null}
      </Box>
    </Box>
  );
}

function EducationRow({ e }: { e: ApiEducation }) {
  const range = dateRange(e.startDate, e.endDate, e.isCurrent);
  const meta = [e.degree, e.course].filter(Boolean).join(', ');
  return (
    <Box flexDirection="row" gap={3}>
      <Box width={40} height={40} borderRadius={3} backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
        <Icon name="bookmark" size="md" color="textMuted" />
      </Box>
      <Box flex={1} gap={0.5}>
        <Text variant="bodyStrong" numberOfLines={2}>{e.institution}</Text>
        {meta ? <Text variant="body" color="text" style={{ fontSize: 14 }} numberOfLines={2}>{meta}</Text> : null}
        {range ? <Text variant="caption" color="textMuted">{range}</Text> : null}
      </Box>
    </Box>
  );
}

export default function ProfileScreen() {
  const theme = useTheme<Theme>();
  const { username } = useLocalSearchParams<{ username: string }>();
  const uname = String(username);
  const { me, getProfile, timeline, posts } = useProfile();
  const { connect } = useConnections();
  const { startDirect } = useMessages();

  const [profile, setProfile] = useState<ApiProfile | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('activities');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activities, setActivities] = useState<ApiActivity[]>([]);
  const [activitiesLoaded, setActivitiesLoaded] = useState(false);
  const [rawPosts, setRawPosts] = useState<any[]>([]);
  const [postsLoaded, setPostsLoaded] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [connState, setConnState] = useState<ApiProfile['connectionState']>('none');

  const load = useCallback(async () => {
    try {
      setError(null);
      const [prof, mine] = await Promise.all([getProfile(uname), me().catch(() => ({ id: null, username: null }))]);
      setProfile(prof);
      setConnState(prof.connectionState);
      setMyId(mine.id);
      rememberPeer(prof.user.id, fullName(prof.user), prof.user.avatarUrl);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this profile.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getProfile, me, uname]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const loadActivities = useCallback(async () => {
    try {
      const res = await timeline(uname);
      setActivities(res.activities_log ?? []);
    } catch {
      setActivities([]);
    } finally {
      setActivitiesLoaded(true);
    }
  }, [timeline, uname]);

  const loadPosts = useCallback(async () => {
    try {
      const res = await posts(uname);
      setRawPosts(res.items ?? []);
    } catch {
      setRawPosts([]);
    } finally {
      setPostsLoaded(true);
    }
  }, [posts, uname]);

  useEffect(() => {
    if (tab === 'activities' && !activitiesLoaded) loadActivities();
    if ((tab === 'posts' || tab === 'work') && !postsLoaded) loadPosts();
  }, [tab, activitiesLoaded, postsLoaded, loadActivities, loadPosts]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setActivitiesLoaded(false);
    setPostsLoaded(false);
    load();
  }, [load]);

  const isOwn = !!profile && !!myId && profile.user.id === myId;

  const onConnect = async () => {
    if (!profile || connecting) return;
    setConnecting(true);
    setConnState('pending'); // optimistic
    try {
      await connect(profile.user.id);
    } catch {
      setConnState('none');
    } finally {
      setConnecting(false);
    }
  };

  const onMessage = async () => {
    if (!profile || messaging) return;
    setMessaging(true);
    try {
      const conversationId = await startDirect(profile.user.id);
      router.push({
        pathname: '/messages/[id]',
        params: {
          id: conversationId,
          title: fullName(profile.user),
          peerId: profile.user.id,
          peerUsername: profile.user.username ?? '',
          type: 'direct',
        },
      });
    } finally {
      setMessaging(false);
    }
  };

  const workItems = useMemo(() => rawPosts.filter((p) => p?.postType === 'work'), [rawPosts]);
  const postItems = useMemo(() => rawPosts, [rawPosts]);

  const data: any[] =
    tab === 'activities' ? activities : tab === 'posts' ? postItems : tab === 'work' ? workItems : [];

  const u = profile?.user;

  const header = (
    <Box>
      {/* Cover */}
      <Box height={96} backgroundColor="accentSubtle">
        {u?.coverImageUrl ? <Image source={{ uri: u.coverImageUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
      </Box>

      {/* Avatar + edit/back overlay row */}
      <Box paddingHorizontal={4}>
        <Box flexDirection="row" alignItems="flex-end" justifyContent="space-between" style={{ marginTop: -32 }}>
          <Box borderWidth={2} borderColor="bg" borderRadius="full">
            <CircleAvatar size={64} name={u ? fullName(u) : '?'} uri={u?.avatarUrl ?? undefined} />
          </Box>
          {isOwn ? (
            <Box paddingBottom={2}>
              <IconButton name="edit" accessibilityLabel="Edit profile" variant="soft" color="accent" size={2} onPress={() => router.push('/profile/edit')} />
            </Box>
          ) : null}
        </Box>

        {/* Name + badges */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingTop={2}>
          <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>{u ? fullName(u) : ''}</Text>
          {u?.isVerified ? <Icon name="check" size="md" color="accent" /> : null}
        </Box>
        {u?.headline ? <Text variant="body" color="text">{u.headline}</Text> : null}
        {u?.location ? (
          <Box flexDirection="row" alignItems="center" gap={1} paddingTop={1}>
            <Icon name="location" size="sm" color="textMuted" />
            <Text variant="label" color="textMuted">{u.location}</Text>
          </Box>
        ) : null}
        <Pressable
          onPress={() => isOwn && router.push('/connections')}
          disabled={!isOwn}
          accessibilityRole={isOwn ? 'button' : undefined}
          accessibilityLabel={isOwn ? 'Manage your connections' : undefined}
        >
          <Box flexDirection="row" alignItems="center" gap={1} paddingTop={1}>
            <Icon name="user" size="sm" color="textMuted" />
            <Text variant="label" color="text">{compactCount(u?.connectionCount ?? 0)} Connections</Text>
            {isOwn ? <Icon name="chevronRight" size="sm" color="textSubtle" /> : null}
          </Box>
        </Pressable>

        {/* Actions */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingTop={3} paddingBottom={1}>
          {isOwn ? (
            <Button variant="outline" color="neutral" size={2} onPress={() => router.push('/profile/edit')}>Edit profile</Button>
          ) : (
            <>
              {connState === 'accepted' ? (
                <Button variant="soft" color="neutral" size={2} disabled>Connected</Button>
              ) : connState === 'pending' ? (
                <Button variant="soft" color="neutral" size={2} disabled>Pending</Button>
              ) : connState === 'none' ? (
                <Button variant="solid" color="accent" size={2} disabled={connecting} onPress={onConnect}>Connect</Button>
              ) : null}
              <Button variant="outline" color="accent" size={2} disabled={messaging} onPress={onMessage}>Message</Button>
            </>
          )}
        </Box>
      </Box>

      {/* Tab bar — Figma: horizontal icon+label cluster, gap16, active underline 1px */}
      <Box flexDirection="row" alignItems="center" gap={4} paddingHorizontal={4} borderBottomWidth={1} borderColor="border">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="button" accessibilityState={{ selected: active }}>
              <Box flexDirection="row" alignItems="center" gap={1} paddingVertical={3} borderBottomWidth={1} borderColor={active ? 'accent' : 'transparent'}>
                <Icon name={t.icon} size="md" color={active ? 'accent' : 'textMuted'} />
                <Text variant="label" color={active ? 'accent' : 'textMuted'}>{t.label}</Text>
              </Box>
            </Pressable>
          );
        })}
      </Box>

      {/* About tab content lives in the header (static sections) */}
      {tab === 'about' && u ? (
        <Box>
          {u.aboutMe ? (
            <Section title="About">
              <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 21 }}>{u.aboutMe}</Text>
            </Section>
          ) : null}

          {u.experiences.length > 0 ? (
            <Section title="Experience">
              <Box gap={4}>{u.experiences.map((e) => <ExperienceRow key={e.id} e={e} />)}</Box>
            </Section>
          ) : null}

          {u.educations.length > 0 ? (
            <Section title="Education">
              <Box gap={4}>{u.educations.map((e) => <EducationRow key={e.id} e={e} />)}</Box>
            </Section>
          ) : null}

          {u.skills.length > 0 ? (
            <Section title="Skills">
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {u.skills.map((s) => {
                  const v = profile.vouchedSkills.find((x) => x.skill === s.skill);
                  return (
                    <Tag key={s.skill} size="md" selected={!!v}>
                      {v ? `${s.skill}  ·  ${v.vouchCount}` : s.skill}
                    </Tag>
                  );
                })}
              </Box>
            </Section>
          ) : null}

          {u.socialLinks.length > 0 ? (
            <Section title="Links">
              <Box gap={2}>
                {u.socialLinks.map((l) => (
                  <Box key={l.platform} flexDirection="row" alignItems="center" gap={2}>
                    <Icon name="link" size="sm" color="accent" />
                    <Text variant="body" color="accent" style={{ fontSize: 14 }} numberOfLines={1}>{l.platform}</Text>
                  </Box>
                ))}
              </Box>
            </Section>
          ) : null}

          {isOwn ? (
            <Box padding={4}>
              <Button variant="soft" color="accent" size={2} onPress={() => router.push('/profile/edit')}>Edit your details</Button>
            </Box>
          ) : !u.aboutMe && u.experiences.length === 0 && u.educations.length === 0 && u.skills.length === 0 ? (
            <Box alignItems="center" padding={8} gap={2}>
              <Icon name="user" size="lg" color="textSubtle" />
              <Text variant="body" color="textMuted">Nothing here yet.</Text>
            </Box>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );

  const renderItem = ({ item }: { item: any }) => {
    if (tab === 'activities') {
      const a = item as ApiActivity;
      const route = entityRoute(a.entityType, a.entityId);
      return (
        <Pressable onPress={() => route && router.push(route)} accessibilityRole="button" disabled={!route}>
          <Box flexDirection="row" alignItems="flex-start" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
            <Box width={40} height={40} borderRadius="full" backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
              <Icon name="comment" size="md" color="accent" />
            </Box>
            <Box flex={1} gap={1}>
              <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{activitySentence(a, u ? fullName(u) : 'They')}</Text>
              <Text variant="caption" color="textMuted">{new Date(a.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
            </Box>
          </Box>
        </Pressable>
      );
    }
    if (tab === 'work') {
      const w = mapLooseWork(item);
      return (
        <Box paddingHorizontal={4} paddingVertical={2}>
          <WorkCard work={w} onPress={() => router.push({ pathname: '/work/[id]', params: { id: item.id } })} />
        </Box>
      );
    }
    // posts
    const p = mapFeedItem(item);
    return (
      <Box paddingVertical={1}>
        <HomePostCard post={p} onPress={() => router.push({ pathname: '/post/[id]', params: { id: item.id } })} onComment={() => router.push({ pathname: '/post/[id]', params: { id: item.id } })} />
      </Box>
    );
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Floating back button */}
        <Box position="absolute" top={0} left={0} zIndex={10} style={{ paddingTop: 8, paddingLeft: 8 }}>
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="soft" color="neutral" size={2} onPress={() => router.back()} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : error ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button"><Text variant="label" color="accent">Try again</Text></Pressable>
          </Box>
        ) : (
          <FlatList removeClippedSubviews={false}
            data={data}
            keyExtractor={(item, i) => (item?.id ?? String(i)) as string}
            ListHeaderComponent={header}
            renderItem={renderItem}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              tab === 'about' ? null : (
                <Box alignItems="center" justifyContent="center" gap={2} padding={8}>
                  <Icon name={tab === 'activities' ? 'comment' : tab === 'work' ? 'tag' : 'bookmark'} size="lg" color="textSubtle" />
                  <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                    {tab === 'activities' ? 'No activity yet.' : tab === 'work' ? 'No work shared yet.' : 'No posts yet.'}
                  </Text>
                </Box>
              )
            }
          />
        )}
      </SafeAreaView>
    </Box>
  );
}
