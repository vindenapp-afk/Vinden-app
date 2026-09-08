/**
 * Communities tab. Figma "Communities" (4387:9045 / 3933:99676).
 * Header: Joined / Discover text tabs + search + "+ New"; a scroll of CommunityCard.
 * Discover → GET /communities/recommended · Joined → GET /communities/mine.
 * Join/leave hit the real endpoints; the list refetches on focus (so a community created in
 * /community/new shows up on return). Live backend + signed-in session required.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CommunityCard, type Community } from '@/components/community/CommunityCard';
import { useCommunities, mapListItem } from '@/lib/communities';

const TABS = ['Joined', 'Discover'] as const;
type Tab = (typeof TABS)[number];

export default function CommunityScreen() {
  const theme = useTheme<Theme>();
  const { listRecommended, listMine, join, leave } = useCommunities();
  const [tab, setTab] = useState<Tab>('Discover');
  const [discover, setDiscover] = useState<Community[]>([]);
  const [mine, setMine] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      const [rec, mn] = await Promise.all([listRecommended(), listMine()]);
      setDiscover(rec.communities.map(mapListItem));
      setMine(mn.communities.map(mapListItem));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load communities.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [listRecommended, listMine]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  // The API returns bare 409 codes for the two states an admin can't leave from;
  // surface them as guidance instead of leaking the code into an alert.
  const leaveError = (message?: string): [string, string] => {
    if (message?.includes('must_transfer_admin')) {
      return ['Transfer admin first', 'Make someone else an admin before you leave this community.'];
    }
    if (message?.includes('must_delete_community')) {
      return [
        'You are the only member',
        'Leaving would leave this community with no admin. Delete it instead if you are done with it.',
      ];
    }
    return ['Something went wrong', message ?? 'Please try again.'];
  };

  const onJoin = useCallback(
    (id: string, joined: boolean) => {
      const p = joined ? join(id) : leave(id);
      p.then(() => load()).catch((e: any) => Alert.alert(...leaveError(e?.message)));
    },
    [join, leave, load],
  );

  const base = tab === 'Joined' ? mine : discover;
  const q = query.trim().toLowerCase();
  const data = q
    ? base.filter((c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
    : base;

  const toggleSearch = () => {
    setSearching((s) => {
      if (s) setQuery('');
      return !s;
    });
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={4}
          paddingVertical={2}
        >
          <Box flexDirection="row" alignItems="center" gap={4}>
            {TABS.map((t) => {
              const active = t === tab;
              return (
                <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                  <Text variant="title" color={active ? 'accent' : 'textMuted'}>{t}</Text>
                </Pressable>
              );
            })}
          </Box>
          <Box flexDirection="row" alignItems="center" gap={3}>
            <Pressable onPress={toggleSearch} hitSlop={8} accessibilityRole="button" accessibilityLabel="Search communities">
              <Icon name={searching ? 'close' : 'search'} size="md" color="text" />
            </Pressable>
            <Button
              variant="solid"
              color="accent"
              size={1}
              leading={<Icon name="plus" size="sm" color="onAccent" />}
              onPress={() => router.push('/community/new')}
            >
              New
            </Button>
          </Box>
        </Box>

        {searching ? (
          <Box paddingHorizontal={4} paddingBottom={2}>
            <Box
              flexDirection="row"
              alignItems="center"
              gap={2}
              backgroundColor="surfaceHover"
              borderRadius="full"
              paddingHorizontal={3}
              style={{ height: 40 }}
            >
              <Icon name="search" size="md" color="textSubtle" />
              <TextInput
                placeholder={`Search ${tab.toLowerCase()} communities`}
                placeholderTextColor={theme.colors.textSubtle}
                value={query}
                onChangeText={setQuery}
                autoFocus
                accessibilityLabel="Search communities"
                style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
              />
            </Box>
          </Box>
        ) : null}

        <FlatList removeClippedSubviews={false}
          data={data}
          keyExtractor={(c) => c.id}
          contentContainerStyle={data.length === 0 ? { flexGrow: 1 } : { padding: 16, gap: 16 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />
          }
          renderItem={({ item }) => (
            <CommunityCard
              community={item}
              onPress={() => router.push({ pathname: '/community/[id]', params: { id: item.id } })}
              onJoin={(joined) => onJoin(item.id, joined)}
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
                <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={4} paddingVertical={10} paddingHorizontal={6}>
                <Box width={96} height={96} borderRadius="full" backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
                  <Icon name="user" size="lg" color="textSubtle" />
                </Box>
                <Text variant="title" style={{ textAlign: 'center' }}>{tab === 'Joined' ? 'No communities yet' : 'Nothing to discover yet'}</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                  {tab === 'Joined' ? 'Join a community from Discover to see it here.' : 'Check back soon for communities to join.'}
                </Text>
                {tab === 'Joined' ? (
                  <Button variant="soft" color="accent" size={2} onPress={() => setTab('Discover')}>Browse Discover</Button>
                ) : null}
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
