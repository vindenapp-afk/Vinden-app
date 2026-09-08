/**
 * Event attendees — who is going. Reached from the attendee row on the event detail.
 *   GET /events/:id/attendees (keyset paged; rows carry usernames → open profiles)
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useEvents, type ApiAttendee } from '@/lib/events';

function attendeeName(a: ApiAttendee): string {
  const full = [a.firstName, a.lastName].filter(Boolean).join(' ').trim();
  return full || a.username || 'Someone';
}

export default function EventAttendeesScreen() {
  const theme = useTheme<Theme>();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const eventId = String(id);
  const { attendees } = useEvents();

  const [items, setItems] = useState<ApiAttendee[]>([]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await attendees(eventId);
      setItems(res.attendees ?? []);
      setCursor(res.nextCursor);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load the guest list.');
    } finally {
      setLoading(false);
    }
  }, [attendees, eventId]);

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await attendees(eventId, cursor);
      setItems((prev) => [...prev, ...(res.attendees ?? [])]);
      setCursor(res.nextCursor);
    } catch {
      /* keep what we have */
    } finally {
      setLoadingMore(false);
    }
  }, [attendees, eventId, cursor, loadingMore]);

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Box flex={1}>
            <Text variant="title" numberOfLines={1} style={{ textAlign: 'center' }}>Attending</Text>
            {title ? (
              <Text variant="caption" color="textMuted" numberOfLines={1} style={{ textAlign: 'center' }}>{String(title)}</Text>
            ) : null}
          </Box>
          <Box width={40} />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(a) => a.id}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : undefined}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const name = attendeeName(item);
            return (
              <Pressable
                onPress={() =>
                  item.username &&
                  router.push({ pathname: '/profile/[username]', params: { username: item.username } })
                }
                disabled={!item.username}
                accessibilityRole={item.username ? 'button' : undefined}
                accessibilityLabel={`View ${name}'s profile`}
              >
                <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                  <CircleAvatar size={44} name={name} uri={item.avatarUrl ?? undefined} />
                  <Box flex={1} gap={0.5}>
                    <Box flexDirection="row" alignItems="center" gap={1}>
                      <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Text>
                      {item.isVerified ? <Icon name="check" size="sm" color="accent" /> : null}
                    </Box>
                    {item.headline ? (
                      <Text variant="caption" color="textMuted" numberOfLines={1}>{item.headline}</Text>
                    ) : null}
                  </Box>
                  {item.username ? <Icon name="chevronRight" size="sm" color="textSubtle" /> : null}
                </Box>
              </Pressable>
            );
          }}
          ListFooterComponent={
            loadingMore ? (
              <Box paddingVertical={4} alignItems="center">
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : null
          }
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center">
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : error ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="eyeOff" size="lg" color="textMuted" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="user" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted">No one has RSVP’d yet.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
