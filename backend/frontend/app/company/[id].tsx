/**
 * Company profile — header + tabs (Overview · About · Jobs · People). Figma 7604:21749.
 *   GET /companies/:id · /overview · /about · /jobs · /people · POST /:id/follow
 * Logo/banner and culture media are resolved URLs; the Jobs tab reuses the shared JobCard.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { JobCard } from '@/components/jobs/JobCard';
import { mapJobCard, type ApiJobCard } from '@/lib/jobs';
import { useConnections } from '@/lib/connections';
import { useEngagement } from '@/lib/engagement';
import {
  useCompany,
  compactCount,
  SIZE_LABELS,
  TYPE_LABELS,
  STAGE_LABELS,
  type ApiCompanyHeader,
  type ApiCompanyAbout,
  type ApiCompanyOverview,
  type ApiCompanyPeople,
  type ApiTeamMember,
  type RailItem,
} from '@/lib/company';

type Tab = 'overview' | 'posts' | 'about' | 'jobs' | 'people';
const TABS: { key: Tab; label: string; icon: 'image' | 'user' | 'tag' | 'comment' | 'bookmark' }[] = [
  { key: 'overview', label: 'Overview', icon: 'image' },
  { key: 'posts', label: 'Posts', icon: 'bookmark' },
  { key: 'about', label: 'About', icon: 'comment' },
  { key: 'jobs', label: 'Jobs', icon: 'tag' },
  { key: 'people', label: 'People', icon: 'user' },
];

const NO_TABS_LOADED: Record<Tab, boolean> = {
  overview: false,
  posts: false,
  about: false,
  jobs: false,
  people: false,
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border" gap={3}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </Box>
  );
}

function RailCard({ item }: { item: RailItem }) {
  const route = item.job?.jobId
    ? { pathname: '/job/[id]' as const, params: { id: item.job.jobId } }
    : { pathname: '/post/[id]' as const, params: { id: item.postId } };
  return (
    <Pressable onPress={() => router.push(route)} accessibilityRole="button">
      <Box borderWidth={1} borderColor="border" borderRadius={5} backgroundColor="surface" padding={3} gap={2} style={{ width: 240 }}>
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Icon name={item.job ? 'tag' : 'image'} size="sm" color="accent" />
          <Text variant="caption" color="textMuted">{item.job ? 'Job' : item.postType === 'blog' ? 'Blog' : 'Post'}</Text>
        </Box>
        <Text variant="body" color="text" numberOfLines={3} style={{ fontSize: 14, lineHeight: 20 }}>
          {item.job?.roleTitle ?? item.contentText ?? 'Untitled'}
        </Text>
        {item.job && !item.job.available ? <Text variant="caption" color="textSubtle">No longer available</Text> : null}
      </Box>
    </Pressable>
  );
}

function PersonRow({ m }: { m: ApiTeamMember }) {
  const { connect } = useConnections();
  const [state, setState] = useState<'none' | 'pending' | 'connected'>(
    m.viewer.isConnected ? 'connected' : m.viewer.hasPendingRequest ? 'pending' : 'none',
  );
  const onConnect = () => {
    setState('pending');
    connect(m.userId).catch(() => setState('none'));
  };
  const openProfile = () => {
    if (!m.username) return;
    router.push({ pathname: '/profile/[username]', params: { username: m.username } });
  };
  return (
    <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
      <Pressable
        onPress={openProfile}
        disabled={!m.username}
        accessibilityRole={m.username ? 'button' : undefined}
        accessibilityLabel={m.username ? `View ${m.name}'s profile` : undefined}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <CircleAvatar size={44} name={m.name} uri={m.avatarUrl ?? undefined} />
        <Box flex={1} gap={0.5}>
          <Text variant="bodyStrong" numberOfLines={1}>{m.name}</Text>
          {m.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{m.headline}</Text> : null}
          <Text variant="caption" color="accent">{m.role === 'admin' ? 'Admin' : m.role === 'moderator' ? 'Moderator' : 'Team member'}</Text>
        </Box>
      </Pressable>
      {m.viewer.isSelf ? null : state === 'connected' ? (
        <Button variant="soft" color="neutral" size={1} disabled>Connected</Button>
      ) : state === 'pending' ? (
        <Button variant="soft" color="neutral" size={1} disabled>Pending</Button>
      ) : (
        <Button variant="soft" color="accent" size={1} onPress={onConnect}>Connect</Button>
      )}
    </Box>
  );
}

export default function CompanyScreen() {
  const theme = useTheme<Theme>();
  const { id } = useLocalSearchParams<{ id: string }>();
  const companyId = String(id);
  // Destructure the individual calls: `useCompany()` returns a fresh object every
  // render, and putting that object in a dependency array turns the focus effect
  // into an infinite refetch loop (which then 429s the whole app's rate budget).
  const {
    getCompany,
    overview: fetchOverview,
    about: fetchAbout,
    jobs: fetchJobs,
    people: fetchPeople,
    toggleFollow,
  } = useCompany();
  const { companyPosts } = useEngagement();

  const [header, setHeader] = useState<ApiCompanyHeader | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [busyFollow, setBusyFollow] = useState(false);

  const [overview, setOverview] = useState<ApiCompanyOverview | null>(null);
  const [about, setAbout] = useState<ApiCompanyAbout | null>(null);
  const [jobs, setJobs] = useState<ApiJobCard[]>([]);
  const [people, setPeople] = useState<ApiCompanyPeople | null>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [loaded, setLoaded] = useState<Record<Tab, boolean>>(NO_TABS_LOADED);

  const loadHeader = useCallback(async () => {
    try {
      setError(null);
      const h = await getCompany(companyId);
      setHeader(h);
      setFollowing(h.viewer.isFollowing);
      setFollowerCount(h.followerCount);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this company.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getCompany, companyId]);

  useFocusEffect(
    useCallback(() => {
      loadHeader();
    }, [loadHeader]),
  );

  const loadTab = useCallback(
    async (t: Tab) => {
      try {
        if (t === 'overview') setOverview(await fetchOverview(companyId));
        else if (t === 'posts') setPosts((await companyPosts(companyId)).items ?? []);
        else if (t === 'about') setAbout(await fetchAbout(companyId));
        else if (t === 'jobs') setJobs((await fetchJobs(companyId)).items ?? []);
        else if (t === 'people') setPeople(await fetchPeople(companyId));
      } catch {
        /* leave empty */
      } finally {
        setLoaded((l) => ({ ...l, [t]: true }));
      }
    },
    [fetchOverview, fetchAbout, fetchJobs, fetchPeople, companyId, companyPosts],
  );

  useEffect(() => {
    if (!loaded[tab]) loadTab(tab);
  }, [tab, loaded, loadTab]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setLoaded(NO_TABS_LOADED);
    loadHeader();
  }, [loadHeader]);

  const onFollow = async () => {
    if (busyFollow) return;
    setBusyFollow(true);
    const next = !following;
    setFollowing(next);
    setFollowerCount((n) => n + (next ? 1 : -1));
    try {
      const res = await toggleFollow(companyId, next);
      setFollowing(res.following);
    } catch {
      setFollowing(!next);
      setFollowerCount((n) => n + (next ? -1 : 1));
    } finally {
      setBusyFollow(false);
    }
  };

  const isAdmin = header?.viewer.role === 'admin';
  const isRecruiter = isAdmin || header?.viewer.role === 'moderator';
  const peopleList = useMemo(() => {
    if (!people) return [];
    const seen = new Set<string>();
    return [...people.peopleYouMayKnow, ...people.teamMembers].filter((m) => {
      if (seen.has(m.userId)) return false;
      seen.add(m.userId);
      return true;
    });
  }, [people]);

  const data: any[] = tab === 'jobs' ? jobs : tab === 'people' ? peopleList : tab === 'posts' ? posts : [];

  const h = header;
  const label = (v: string | null | undefined, map: Record<string, string>) => (v ? map[v] ?? v : null);

  const headerEl = (
    <Box>
      {/* Banner */}
      <Box height={96} backgroundColor="accentSubtle">
        {h?.bannerUrl ? <Image source={{ uri: h.bannerUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
      </Box>

      <Box paddingHorizontal={4}>
        {/* Logo + follow */}
        <Box flexDirection="row" alignItems="flex-end" justifyContent="space-between" style={{ marginTop: -32 }}>
          <Box width={64} height={64} borderRadius="full" borderWidth={2} borderColor="bg" overflow="hidden" backgroundColor="surface" alignItems="center" justifyContent="center">
            {h?.logoUrl ? (
              <Image source={{ uri: h.logoUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Text variant="title" color="textMuted">{h?.name?.charAt(0) ?? '?'}</Text>
            )}
          </Box>
          <Box flexDirection="row" alignItems="center" gap={2} paddingBottom={2}>
            {isRecruiter ? <IconButton name="tag" accessibilityLabel="Manage jobs & applicants" variant="soft" color="neutral" size={2} onPress={() => router.push({ pathname: '/company/panel', params: { companyId } })} /> : null}
            <Button variant={following ? 'soft' : 'solid'} color="accent" size={2} disabled={busyFollow} onPress={onFollow}>
              {following ? 'Following' : 'Follow'}
            </Button>
          </Box>
        </Box>

        {/* Name + tagline */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingTop={2}>
          <Text variant="title" numberOfLines={2} style={{ flexShrink: 1 }}>{h?.name ?? ''}</Text>
          {h?.isVerified ? <Icon name="check" size="md" color="accent" /> : null}
        </Box>
        {h?.tagline ? <Text variant="body" color="text">{h.tagline}</Text> : null}

        {/* Meta */}
        {h?.industryTags && h.industryTags.length > 0 ? (
          <Box flexDirection="row" flexWrap="wrap" gap={2} paddingTop={2}>
            {h.industryTags.slice(0, 4).map((t) => <Tag key={t} size="sm">{t}</Tag>)}
          </Box>
        ) : null}
        {h?.locations && h.locations.length > 0 ? (
          <Box flexDirection="row" alignItems="center" gap={1} paddingTop={2}>
            <Icon name="location" size="sm" color="textMuted" />
            <Text variant="label" color="textMuted" numberOfLines={1}>{h.locations.join(' · ')}</Text>
          </Box>
        ) : null}
        <Box flexDirection="row" alignItems="center" gap={3} paddingTop={2}>
          <Text variant="label" color="text">{compactCount(followerCount)} followers</Text>
          <Text variant="label" color="textMuted">{compactCount(h?.employeeCount ?? 0)} employees</Text>
          {h && h.mutualConnections > 0 ? <Text variant="label" color="accent">{h.mutualConnections} mutual</Text> : null}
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

      {/* Overview + About render inside the header (static sections) */}
      {tab === 'overview' ? (
        !loaded.overview ? (
          <Box padding={8} alignItems="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : (
          <Box>
            {h?.description ? (
              <Section title="About">
                <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 21 }}>{h.description}</Text>
              </Section>
            ) : null}
            {overview && overview.highlights.length > 0 ? (
              <Section title="Highlights">
                <FlatList removeClippedSubviews={false} horizontal data={overview.highlights} keyExtractor={(i) => i.postId} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} renderItem={({ item }) => <RailCard item={item} />} />
              </Section>
            ) : null}
            {overview && overview.posts.length > 0 ? (
              <Section title="Recent posts">
                <FlatList removeClippedSubviews={false} horizontal data={overview.posts} keyExtractor={(i) => i.postId} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} renderItem={({ item }) => <RailCard item={item} />} />
              </Section>
            ) : null}
            {overview && overview.blogs.length > 0 ? (
              <Section title="Blogs">
                <FlatList removeClippedSubviews={false} horizontal data={overview.blogs} keyExtractor={(i) => i.postId} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} renderItem={({ item }) => <RailCard item={item} />} />
              </Section>
            ) : null}
            {overview && overview.highlights.length === 0 && overview.posts.length === 0 && overview.blogs.length === 0 && !h?.description ? (
              <Box alignItems="center" padding={8} gap={2}><Icon name="image" size="lg" color="textSubtle" /><Text variant="body" color="textMuted">Nothing here yet.</Text></Box>
            ) : null}
          </Box>
        )
      ) : null}

      {tab === 'about' ? (
        !loaded.about ? (
          <Box padding={8} alignItems="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : about ? (
          <Box>
            {about.description ? (
              <Section title="Overview">
                <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 21 }}>{about.description}</Text>
              </Section>
            ) : null}
            <Section title="Details">
              <Box gap={2}>
                {label(about.companyType, TYPE_LABELS) ? <DetailRow icon="tag" label="Type" value={label(about.companyType, TYPE_LABELS)!} /> : null}
                {label(about.size, SIZE_LABELS) ? <DetailRow icon="user" label="Size" value={label(about.size, SIZE_LABELS)!} /> : null}
                {label(about.investmentStage, STAGE_LABELS) ? <DetailRow icon="tag" label="Stage" value={label(about.investmentStage, STAGE_LABELS)!} /> : null}
                {about.websiteUrl ? <DetailRow icon="link" label="Website" value={about.websiteUrl} accent /> : null}
                {about.locations.length > 0 ? <DetailRow icon="location" label="Locations" value={about.locations.join(' · ')} /> : null}
              </Box>
            </Section>
            {about.benefits.length > 0 ? (
              <Section title="Benefits">
                <Box flexDirection="row" flexWrap="wrap" gap={2}>{about.benefits.map((b) => <Tag key={b} size="md">{b}</Tag>)}</Box>
              </Section>
            ) : null}
            {about.cultureMedia.length > 0 ? (
              <Section title="Culture">
                <Box flexDirection="row" flexWrap="wrap" gap={2}>
                  {about.cultureMedia.map((m) => (
                    <Box key={m.mediaId} width={104} height={104} borderRadius={3} overflow="hidden" backgroundColor="surfaceHover">
                      {m.url ? <Image source={{ uri: m.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
                    </Box>
                  ))}
                </Box>
              </Section>
            ) : null}
          </Box>
        ) : null
      ) : null}
    </Box>
  );

  const renderItem = ({ item }: { item: any }) => {
    if (tab === 'jobs') {
      const job = mapJobCard(item as ApiJobCard);
      return (
        <Box paddingHorizontal={4} paddingVertical={2}>
          {/* Admin "Post a Job" button above the first item */}
          {isAdmin && data.indexOf(item) === 0 ? (
            <Box paddingBottom={3}>
              <Button
                variant="soft"
                color="accent"
                size={2}
                leading={<Icon name="plus" size="sm" color="accent" />}
                onPress={() => router.push({ pathname: '/company/job-new' as any, params: { companyId } })}
              >
                Post a Job
              </Button>
            </Box>
          ) : null}
          <JobCard job={job} onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.id } })} />
        </Box>
      );
    }
    if (tab === 'posts') {
      // GET /posts/company/:id returns bare rows (id/postType/contentText/jobId),
      // not hydrated feed cards — so this is a compact row, not a HomePostCard.
      const isJob = !!item.jobId;
      return (
        <Pressable
          onPress={() =>
            isJob
              ? router.push({ pathname: '/job/[id]', params: { id: item.jobId } })
              : router.push({ pathname: '/post/[id]', params: { id: item.id } })
          }
          accessibilityRole="button"
        >
          <Box flexDirection="row" alignItems="flex-start" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
            <Box width={36} height={36} borderRadius={3} backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
              <Icon name={isJob ? 'tag' : item.postType === 'article' ? 'edit' : 'image'} size="sm" color="accent" />
            </Box>
            <Box flex={1} gap={1}>
              <Text variant="body" numberOfLines={3} style={{ fontSize: 14, lineHeight: 20 }}>
                {item.contentText || (isJob ? 'Job posting' : 'Untitled')}
              </Text>
              <Text variant="caption" color="textSubtle">
                {new Date(item.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
            </Box>
          </Box>
        </Pressable>
      );
    }
    return <PersonRow m={item as ApiTeamMember} />;
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box position="absolute" top={0} left={0} zIndex={10} style={{ paddingTop: 8, paddingLeft: 8 }}>
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="soft" color="neutral" size={2} onPress={() => router.back()} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
            <Pressable onPress={loadHeader} accessibilityRole="button"><Text variant="label" color="accent">Try again</Text></Pressable>
          </Box>
        ) : (
          <FlatList removeClippedSubviews={false}
            data={data}
            keyExtractor={(item, i) => (item?.id ?? item?.userId ?? String(i)) as string}
            ListHeaderComponent={headerEl}
            renderItem={renderItem}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              tab === 'jobs' || tab === 'people' ? (
                !loaded[tab] ? (
                  <Box padding={8} alignItems="center"><ActivityIndicator color={theme.colors.accent} /></Box>
                ) : (
                  <Box alignItems="center" padding={8} gap={3}>
                    <Icon name={tab === 'jobs' ? 'tag' : 'user'} size="lg" color="textSubtle" />
                    <Text variant="body" color="textMuted">{tab === 'jobs' ? 'No open roles right now.' : 'No people to show yet.'}</Text>
                    {tab === 'jobs' && isAdmin ? (
                      <Button
                        variant="solid"
                        color="accent"
                        size={2}
                        leading={<Icon name="plus" size="sm" color="onAccent" />}
                        onPress={() => router.push({ pathname: '/company/job-new' as any, params: { companyId } })}
                      >
                        Post a Job
                      </Button>
                    ) : null}
                  </Box>
                )
              ) : null
            }
          />
        )}
      </SafeAreaView>
    </Box>
  );
}

function DetailRow({ icon, label, value, accent }: { icon: 'tag' | 'user' | 'link' | 'location'; label: string; value: string; accent?: boolean }) {
  return (
    <Box flexDirection="row" alignItems="center" gap={2}>
      <Icon name={icon} size="sm" color="textMuted" />
      <Text variant="label" color="textMuted" style={{ width: 84 }}>{label}</Text>
      <Text variant="body" color={accent ? 'accent' : 'text'} style={{ fontSize: 14, flex: 1 }} numberOfLines={2}>{value}</Text>
    </Box>
  );
}
