/**
 * Events "View All". Figma "View All" (7913:27797).
 * A full vertical list for one Discover section — Hatch (platform) or Community events — reached
 * from the sectioned Discover carousels. Carries the scope + active chip + any filters through
 * params, keeps its own chip row + search, and splits the list by `communityId` to match its section.
 *   GET /events?scope=…&chip=… · POST /events/:id/save
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { EventCard } from '@/components/events/EventCard';
import {
  useEvents,
  mapEventCard,
  EVENT_CHIPS,
  type EventCardVM,
  type EventChip,
  type EventScope,
} from '@/lib/events';

const CHIP_LABEL: Record<EventChip, string> = {
  all: 'All',
  live: 'Live',
  upcoming: 'Upcoming',
  past: 'Past',
  saved: 'Saved',
};

export default function EventsViewAllScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{
    section?: string;
    scope?: string;
    chip?: string;
    category?: string;
    eventType?: string;
    priceType?: string;
    communityId?: string;
  }>();
  const section: 'hatch' | 'community' = params.section === 'community' ? 'community' : 'hatch';
  const scope: EventScope = params.scope === 'mine' ? 'mine' : 'discover';
  const title = section === 'community' ? 'Community Events' : 'Hatch Events';

  const { listEvents, toggleSave } = useEvents();
  const [chip, setChip] = useState<EventChip>((EVENT_CHIPS as string[]).includes(params.chip ?? '') ? (params.chip as EventChip) : 'all');
  const [items, setItems] = useState<EventCardVM[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await listEvents({
        scope,
        chip,
        category: params.category,
        eventType: params.eventType,
        priceType: params.priceType,
        communityId: params.communityId,
      });
      const mapped = res.items.map(mapEventCard);
      setItems(section === 'community' ? mapped.filter((e) => e.communityId) : mapped.filter((e) => !e.communityId));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load events.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [listEvents, scope, chip, section, params.category, params.eventType, params.priceType, params.communityId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const onSave = useCallback(
    (id: string) => {
      setItems((prev) => prev.map((e) => (e.id === id ? { ...e, isSaved: !e.isSaved } : e)));
      toggleSave(id)
        .then(() => load())
        .catch((e: any) => {
          setItems((prev) => prev.map((ev) => (ev.id === id ? { ...ev, isSaved: !ev.isSaved } : ev)));
          Alert.alert('Could not save', e?.message ?? 'Please try again.');
        });
    },
    [toggleSave, load],
  );

  const q = query.trim().toLowerCase();
  const data = q ? items.filter((e) => e.title.toLowerCase().includes(q) || e.venue.toLowerCase().includes(q)) : items;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</Text>
          <IconButton
            name={searching ? 'close' : 'search'}
            accessibilityLabel="Search events"
            variant="ghost"
            color="neutral"
            size={2}
            onPress={() =>
              setSearching((s) => {
                if (s) setQuery('');
                return !s;
              })
            }
          />
        </Box>

        {searching ? (
          <Box paddingHorizontal={4} paddingVertical={2}>
            <Box flexDirection="row" alignItems="center" gap={2} backgroundColor="surfaceHover" borderRadius="full" paddingHorizontal={3} style={{ height: 40 }}>
              <Icon name="search" size="md" color="textSubtle" />
              <TextInput
                placeholder="Search events"
                placeholderTextColor={theme.colors.textSubtle}
                value={query}
                onChangeText={setQuery}
                autoFocus
                accessibilityLabel="Search events"
                style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
              />
            </Box>
          </Box>
        ) : null}

        {/* Chips */}
        <Box borderBottomWidth={1} borderColor="border">
          <FlatList removeClippedSubviews={false}
            horizontal
            data={EVENT_CHIPS}
            keyExtractor={(c) => c}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 12 }}
            renderItem={({ item }) => {
              const active = item === chip;
              return (
                <Pressable
                  onPress={() => {
                    setChip(item);
                    setLoading(true);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Box
                    borderWidth={1}
                    borderRadius="full"
                    paddingHorizontal={3}
                    paddingVertical={1}
                    backgroundColor={active ? 'accent' : 'surface'}
                    borderColor={active ? 'accent' : 'border'}
                  >
                    <Text variant="label" color={active ? 'onAccent' : 'textMuted'}>{CHIP_LABEL[item]}</Text>
                  </Box>
                </Pressable>
              );
            }}
          />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={data}
          keyExtractor={(e) => e.id}
          contentContainerStyle={data.length === 0 ? { flexGrow: 1 } : { padding: 16, gap: 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
          renderItem={({ item }) => (
            <EventCard event={item} onPress={() => router.push({ pathname: '/event/[id]', params: { id: item.id } })} onSave={() => onSave(item.id)} />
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
                <Icon name="calendar" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No events to show here right now.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
