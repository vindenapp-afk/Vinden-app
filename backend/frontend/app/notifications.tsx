/**
 * Notifications. Figma 4443:12005.
 * Category chips (All / Activity / Connections / Events / Mentions) with unread badges + a date
 * filter, over a list of notification rows (category icon + text + time + unread dot). Tapping a
 * row marks it read and deep-links to its entity. "Mark all read" clears the badges.
 *   GET /notifications · GET /notifications/unread-counts · PUT /notifications
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import {
  useNotifications,
  mapNotification,
  NOTIF_CATEGORIES,
  CATEGORY_ICON,
  DATE_PRESETS,
  type NotificationVM,
  type NotificationCategory,
  type DatePreset,
  type UnreadCounts,
} from '@/lib/notifications';
import { useSocketEvent } from '@/lib/socket';

function entityRoute(entityType: string, entityId: string): Parameters<typeof router.push>[0] | null {
  switch (entityType) {
    case 'post':
    case 'comment':
      return { pathname: '/post/[id]', params: { id: entityId } };
    case 'event':
      return { pathname: '/event/[id]', params: { id: entityId } };
    case 'community':
      return { pathname: '/community/[id]', params: { id: entityId } };
    case 'portfolio':
    case 'work':
      return { pathname: '/work/[id]', params: { id: entityId } };
    default:
      return null;
  }
}

export default function NotificationsScreen() {
  const theme = useTheme<Theme>();
  const { list, unreadCounts, markRead } = useNotifications();
  const [category, setCategory] = useState<NotificationCategory | null>(null);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateOpen, setDateOpen] = useState(false);
  const [items, setItems] = useState<NotificationVM[]>([]);
  const [counts, setCounts] = useState<UnreadCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [res, c] = await Promise.all([
        list({ ...(category ? { category } : {}), ...(datePreset !== 'all' ? { datePreset } : {}) }),
        unreadCounts().catch(() => null),
      ]);
      setItems((res.items ?? []).map(mapNotification));
      if (c) setCounts(c);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load notifications.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [list, unreadCounts, category, datePreset]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Live notification badge from WebSocket.
  useSocketEvent('NOTIFICATION_BADGE', useCallback((data: any) => {
    if (data?.unreadCounts) setCounts(data.unreadCounts);
    load();
  }, [load]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const onOpen = (n: NotificationVM) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      markRead([n.id]).catch(() => {});
    }
    const route = entityRoute(n.entityType, n.entityId);
    if (route) router.push(route);
  };

  const markAll = () => {
    const unreadIds = items.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setCounts((c) => (c ? { all: 0, activities: 0, connections: 0, events: 0, mentions: 0 } : c));
    markRead(unreadIds)
      .then(() => load())
      .catch(() => {});
  };

  const countFor = (key: NotificationCategory) => counts?.[key] ?? 0;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Notifications</Text>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <IconButton
              name="calendar"
              accessibilityLabel={datePreset === 'all' ? 'Filter by date' : `Date filter: ${datePreset}`}
              variant="ghost"
              color={datePreset === 'all' ? 'neutral' : 'accent'}
              size={2}
              onPress={() => setDateOpen(true)}
            />
            <Pressable onPress={markAll} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mark all read" style={{ paddingRight: 8 }}>
              <Text variant="label" color="accent">Mark all</Text>
            </Pressable>
          </Box>
        </Box>

        {/* Category chips */}
        <Box borderBottomWidth={1} borderColor="border">
          <FlatList removeClippedSubviews={false}
            horizontal
            data={[{ key: null, label: 'All' } as const, ...NOTIF_CATEGORIES]}
            keyExtractor={(c) => c.key ?? 'all'}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 12 }}
            renderItem={({ item }) => {
              const active = item.key === category;
              const badge = item.key ? countFor(item.key) : counts?.all ?? 0;
              return (
                <Pressable
                  onPress={() => {
                    setCategory(item.key);
                    setLoading(true);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Box flexDirection="row" alignItems="center" gap={1} borderWidth={1} borderRadius="full" paddingHorizontal={3} paddingVertical={1} backgroundColor={active ? 'accent' : 'surface'} borderColor={active ? 'accent' : 'border'}>
                    <Text variant="label" color={active ? 'onAccent' : 'textMuted'}>{item.label}</Text>
                    {badge > 0 ? (
                      <Box minWidth={16} height={16} borderRadius="full" backgroundColor={active ? 'onAccent' : 'accent'} alignItems="center" justifyContent="center" paddingHorizontal={1}>
                        <Text variant="caption" color={active ? 'accent' : 'onAccent'}>{badge}</Text>
                      </Box>
                    ) : null}
                  </Box>
                </Pressable>
              );
            }}
          />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => onOpen(item)} accessibilityRole="button">
              <Box
                flexDirection="row"
                alignItems="flex-start"
                gap={3}
                paddingHorizontal={4}
                paddingVertical={3}
                borderBottomWidth={1}
                borderColor="border"
                backgroundColor={item.isRead ? 'bg' : 'accentSubtle'}
              >
                <Box width={40} height={40} borderRadius="full" backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
                  <Icon name={CATEGORY_ICON[item.category]} size="md" color="accent" />
                </Box>
                <Box flex={1} gap={1}>
                  <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{item.text}</Text>
                  <Text variant="caption" color="textMuted">{item.timeAgo}</Text>
                </Box>
                {!item.isRead ? <Box width={8} height={8} borderRadius="full" backgroundColor="accent" style={{ marginTop: 6 }} /> : null}
              </Box>
            </Pressable>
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
                <Icon name="bell" size="lg" color="textSubtle" />
                <Text variant="title" style={{ textAlign: 'center' }}>You&apos;re all caught up</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>New notifications will show up here.</Text>
              </Box>
            )
          }
        />

        {/* Filter to date (Figma) — API datePreset */}
        <Modal visible={dateOpen} transparent animationType="slide" onRequestClose={() => setDateOpen(false)}>
          <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <Pressable onPress={() => setDateOpen(false)} accessibilityRole="button" accessibilityLabel="Dismiss" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6}>
              <SafeAreaView edges={['bottom']}>
                <Box alignItems="center" paddingTop={3} paddingBottom={2}>
                  <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
                </Box>
                <Box paddingHorizontal={4} paddingBottom={2} borderBottomWidth={1} borderColor="border">
                  <Text variant="title">Filter by date</Text>
                </Box>
                {/* Figma presents the presets as pills (custom start/end range is backend-blocked —
                    the API only takes a `datePreset`). */}
                <Box paddingHorizontal={4} paddingVertical={4}>
                  <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                    {DATE_PRESETS.map((p) => (
                      <Tag
                        key={p.key}
                        size="md"
                        selected={p.key === datePreset}
                        onPress={() => {
                          setDatePreset(p.key);
                          setDateOpen(false);
                          setLoading(true);
                        }}
                      >
                        {p.label}
                      </Tag>
                    ))}
                  </Box>
                </Box>
              </SafeAreaView>
            </Box>
          </Box>
        </Modal>
      </SafeAreaView>
    </Box>
  );
}
