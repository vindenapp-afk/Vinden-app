/**
 * Work tab. Figma "Work / Discover" (4866:27779) + "My Work" (7673:45467).
 * Header: Discover / My Work / Saved tabs + sort (Recommended · Newest · Most vouched — Figma
 * "Feed / Sort sheet" 8725:92874) + search; a feed of WorkCard.
 *   Discover → GET /works/feed?scope=discover&sort=…
 *   My Work  → GET /auth/me then GET /profiles/:username/posts, filtered to postType 'work'
 *   Saved    → GET /posts/saved, filtered to postType 'work'
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, RefreshControl, Share, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { WorkCard } from '@/components/work/WorkCard';
import { VouchSheet } from '@/components/work/VouchSheet';
import { ShareToCommunitySheet } from '@/components/work/ShareToCommunitySheet';
import { useWorks, mapWorkCard, mapLooseWork, WORK_SORTS, type WorkCardVM, type WorkSort } from '@/lib/works';

type LooseWork = Parameters<typeof mapLooseWork>[0] & { postType?: string };

const TABS = ['Discover', 'My Work', 'Saved'] as const;
type Tab = (typeof TABS)[number];

export default function WorkScreen() {
  const theme = useTheme<Theme>();
  const { feed, getMe, userPosts, savedPosts, toggleSave } = useWorks();
  const [tab, setTab] = useState<Tab>('Discover');
  const [sort, setSort] = useState<WorkSort>('recommended');
  const [sortOpen, setSortOpen] = useState(false);
  const [items, setItems] = useState<WorkCardVM[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      if (tab === 'Discover') {
        const res = await feed({ scope: 'discover', sort });
        setItems(res.items.map(mapWorkCard));
      } else if (tab === 'My Work') {
        // The profile feed is addressed by username; it stays null until
        // onboarding assigns one, so there is nothing to list before then.
        const me = await getMe();
        if (!me.username) {
          setItems([]);
        } else {
          const res = await userPosts(me.username);
          const works = (res.items as LooseWork[]).filter((p) => p?.postType === 'work');
          setItems(works.map(mapLooseWork));
        }
      } else {
        // Saved
        const res = await savedPosts();
        const works = (res.posts as LooseWork[]).filter((p) => p?.postType === 'work');
        setItems(works.map(mapLooseWork));
      }
    } catch (e: any) {
      setError(e?.message ?? 'Could not load work.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [feed, sort, tab, getMe, userPosts, savedPosts]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const [vouchTarget, setVouchTarget] = useState<WorkCardVM | null>(null);
  const [shareTarget, setShareTarget] = useState<string | null>(null);
  // The detail screen records its own `direct` view; opening from here is the
  // feed impression, so don't double-count — let the detail screen own it.
  const openWork = (id: string) => router.push({ pathname: '/work/[id]', params: { id } });
  const openWorkMenu = (item: WorkCardVM) => {
    // A work awaiting verification is visible to its author alone, so sharing,
    // saving and vouching don't apply yet — the server rejects them too.
    if (item.awaitingVerification) {
      Alert.alert(item.title, 'Only you can see this work until it passes verification.', [
        { text: 'Open', onPress: () => openWork(item.id) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert(item.title, undefined, [
      { text: 'Share', onPress: () => Share.share({ message: `Check out "${item.title}" on Hatch` }).catch(() => {}) },
      { text: 'Share to a community', onPress: () => setShareTarget(item.id) },
      { text: 'Save', onPress: () => toggleSave(item.id).catch((e: any) => Alert.alert('Could not save', e?.message ?? 'Please try again.')) },
      { text: 'Vouch for skills', onPress: () => setVouchTarget(item) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const q = query.trim().toLowerCase();
  const data = q
    ? items.filter((w) => w.title.toLowerCase().includes(q) || w.authorName.toLowerCase().includes(q) || w.skills.some((s) => s.toLowerCase().includes(q)))
    : items;

  const sortLabel = WORK_SORTS.find((s) => s.key === sort)?.label ?? 'Recommended';

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header: tabs + search */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={2}>
          <Box flexDirection="row" alignItems="center" gap={4}>
            {TABS.map((t) => {
              const active = t === tab;
              return (
                <Pressable
                  key={t}
                  onPress={() => {
                    setTab(t);
                    setLoading(true);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text variant="title" color={active ? 'accent' : 'textMuted'}>{t}</Text>
                </Pressable>
              );
            })}
          </Box>
          <Box flexDirection="row" alignItems="center" gap={3}>
            <Pressable onPress={() => router.push('/work/analytics')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Your work analytics">
              <Icon name="eye" size="md" color="text" />
            </Pressable>
            <Pressable
              onPress={() =>
                setSearching((s) => {
                  if (s) setQuery('');
                  return !s;
                })
              }
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Search work"
            >
              <Icon name={searching ? 'close' : 'search'} size="md" color="text" />
            </Pressable>
            <Button
              variant="solid"
              color="accent"
              size={1}
              leading={<Icon name="plus" size="sm" color="onAccent" />}
              onPress={() => router.push('/work/new')}
            >
              New
            </Button>
          </Box>
        </Box>

        {searching ? (
          <Box paddingHorizontal={4} paddingBottom={2}>
            <Box flexDirection="row" alignItems="center" gap={2} backgroundColor="surfaceHover" borderRadius="full" paddingHorizontal={3} style={{ height: 40 }}>
              <Icon name="search" size="md" color="textSubtle" />
              <TextInput
                placeholder="Search work, people, skills"
                placeholderTextColor={theme.colors.textSubtle}
                value={query}
                onChangeText={setQuery}
                autoFocus
                accessibilityLabel="Search work"
                style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
              />
            </Box>
          </Box>
        ) : null}

        {/* Sort bar (Discover only) */}
        {tab === 'Discover' ? (
          <Box flexDirection="row" alignItems="center" justifyContent="flex-end" paddingHorizontal={4} paddingBottom={2} borderBottomWidth={1} borderColor="border">
            <Pressable onPress={() => setSortOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Sort: ${sortLabel}`}>
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Icon name="filter" size="sm" color="textMuted" />
                <Text variant="label" color="textMuted">{sortLabel}</Text>
                <Icon name="chevronDown" size="sm" color="textMuted" />
              </Box>
            </Pressable>
          </Box>
        ) : null}

        <FlatList removeClippedSubviews={false}
          data={data}
          keyExtractor={(w) => w.id}
          contentContainerStyle={data.length === 0 ? { flexGrow: 1 } : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
          renderItem={({ item }) => (
            <WorkCard
              work={item}
              onPress={() => openWork(item.id)}
              onVouch={() => setVouchTarget(item)}
              onComment={() => openWork(item.id)}
              onMore={() => openWorkMenu(item)}
            />
          )}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}>
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : error ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                <Icon name="eyeOff" size="lg" color="textMuted" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Try again">
                  <Text variant="label" color="accent">Try again</Text>
                </Pressable>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="edit" size="lg" color="textSubtle" />
                <Text variant="title" style={{ textAlign: 'center' }}>
                  {tab === 'Saved' ? 'No saved work yet' : tab === 'My Work' ? 'You haven’t posted work yet' : 'No work to show yet'}
                </Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                  {tab === 'Saved'
                    ? 'Works you save will appear here.'
                    : tab === 'My Work'
                      ? 'Publish a portfolio piece to showcase your work.'
                      : 'Check back soon for work from the community.'}
                </Text>
                {tab === 'My Work' ? (
                  <Button variant="soft" color="accent" size={2} leading={<Icon name="plus" size="sm" color="accent" />} onPress={() => router.push('/work/new')}>
                    New Work
                  </Button>
                ) : null}
              </Box>
            )
          }
        />

        {vouchTarget ? (
          <VouchSheet
            visible={!!vouchTarget}
            postId={vouchTarget.id}
            authorName={vouchTarget.authorName}
            skills={vouchTarget.skills}
            onClose={() => setVouchTarget(null)}
            onDone={load}
          />
        ) : null}

        {shareTarget ? (
          <ShareToCommunitySheet visible={!!shareTarget} postId={shareTarget} onClose={() => setShareTarget(null)} />
        ) : null}

        {/* Sort sheet (Figma 8725:92874) */}
        <Modal visible={sortOpen} transparent animationType="slide" onRequestClose={() => setSortOpen(false)}>
          <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <Pressable onPress={() => setSortOpen(false)} accessibilityRole="button" accessibilityLabel="Dismiss" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6}>
              <SafeAreaView edges={['bottom']}>
                <Box alignItems="center" paddingTop={3} paddingBottom={2}>
                  <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
                </Box>
                <Box paddingHorizontal={4} paddingBottom={2} borderBottomWidth={1} borderColor="border">
                  <Text variant="title">Sort by</Text>
                </Box>
                {WORK_SORTS.map((s) => {
                  const selected = s.key === sort;
                  return (
                    <Pressable
                      key={s.key}
                      onPress={() => {
                        setSort(s.key);
                        setSortOpen(false);
                        setLoading(true);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3}>
                        <Text variant="body" color={selected ? 'accent' : 'text'}>{s.label}</Text>
                        {selected ? <Icon name="check" size="md" color="accent" /> : null}
                      </Box>
                    </Pressable>
                  );
                })}
              </SafeAreaView>
            </Box>
          </Box>
        </Modal>
      </SafeAreaView>
    </Box>
  );
}
