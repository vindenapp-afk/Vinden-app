/**
 * Events tab. Figma "Events / Discover" (7678:65379) + "My Events" (3928:92492).
 * Header: Discover / My Events tabs + search; a chip row (All · Live · Upcoming · Past · Saved)
 * that maps 1:1 to the API's `chip` param, then a list of EventCard.
 *   GET /events?scope=discover|mine&chip=… · POST /events/:id/save
 * When a filtered Discover query returns nothing the API sends `recommendations` — shown as
 * "You might like" instead of a dead end. Live backend + signed-in session required.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { EventCard } from '@/components/events/EventCard';
import { EventFilterSheet, activeFilterCount as filterCountOf, type EventFilters } from '@/components/events/EventFilterSheet';
import {
  useEvents,
  mapEventCard,
  EVENT_CHIPS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
  type EventCardVM,
  type EventChip,
  type EventScope,
  type EventType,
} from '@/lib/events';
import { useCommunities } from '@/lib/communities';

const SCOPES: { key: EventScope; label: string }[] = [
  { key: 'discover', label: 'Discover' },
  { key: 'mine', label: 'My Events' },
];

const CHIP_LABEL: Record<EventChip, string> = {
  all: 'All',
  live: 'Live',
  upcoming: 'Upcoming',
  past: 'Past',
  saved: 'Saved',
};

export default function EventsScreen() {
  const theme = useTheme<Theme>();
  const { listEvents, toggleSave, sections } = useEvents();
  const { listMine } = useCommunities();
  const [scope, setScope] = useState<EventScope>('discover');
  const [chip, setChip] = useState<EventChip>('all');
  const [filters, setFilters] = useState<EventFilters>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [myCommunities, setMyCommunities] = useState<{ id: string; name: string }[]>([]);
  const [items, setItems] = useState<EventCardVM[]>([]);
  const [recommendations, setRecommendations] = useState<EventCardVM[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [typeSections, setTypeSections] = useState<{ eventType: EventType; total: number; items: EventCardVM[] }[]>([]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await listEvents({ scope, chip, ...filters });
      setItems(res.items.map(mapEventCard));
      setRecommendations((res.recommendations ?? []).map(mapEventCard));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load events.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [listEvents, scope, chip, filters]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Joined communities power the filter sheet's Community tab.
  useFocusEffect(
    useCallback(() => {
      listMine()
        .then((res) => setMyCommunities(res.communities.map((c) => ({ id: c.id, name: c.name }))))
        .catch(() => setMyCommunities([]));
    }, [listMine]),
  );

  // Browse-by-type rails: only meaningful on unfiltered Discover, so that's the
  // only state that fetches them.
  const isBrowsing = scope === 'discover' && chip === 'all' && filterCountOf(filters) === 0 && !query.trim();
  useFocusEffect(
    useCallback(() => {
      if (!isBrowsing) return;
      sections()
        .then((res) =>
          setTypeSections(
            (res.sections ?? []).map((s) => ({
              eventType: s.eventType,
              total: s.total,
              items: (s.items ?? []).map(mapEventCard),
            })),
          ),
        )
        .catch(() => setTypeSections([]));
    }, [isBrowsing, sections]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const onSave = useCallback(
    (id: string) => {
      // Optimistic — flip the bookmark, then re-sync from the server.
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

  const openEvent = (id: string) => router.push({ pathname: '/event/[id]', params: { id } });

  const filterCount = filterCountOf(filters);
  const q = query.trim().toLowerCase();
  const data = q ? items.filter((e) => e.title.toLowerCase().includes(q) || e.venue.toLowerCase().includes(q)) : items;
  const showRecommendations = data.length === 0 && recommendations.length > 0 && !loading && !error;

  // Discover splits into Hatch (platform) vs Community events; My Events stays a flat list.
  const hatchEvents = data.filter((e) => !e.communityId);
  const communityEvents = data.filter((e) => e.communityId);

  const openAll = (section: 'hatch' | 'community') =>
    router.push({
      pathname: '/event/all',
      params: {
        section,
        scope,
        chip,
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.eventType ? { eventType: filters.eventType } : {}),
        ...(filters.priceType ? { priceType: filters.priceType } : {}),
        ...(filters.communityId ? { communityId: filters.communityId } : {}),
      },
    });

  const renderCard = (item: EventCardVM) => (
    <EventCard event={item} onPress={() => openEvent(item.id)} onSave={() => onSave(item.id)} />
  );

  // `key` matters only for the browse-by-type rails, which are rendered from a
  // map; the two fixed rails below pass nothing and React is happy either way.
  const renderCarousel = (title: string, list: EventCardVM[], onViewAll: () => void, key?: string) => (
    <Box key={key} gap={3} paddingTop={4}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4}>
        <Text variant="bodyStrong">{title}</Text>
        <Pressable onPress={onViewAll} hitSlop={8} accessibilityRole="button" accessibilityLabel={`View all ${title}`}>
          <Text variant="label" color="accent">View All</Text>
        </Pressable>
      </Box>
      <FlatList removeClippedSubviews={false}
        horizontal
        data={list}
        keyExtractor={(e) => e.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}
        renderItem={({ item }) => <Box style={{ width: 300 }}>{renderCard(item)}</Box>}
      />
    </Box>
  );

  const statusBlock = loading ? (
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
    <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
      <Icon name="calendar" size="lg" color="textSubtle" />
      <Text variant="title" style={{ textAlign: 'center' }}>{scope === 'mine' ? 'No events yet' : 'Nothing here yet'}</Text>
      <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
        {filterCount > 0
          ? 'No events match your filters.'
          : scope === 'mine'
            ? 'Events you host or attend will show up here.'
            : 'No events to show right now.'}
      </Text>
      {filterCount > 0 ? (
        <Button
          variant="soft"
          color="accent"
          size={2}
          onPress={() => {
            setFilters({});
            setLoading(true);
          }}
        >
          Clear filters
        </Button>
      ) : null}
    </Box>
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header: scope tabs + search */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={2}>
          <Box flexDirection="row" alignItems="center" gap={4}>
            {SCOPES.map((s) => {
              const active = s.key === scope;
              // Discover carries an event-type dropdown (Figma 7710:2093): tapping it while active
              // opens the type picker; the label reflects the selected type ("Discover All ▾").
              if (s.key === 'discover') {
                const typeLabel = filters.eventType ? EVENT_TYPE_LABELS[filters.eventType as EventType] : 'All';
                return (
                  <Pressable
                    key={s.key}
                    onPress={() => {
                      if (scope !== 'discover') {
                        setScope('discover');
                        setLoading(true);
                      } else {
                        setTypePickerOpen(true);
                      }
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={active ? `Discover, ${typeLabel}. Change event type` : 'Discover'}
                  >
                    <Box flexDirection="row" alignItems="center" gap={1}>
                      <Text variant="title" color={active ? 'accent' : 'textMuted'}>
                        {active ? `Discover ${typeLabel}` : 'Discover'}
                      </Text>
                      {active ? <Icon name="chevronDown" size="sm" color="accent" /> : null}
                    </Box>
                  </Pressable>
                );
              }
              return (
                <Pressable
                  key={s.key}
                  onPress={() => {
                    setScope(s.key);
                    setLoading(true);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text variant="title" color={active ? 'accent' : 'textMuted'}>{s.label}</Text>
                </Pressable>
              );
            })}
          </Box>
          <Box flexDirection="row" alignItems="center" gap={3}>
            <Pressable
              onPress={() => setFilterOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} active` : 'Filter events'}
            >
              <Box>
                <Icon name="filter" size="md" color={filterCount > 0 ? 'accent' : 'text'} />
                {filterCount > 0 ? (
                  <Box
                    position="absolute"
                    minWidth={16}
                    height={16}
                    borderRadius="full"
                    backgroundColor="accent"
                    alignItems="center"
                    justifyContent="center"
                    paddingHorizontal={1}
                    style={{ top: -6, right: -8 }}
                  >
                    <Text variant="caption" color="onAccent">{filterCount}</Text>
                  </Box>
                ) : null}
              </Box>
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
              accessibilityLabel="Search events"
            >
              <Icon name={searching ? 'close' : 'search'} size="md" color="text" />
            </Pressable>
            <Button
              variant="solid"
              color="accent"
              size={1}
              leading={<Icon name="plus" size="sm" color="onAccent" />}
              onPress={() => router.push('/event/new')}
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

        {/* Chips — 1:1 with the API's chip param */}
        <Box borderBottomWidth={1} borderColor="border">
          <FlatList removeClippedSubviews={false}
            horizontal
            data={EVENT_CHIPS}
            keyExtractor={(c) => c}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 12 }}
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

        {scope === 'discover' ? (
          <ScrollView
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
            contentContainerStyle={data.length === 0 && !showRecommendations ? { flexGrow: 1 } : undefined}
            showsVerticalScrollIndicator={false}
          >
            {loading || error || (data.length === 0 && !showRecommendations) ? (
              <Box flex={1} style={{ minHeight: 320 }}>{statusBlock}</Box>
            ) : showRecommendations ? (
              <Box paddingTop={4} gap={3}>
                <Box paddingHorizontal={4}>
                  <Text variant="bodyStrong">No matches — you might like</Text>
                </Box>
                <Box padding={4} gap={4}>
                  {recommendations.map((e) => (
                    <Box key={e.id}>{renderCard(e)}</Box>
                  ))}
                </Box>
              </Box>
            ) : (
              <>
                {hatchEvents.length > 0 ? renderCarousel('Hatch Events', hatchEvents, () => openAll('hatch')) : null}
                {communityEvents.length > 0 ? renderCarousel('Community Events', communityEvents, () => openAll('community')) : null}
                {/* Browse-by-type rails (GET /events/sections) — only in the
                    unfiltered Discover state, where "browse" is what you want. */}
                {isBrowsing
                  ? typeSections.map((s) =>
                      s.items.length > 0
                        ? renderCarousel(
                            `${EVENT_TYPE_LABELS[s.eventType] ?? s.eventType}${s.total > s.items.length ? ` · ${s.total}` : ''}`,
                            s.items,
                            () => router.push({ pathname: '/event/all', params: { section: 'hatch', scope, chip, eventType: s.eventType } }),
                            s.eventType,
                          )
                        : null,
                    )
                  : null}
                <Box height={24} />
              </>
            )}
          </ScrollView>
        ) : (
          <FlatList removeClippedSubviews={false}
            data={data}
            keyExtractor={(e) => e.id}
            contentContainerStyle={data.length === 0 ? { flexGrow: 1 } : { padding: 16, gap: 16 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
            renderItem={({ item }) => renderCard(item)}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={statusBlock}
          />
        )}

        <EventFilterSheet
          visible={filterOpen}
          value={filters}
          communities={myCommunities}
          onApply={(next) => {
            setFilters(next);
            setFilterOpen(false);
            setLoading(true);
          }}
          onClose={() => setFilterOpen(false)}
        />

        {/* Discover ▾ event-type picker (Figma 7710:2093) */}
        <Modal visible={typePickerOpen} transparent animationType="slide" onRequestClose={() => setTypePickerOpen(false)}>
          <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <Pressable
              onPress={() => setTypePickerOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
            <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6} style={{ maxHeight: '70%' }}>
              <SafeAreaView edges={['bottom']}>
                <Box alignItems="center" paddingTop={3} paddingBottom={2}>
                  <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
                </Box>
                <Box paddingHorizontal={4} paddingBottom={2} borderBottomWidth={1} borderColor="border">
                  <Text variant="title">Event type</Text>
                </Box>
                <ScrollView showsVerticalScrollIndicator={false}>
                  {[{ key: undefined as EventType | undefined, label: 'All' }, ...EVENT_TYPES.map((t) => ({ key: t as EventType | undefined, label: EVENT_TYPE_LABELS[t] }))].map((opt) => {
                    const selected = (filters.eventType ?? undefined) === opt.key;
                    return (
                      <Pressable
                        key={opt.label}
                        onPress={() => {
                          setFilters((f) => ({ ...f, eventType: opt.key }));
                          setTypePickerOpen(false);
                          setLoading(true);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3}>
                          <Text variant="body" color={selected ? 'accent' : 'text'}>{opt.label}</Text>
                          {selected ? <Icon name="check" size="md" color="accent" /> : null}
                        </Box>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </SafeAreaView>
            </Box>
          </Box>
        </Modal>
      </SafeAreaView>
    </Box>
  );
}
